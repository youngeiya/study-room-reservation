-- =====================================================================
-- PostgreSQL 스키마
--   - PK 는 IDENTITY(자동 증가)
--   - version 컬럼: 낙관적 락.  UPDATE ... WHERE id = $1 AND version = $2  후
--                   영향 행이 0 이면 "다른 요청이 먼저 바꿈" = 충돌 → 처음부터 재시도
--   - 시각은 TIMESTAMPTZ(3)  (UTC 기준으로 저장된다)
--   - 삭제는 deleted_at 으로 하는 Soft Delete
--   - 업무 규칙의 최종 방어선을 제약조건(CHECK / UNIQUE)으로 둔다
--
-- docker compose 로 띄우면 데이터 볼륨이 비어 있는 첫 실행 때 자동으로 적용된다.
-- 직접 적용:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/postgres/schema.sql
-- 예시 데이터는 넣지 않는다: 테이블이 비어 있으면 앱이 시작할 때 넣는다.
-- =====================================================================
BEGIN;

CREATE TABLE student (
  id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  version         INTEGER      NOT NULL DEFAULT 0,
  name            VARCHAR(30)  NOT NULL,
  phone           VARCHAR(20)  NOT NULL,
  student_no      VARCHAR(20),
  password_hash   VARCHAR(200),
  guardian_phone  VARCHAR(20),
  zip_code        VARCHAR(5),
  address         VARCHAR(200),
  address_detail  VARCHAR(100),
  grade           VARCHAR(10),
  memo            VARCHAR(200),
  status          VARCHAR(10)    NOT NULL DEFAULT 'ENROLLED',
  created_at      TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  deleted_at      TIMESTAMPTZ(3),
  CONSTRAINT ck_student_status CHECK (status IN ('ENROLLED', 'ON_LEAVE', 'WITHDRAWN'))
);

-- 학번은 "삭제되지 않은 학생끼리" 유일하다 (부분 유니크 인덱스: 삭제된 학번은 재사용 가능).
-- 학번이 NULL 인 행은 여러 개여도 된다.
CREATE UNIQUE INDEX uq_student_no_active
  ON student (student_no) WHERE deleted_at IS NULL;

CREATE TABLE instructor (
  id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  version        INTEGER        NOT NULL DEFAULT 0,
  login_id       VARCHAR(50)    NOT NULL,
  password_hash  VARCHAR(200)   NOT NULL,
  name           VARCHAR(30)    NOT NULL,
  employee_no    VARCHAR(20),
  phone          VARCHAR(20),
  email          VARCHAR(100),
  job_title      VARCHAR(20)    NOT NULL DEFAULT 'LECTURER',
  subjects       VARCHAR(100),
  status         VARCHAR(10)    NOT NULL DEFAULT 'ACTIVE',
  hire_date      VARCHAR(10),
  memo           VARCHAR(200),
  created_at     TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  deleted_at     TIMESTAMPTZ(3),
  CONSTRAINT ck_instructor_title CHECK (job_title IN ('DIRECTOR', 'VICE_DIRECTOR', 'HOMEROOM', 'LECTURER', 'ASSISTANT', 'STAFF')),
  CONSTRAINT ck_instructor_status CHECK (status IN ('ACTIVE', 'ON_LEAVE', 'RESIGNED'))
);

CREATE UNIQUE INDEX uq_instructor_login_active
  ON instructor (login_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_instructor_employee_active
  ON instructor (employee_no) WHERE deleted_at IS NULL;

CREATE TABLE study_room (
  id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  version         INTEGER        NOT NULL DEFAULT 0,
  name            VARCHAR(50)    NOT NULL,
  hall            VARCHAR(10)    NOT NULL DEFAULT 'MAIN',
  max_personnel   INTEGER        NOT NULL,
  current_count   INTEGER        NOT NULL DEFAULT 0,
  image_key       VARCHAR(200),
  start_date      TIMESTAMPTZ(3) NOT NULL,
  end_date        TIMESTAMPTZ(3) NOT NULL,
  created_at      TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  deleted_at      TIMESTAMPTZ(3),
  CONSTRAINT ck_room_max_positive CHECK (max_personnel >= 1),
  -- 서비스 검사가 뚫려도 DB 가 정원 초과/음수를 막는다.
  CONSTRAINT ck_room_count_range CHECK (current_count >= 0 AND current_count <= max_personnel),
  CONSTRAINT ck_room_period CHECK (start_date < end_date),
  -- 소속 관: 본관(MAIN) · 별관(ANNEX) · 동관(EAST) · 서관(WEST) (코드는 앱의 HALL_CODES 와 같다)
  CONSTRAINT ck_room_hall CHECK (hall IN ('MAIN', 'ANNEX', 'EAST', 'WEST'))
);

-- 방문 신청(현재 상태): 취소해도 행은 남고(CANCELLED), 다시 신청하면 새 행이 생긴다.
CREATE TABLE visit_reservation (
  id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  version         INTEGER        NOT NULL DEFAULT 0,
  room_id         INTEGER        NOT NULL REFERENCES study_room (id),
  student_id      INTEGER        NOT NULL REFERENCES student (id),
  visit_at        TIMESTAMPTZ(3) NOT NULL,
  status          VARCHAR(10)    NOT NULL DEFAULT 'ACTIVE',
  created_at      TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT ck_visit_status CHECK (status IN ('ACTIVE', 'CANCELLED'))
);

-- 한 학생은 하루(한국 시간 기준)에 활성 신청을 한 건만 가질 수 있다 (자습실이 달라도 같다).
-- 취소된 신청은 부분 인덱스의 조건에서 빠진다.
CREATE UNIQUE INDEX uq_visit_student_day
  ON visit_reservation (student_id, (((visit_at AT TIME ZONE 'Asia/Seoul'))::date))
  WHERE status = 'ACTIVE';

CREATE INDEX ix_visit_room_status ON visit_reservation (room_id, status);
CREATE INDEX ix_visit_student     ON visit_reservation (student_id);

-- 신청·수정·취소 이력: 추가만 한다. version 없음.
CREATE TABLE visit_history (
  id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reservation_id   INTEGER        NOT NULL REFERENCES visit_reservation (id),
  room_id          INTEGER        NOT NULL REFERENCES study_room (id),
  student_id       INTEGER        NOT NULL REFERENCES student (id),
  action           VARCHAR(10)    NOT NULL,
  before_visit_at  TIMESTAMPTZ(3),
  after_visit_at   TIMESTAMPTZ(3),
  created_at       TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT ck_history_action CHECK (action IN ('CREATE', 'UPDATE', 'CANCEL')),
  -- CREATE: 전 없음 / 후 있음,  UPDATE: 둘 다 있음,  CANCEL: 전 있음 / 후 없음
  CONSTRAINT ck_history_shape CHECK (
    (action = 'CREATE' AND before_visit_at IS NULL     AND after_visit_at IS NOT NULL) OR
    (action = 'UPDATE' AND before_visit_at IS NOT NULL AND after_visit_at IS NOT NULL) OR
    (action = 'CANCEL' AND before_visit_at IS NOT NULL AND after_visit_at IS NULL)
  )
);

CREATE INDEX ix_history_room_created ON visit_history (room_id, created_at, id);
CREATE INDEX ix_history_reservation  ON visit_history (reservation_id);

COMMIT;
