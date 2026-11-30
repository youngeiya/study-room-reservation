import { Logger, OnModuleDestroy } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import { Database, TransactionOptions } from '../database';
import { OptimisticLockError } from '../optimistic-lock.error';
import type { BaseEntity, Repository } from '../repository';
import { tableSpecOf } from '../table-specs';
import { PostgresRepository } from './postgres-repository';

export interface PostgresConfig {
  /** 예) postgresql://사용자:비밀번호@host:5432/DB이름 */
  connectionString: string;
  poolMax?: number;
}

// 충돌 시 재시도 횟수의 기본값 (첫 시도 + 재시도 5회) - JSON·Oracle 구현과 같다
const DEFAULT_RETRIES = 5;
// PostgreSQL 오류 코드: 40P01 교착 상태, 40001 직렬화 실패. 한쪽이 취소되므로 처음부터 다시 실행하면 된다.
const RETRYABLE_CODES = new Set(['40P01', '40001']);

interface TxContext {
  client: pg.PoolClient;
}

/**
 * PostgreSQL 저장 엔진 (연결 풀 + 트랜잭션). JSON·Oracle 구현과 똑같은 계약을 지킨다.
 *
 * - transaction(work): 풀에서 연결 하나를 빌려 BEGIN → work → COMMIT, 예외면 ROLLBACK 한다.
 * - 충돌(OptimisticLockError)이나 교착 상태면 연결을 반납하고 처음부터 다시 실행한다.
 * - 격리 수준은 기본값(READ COMMITTED)이다. `UPDATE ... WHERE version = $n` 이 곧 충돌 검사라서,
 *   다른 트랜잭션이 같은 행을 수정 중이면 행 잠금이 풀릴 때까지 기다린 뒤 조건을 다시 확인해 0 행이 된다.
 */
export class PostgresDatabase extends Database implements OnModuleDestroy {
  private readonly logger = new Logger(PostgresDatabase.name);
  // "지금 실행 중인 코드가 어느 트랜잭션(연결) 안인가"를 비동기 흐름 따라 기억한다
  private readonly txContext = new AsyncLocalStorage<TxContext>();

  private constructor(private readonly pool: pg.Pool) {
    super();
    // 쉬고 있는 연결이 끊기면(DB 재시작 등) 이 이벤트가 난다. 처리하지 않으면 프로세스가 죽는다.
    pool.on('error', (error) => this.logger.error(error.message));
  }

  /** 연결 풀을 만들고 접속이 되는지 확인한 뒤 돌려준다 (앱이 뜰 때 한 번). */
  static async connect(config: PostgresConfig): Promise<PostgresDatabase> {
    const pool = new pg.Pool({
      connectionString: config.connectionString,
      max: config.poolMax ?? 10,
    });
    const db = new PostgresDatabase(pool);
    await pool.query('SELECT 1'); // 접속 확인: 틀렸으면 여기서 바로 실패한다
    db.logger.log('PostgreSQL 연결 완료');
    return db;
  }

  async onModuleDestroy() {
    await this.pool.end();
  }

  repository<T extends BaseEntity>(collection: string): Repository<T> {
    return new PostgresRepository<T>(this, tableSpecOf(collection));
  }

  // 유니크 제약은 DB 의 유니크 인덱스(db/postgres/schema.sql)가 이미 지켜 주므로 등록할 것이 없다.
  registerUnique(): void {
    // no-op
  }

  async transaction<T>(
    work: () => Promise<T>,
    options: TransactionOptions = {},
  ): Promise<T> {
    const maxRetries = options.retries ?? DEFAULT_RETRIES;
    for (let attempt = 0; ; attempt++) {
      const client = await this.pool.connect();
      let broken = false;
      try {
        await client.query('BEGIN');
        const result = await this.txContext.run({ client }, work);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        // 실패하면 이번 시도의 쓰기를 모두 취소. ROLLBACK 조차 안 되는 연결은 버린다.
        await client.query('ROLLBACK').catch(() => (broken = true));
        if (!this.isRetryable(error) || attempt >= maxRetries) throw error;
        // 동시에 충돌한 요청들이 같은 순간에 다시 부딪히지 않도록 조금씩 다르게 쉬었다 재시도
        await new Promise((r) =>
          setTimeout(r, Math.random() * 10 * (attempt + 1)),
        );
      } finally {
        client.release(broken); // 풀에 반납
      }
    }
  }

  /** 트랜잭션 안이면 그 연결로, 밖이면 풀에서 잠깐 빌려서 조회한다. 행은 컬럼 순서의 배열이다. */
  async query(sql: string, values: unknown[] = []): Promise<unknown[][]> {
    const runner = this.txContext.getStore()?.client ?? this.pool;
    const result = await runner.query<unknown[]>({
      text: sql,
      values,
      rowMode: 'array',
    });
    return result.rows;
  }

  /** 쓰기는 트랜잭션 안에서만 가능하다 (검사·재시도·롤백이 보장되지 않으므로). */
  requireClient(): pg.PoolClient {
    const ctx = this.txContext.getStore();
    if (!ctx) {
      throw new Error(
        '쓰기 작업은 Database.transaction() 안에서만 가능합니다.',
      );
    }
    return ctx.client;
  }

  private isRetryable(error: unknown): boolean {
    return (
      error instanceof OptimisticLockError ||
      RETRYABLE_CODES.has((error as { code?: string })?.code ?? '')
    );
  }
}
