import pg from 'pg';
import { describeDatabaseContract } from '../database-contract';
import { PostgresDatabase } from './postgres-database';

/**
 * PostgreSQL 통합 테스트. 실제 PostgreSQL 에 접속해서 쓰기·동시성·제약을 검증한다 (시나리오: database-contract.ts).
 *
 * ⚠ 이 테스트는 시작할 때 대상 DB 의 **모든 데이터를 지운다.**
 *    반드시 테스트 전용 DB(db/postgres/schema.sql 만 적용한 빈 DB)로만 실행할 것.
 *
 * 환경 변수가 있을 때만 실행되고, 없으면 건너뛴다.
 *   POSTGRES_TEST_URL=postgresql://사용자:비밀번호@localhost:5432/jarijab_test
 */
const url = process.env.POSTGRES_TEST_URL;

describeDatabaseContract('PostgreSQL 통합 테스트', !!url, {
  connect: () => PostgresDatabase.connect({ connectionString: url! }),
  wipe: async () => {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      await client.query(
        'TRUNCATE visit_history, visit_reservation, student, study_room RESTART IDENTITY CASCADE',
      );
    } finally {
      await client.end();
    }
  },
});
