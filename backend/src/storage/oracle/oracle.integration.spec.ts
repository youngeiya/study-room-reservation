import oracledb from 'oracledb';
import { describeDatabaseContract } from '../database-contract';
import { OracleDatabase } from './oracle-database';

/**
 * Oracle 통합 테스트. 실제 Oracle 에 접속해서 쓰기·동시성·제약을 검증한다 (시나리오: database-contract.ts).
 *
 * ⚠ 이 테스트는 시작할 때 대상 DB 의 **모든 데이터를 지운다.**
 *    반드시 테스트 전용 DB(db/oracle/02_schema.sql 만 적용한 빈 DB)로만 실행할 것.
 *
 * 환경 변수가 모두 있을 때만 실행되고, 없으면 건너뛴다.
 *   ORACLE_TEST_USER / ORACLE_TEST_PASSWORD / ORACLE_TEST_CONNECT_STRING
 */
const user = process.env.ORACLE_TEST_USER;
const password = process.env.ORACLE_TEST_PASSWORD;
const connectString = process.env.ORACLE_TEST_CONNECT_STRING;

describeDatabaseContract(
  'Oracle 통합 테스트',
  !!(user && password && connectString),
  {
    connect: () =>
      OracleDatabase.connect({
        user: user!,
        password: password!,
        connectString: connectString!,
      }),
    wipe: async () => {
      const conn = await oracledb.getConnection({
        user,
        password,
        connectString,
      });
      try {
        for (const t of [
          'visit_history',
          'visit_reservation',
          'student',
          'study_room',
        ]) {
          await conn.execute(`DELETE FROM ${t}`);
        }
        await conn.commit();
      } finally {
        await conn.close();
      }
    },
  },
);
