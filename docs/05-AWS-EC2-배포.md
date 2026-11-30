# AWS EC2 배포

EC2 한 대에 Docker Compose 로 `frontend`(nginx) · `backend`(NestJS) · `postgres` · `seaweedfs` 를 띄웁니다.

```
인터넷 ──:80──▶ [EC2] nginx ──/api──▶ backend ──▶ postgres
                                          └──────▶ seaweedfs
```

외부에 여는 포트는 nginx 하나뿐이고 나머지는 Docker 내부 네트워크에서만 접근합니다.

## 1. 인스턴스 만들기 (AWS 콘솔)

| 항목 | 값 |
| --- | --- |
| AMI | Ubuntu Server 24.04 LTS (x86_64) |
| 유형 | 메모리 2GB 이상 권장 (예: `t3.small`). 1GB 도 스왑을 만들면 시도할 수 있지만 빌드가 느리거나 실패할 수 있음 |
| 스토리지 | 20GB (gp3) |
| 키 페어 | 새로 만들어 `.pem` 파일 보관 |

**보안 그룹(인바운드)**

| 포트 | 소스 | 용도 |
| --- | --- | --- |
| 22 | **내 IP** | SSH. 전체(0.0.0.0/0)로 열지 않는다 |
| 80 | 0.0.0.0/0 | 웹 접속 |
| 443 | 0.0.0.0/0 | HTTPS 를 설정할 때만 |

5432(DB), 3000(백엔드), 8888(SeaweedFS)은 **열지 않습니다.**

> **비용:** 인스턴스, 디스크, 퍼블릭 IPv4 주소에 요금이 붙을 수 있습니다. 무료 사용 조건은 계정을 만든 시점에 따라 다르므로 콘솔의 결제 메뉴에서 직접 확인하고, **예산 알림**을 먼저 설정하세요. 쓰지 않을 때는 인스턴스를 중지합니다(중지해도 디스크 요금은 남습니다).

## 2. 접속해서 배포

```bash
# 내 컴퓨터에서
ssh -i 키파일.pem ubuntu@<퍼블릭 IP>

# EC2 에서
git clone https://github.com/youngeiya/study-room-reservation.git
cd study-room-reservation
git switch portfolio          # main 에 합친 뒤라면 필요 없음
bash deploy/setup-ec2.sh
```

[`deploy/setup-ec2.sh`](../deploy/setup-ec2.sh) 가 하는 일:

1. Docker 설치
2. 메모리가 작으면 스왑 2GB 생성
3. `.env` 생성 — DB 비밀번호, 토큰 서명 키, 강사 비밀번호를 **무작위**로 만들고 예시 강사는 끔
4. `docker compose up -d --build`

접속: `http://<퍼블릭 IP>`. 강사 계정은 서버에서 `grep INSTRUCTOR .env` 로 확인합니다. 예시 학생 계정은 학번 `2026001`~`2026005`, 비밀번호는 학번과 같습니다.

## 3. 운영

| 할 일 | 명령 |
| --- | --- |
| 상태 확인 | `sudo docker compose ps` |
| 백엔드 로그 | `sudo docker compose logs -f backend` |
| 코드 업데이트 | `git pull && sudo docker compose up -d --build` |
| 중지 (데이터 유지) | `sudo docker compose down` |
| DB 백업 | `sudo docker compose exec -T postgres pg_dump -U jarijab jarijab > backup.sql` |
| 데이터 초기화 (**모두 삭제**) | `sudo docker compose down -v` |

- 스키마([`db/postgres/schema.sql`](../db/postgres/schema.sql))는 **DB 볼륨이 비어 있는 첫 실행 때만** 적용됩니다. 나중에 스키마를 바꾸면 마이그레이션 SQL 을 직접 실행해야 합니다.
- `POSTGRES_PASSWORD` 도 첫 실행 때 정해집니다. 이후에 `.env` 만 바꾸면 접속이 실패합니다.
- 퍼블릭 IP 는 인스턴스를 중지했다 켜면 바뀝니다. 고정하려면 Elastic IP 를 연결합니다.

## 4. HTTPS (도메인이 있을 때)

HTTP 로는 비밀번호가 암호화 없이 전송됩니다. 도메인이 있으면 EC2 에 Caddy 를 설치해 인증서를 자동으로 받습니다.

1. 도메인의 A 레코드를 EC2 IP 로 연결하고, 보안 그룹에서 443 을 엽니다.
2. `.env` 의 `WEB_PORT=127.0.0.1:8080` 으로 바꾸고 `sudo docker compose up -d`
3. 설치와 설정:

```bash
sudo apt-get install -y caddy
echo '내도메인.com {
    reverse_proxy localhost:8080
}' | sudo tee /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

## 5. 공개 데모의 주의점

- 예시 학생 계정은 누구나 로그인할 수 있고 비밀번호도 바꿀 수 있습니다. 바뀌면 데이터를 초기화하거나 강사 화면에서 다시 설정합니다.
- **실제 개인정보(이름·연락처·주소)를 넣지 마세요.**
- 로그인 시도 제한은 서버 메모리에 보관해 재시작하면 초기화됩니다.
