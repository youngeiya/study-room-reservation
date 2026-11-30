# 자리잡 — 자습실 예약 서비스

여러 관의 자습실을 한곳에서 예약하는 웹 서비스입니다. 강사는 자습실(정원·운영 기간·사진)을 열고, 학생은 방문 시간을 정해 신청합니다.
**여러 명이 동시에 신청해도 정원이 넘지 않고, 규칙이 깨지지 않도록** 만드는 데 중점을 두었습니다.

| 영역 | 기술 |
| --- | --- |
| 프론트엔드 | Vue 3, TypeScript, Vuetify, Pinia, Vue Router, Vite |
| 백엔드 | NestJS, TypeScript |
| 저장소 | PostgreSQL / Oracle / JSON 파일 (환경 변수로 전환), SeaweedFS(사진) |
| 배포 | Docker Compose, nginx, AWS EC2([배포 문서](docs/05-AWS-EC2-배포.md)) |
| 테스트 | Jest(단위·E2E·DB 통합), Vitest |

## 주요 기능

- **예약**: 신청·시간 수정·취소와 이력, 정원·운영 기간·예약 가능 기간 검사, **한 학생은 하루(한국 시간) 1건**
- **자습실**: 4개 관별 관리, 사진 업로드, 오늘의 현황(관별 신청 인원)
- **학생·강사 관리**: 재원·재직 상태, Soft Delete, 주소 검색
- **인증**: 강사/학생 로그인, scrypt 비밀번호 해시, JWT, 역할별 권한, 로그인 시도 제한
- **반응형 화면**: 넓은 화면은 사이드바, 모바일은 햄버거 메뉴

## 구조

```mermaid
flowchart LR
  B["브라우저<br/>Vue 3"] -->|"/api"| N["nginx<br/>정적 파일 + 프록시"]
  N --> A["NestJS API"]
  A -->|"Database 추상화"| D[("PostgreSQL<br/>Oracle / JSON")]
  A --> S["SeaweedFS<br/>사진"]
```

## 설계에서 신경 쓴 것

### 1. 동시 신청에도 정원이 넘지 않게 — 낙관적 락

행마다 `version`을 두고, 저장할 때 읽었던 값과 같은지 확인합니다. 다르면 아무것도 반영하지 않고 처음부터 다시 실행합니다(최대 5회).

```sql
UPDATE study_room SET current_count = ?, version = version + 1
 WHERE id = ? AND version = ?   -- 0행이면 다른 요청이 먼저 바꾼 것
```

처음에는 프로세스 안의 잠금(뮤텍스)으로 구현했지만, 서버가 여러 대가 되면 의미가 없어 바꿨습니다.

### 2. 서로 다른 행을 고치는 동시 요청 — write skew

같은 학생이 **다른 자습실**에 동시에 신청하면 자습실 행이 서로 달라 충돌이 나지 않습니다. 신청할 때 **학생 행도 함께 갱신**해 충돌 지점을 만들고, DB에는 `(학생, 한국 날짜)` 부분 유니크 인덱스를 두어 이중으로 막습니다.

### 3. 저장소를 갈아 끼울 수 있게

서비스는 `Database`·`Repository` 추상화에만 의존합니다. JSON 파일 → Oracle → PostgreSQL 구현을 추가하는 동안 업무 규칙 코드는 바꾸지 않았고, 두 DB 구현은 **같은 통합 테스트 시나리오**([database-contract.ts](backend/src/storage/database-contract.ts))를 공유합니다.

## 실행

Docker 가 있으면 한 줄로 실행됩니다.

```bash
docker compose up -d --build
```

`http://localhost:8080` 접속 (포트는 `WEB_PORT`로 변경).

| 역할 | 아이디 | 비밀번호 |
| --- | --- | --- |
| 강사 | `admin` | `admin1234` (로컬 기본값) |
| 학생 | `2026001` ~ `2026005` | 학번과 같음 |

서버에 공개할 때는 [배포 스크립트](deploy/setup-ec2.sh)가 비밀번호를 무작위로 만듭니다. Docker 없이 개발하는 방법은 [개발 환경](docs/01-개발환경.md)을 봅니다.

## 테스트

```bash
cd backend && npm test && npm run test:e2e
cd frontend && npm run test:unit
```

DB 통합 테스트는 테스트 전용 DB 주소를 줄 때만 실행됩니다(**대상 DB의 데이터를 지웁니다**).

```bash
POSTGRES_TEST_URL=postgresql://사용자:비밀번호@localhost:5432/테스트DB npm test -- postgres.integration
```

## 알려진 한계

- 서버 여러 대 구성과 부하 상황은 검증하지 않았습니다.
- 한 자습실에 신청이 몰리면 재시도가 늘어납니다.
- DB 조회가 테이블을 읽은 뒤 코드에서 거르는 방식이라, 데이터가 많아지면 `WHERE`로 내려야 합니다.
- 관(건물) 목록이 코드와 DB 제약에 고정되어 있고, 강사 권한 단계가 없습니다.
- 로그인 시도 제한 기록이 서버 메모리에 있습니다.

전체 목록은 [상세 명세](docs/04-상세-명세.md#6-개발하며-고민한-점--아쉬운-점)에 있습니다. 화면의 관 이름과 주소는 모두 가상의 정보입니다.

## 개발 방식

설계 검토와 코드 작성에 AI 도구(Claude Code)를 활용했습니다.

## 문서

[개발 환경](docs/01-개발환경.md) · [시스템 아키텍처](docs/02-시스템-아키텍처.md) · [데이터 모델](docs/03-데이터-모델.md) · [상세 명세](docs/04-상세-명세.md) · [AWS EC2 배포](docs/05-AWS-EC2-배포.md)
