import { OptimisticLockError } from '../optimistic-lock.error';
import type { BaseEntity, Repository } from '../repository';
import type { ColumnSpec, TableSpec } from '../table-specs';
import { UniqueViolationError } from '../unique-violation.error';
import type { PostgresDatabase } from './postgres-database';

// 시각은 앱에서는 UTC ISO 문자열(2026-11-20T00:00:00.000Z), DB 에서는 TIMESTAMPTZ(3) 다.
// 저장할 때는 문자열을 그대로 넘기면 되고, 읽을 때 같은 모양의 문자열로 바꿔서 가져온다.
const TS_FORMAT = `YYYY-MM-DD"T"HH24:MI:SS.MS"Z"`;
// 유니크 제약 위반
const PG_UNIQUE_VIOLATION = '23505';

/**
 * Repository 의 PostgreSQL 구현. 테이블 하나를 담당한다 (매핑은 table-specs.ts).
 *
 * - 읽기: predicate 는 JSON 구현과 똑같이 조회한 뒤 JS 에서 걸러 낸다
 *   (의미를 똑같이 유지하려는 선택. 데이터가 커지면 WHERE 로 내려야 한다).
 * - 쓰기: update 는 `WHERE id = $a AND version = $b` 라서 그 사이 다른 요청이 바꿨으면
 *   0 행이 영향받고, 그때 OptimisticLockError 를 던진다.
 * - 값은 모두 자리표시자($1, $2 …)로 넘긴다 (SQL 인젝션 방지).
 */
export class PostgresRepository<T extends BaseEntity> implements Repository<T> {
  constructor(
    private readonly db: PostgresDatabase,
    private readonly spec: TableSpec,
  ) {}

  async findAll(predicate: (item: T) => boolean = () => true): Promise<T[]> {
    const rows = await this.db.query(`${this.selectSql()} ORDER BY id`);
    return rows.map((r) => this.toEntity(r)).filter(predicate);
  }

  async findById(id: number): Promise<T | null> {
    const rows = await this.db.query(`${this.selectSql()} WHERE id = $1`, [id]);
    return rows[0] ? this.toEntity(rows[0]) : null;
  }

  async create(data: Omit<T, 'id' | 'version'>): Promise<T> {
    const client = this.db.requireClient();
    const cols = this.spec.columns;
    const sql =
      `INSERT INTO ${this.spec.table} (${cols.map((c) => c.column).join(', ')}) ` +
      `VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) ` +
      `RETURNING id`;
    try {
      const result = await client.query<{ id: number }>(
        sql,
        cols.map((c) => this.toValue(data, c)),
      );
      return { ...data, id: result.rows[0].id, version: 0 } as unknown as T;
    } catch (error) {
      throw this.translate(error, data as Record<string, unknown>);
    }
  }

  async update(entity: T): Promise<T> {
    if (!this.spec.versioned) {
      throw new Error(
        `${this.spec.table} 은(는) 추가만 하는 테이블이라 수정할 수 없습니다.`,
      );
    }
    const client = this.db.requireClient();
    const cols = this.spec.columns;
    const sql =
      `UPDATE ${this.spec.table} SET ` +
      cols.map((c, i) => `${c.column} = $${i + 1}`).join(', ') +
      `, version = version + 1 WHERE id = $${cols.length + 1} AND version = $${cols.length + 2}`;
    try {
      const result = await client.query(sql, [
        ...cols.map((c) => this.toValue(entity, c)),
        entity.id,
        entity.version,
      ]);
      // 0 행 = 내가 읽은 뒤 다른 요청이 먼저 바꿨다 (낙관적 락 충돌)
      if (!result.rowCount) {
        throw new OptimisticLockError(this.spec.collection, entity.id);
      }
      return { ...entity, version: entity.version + 1 };
    } catch (error) {
      throw this.translate(error, entity as unknown as Record<string, unknown>);
    }
  }

  // ── 내부 도우미 ───────────────────────────────────────────────

  // id, [version], 각 컬럼 순서의 SELECT. 시각 컬럼은 UTC ISO 문자열로 바꿔서 가져온다.
  private selectSql(): string {
    const parts = ['id'];
    if (this.spec.versioned) parts.push('version');
    for (const c of this.spec.columns) {
      parts.push(
        c.type === 'timestamp'
          ? `to_char(${c.column} AT TIME ZONE 'UTC', '${TS_FORMAT}')`
          : c.column,
      );
    }
    return `SELECT ${parts.join(', ')} FROM ${this.spec.table}`;
  }

  private toEntity(row: unknown[]): T {
    const entity: Record<string, unknown> = { id: Number(row[0]) };
    let i = 1;
    entity.version = this.spec.versioned ? Number(row[i++]) : 0;
    for (const c of this.spec.columns) {
      const v = row[i++];
      entity[c.prop] =
        v === null || v === undefined
          ? null
          : c.type === 'number'
            ? Number(v)
            : v;
    }
    return entity as unknown as T;
  }

  private toValue(source: unknown, c: ColumnSpec): unknown {
    const v = (source as Record<string, unknown>)[c.prop];
    return v === undefined ? null : v;
  }

  /**
   * PostgreSQL 오류를 우리 쪽 오류로 바꾼다.
   * - 학번·강사 아이디·사번 유니크 위반: 업무 규칙이므로 UniqueViolationError
   * - 그 밖의 유니크 위반(하루 1건 등): 동시 요청과 부딪힌 것이므로 충돌로 보고 재시도
   */
  private translate(error: unknown, source: Record<string, unknown>): unknown {
    const e = error as { code?: string; constraint?: string };
    if (e?.code !== PG_UNIQUE_VIOLATION) return error;
    const prop = this.spec.uniques[(e.constraint ?? '').toUpperCase()];
    if (prop) {
      return new UniqueViolationError(this.spec.collection, prop, source[prop]);
    }
    return new OptimisticLockError(
      this.spec.collection,
      Number(source.id ?? 0),
    );
  }
}
