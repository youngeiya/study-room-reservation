#!/usr/bin/env bash
# AWS EC2(Ubuntu) 에 처음 배포하는 스크립트. 프로젝트 폴더에서 실행한다:
#   bash deploy/setup-ec2.sh
# 여러 번 실행해도 안전하다 (이미 있는 .env 와 스왑은 건드리지 않는다).
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v docker >/dev/null 2>&1; then
  echo "== Docker 설치"
  sudo apt-get update
  sudo apt-get install -y docker.io docker-compose-v2 docker-buildx openssl
  sudo systemctl enable --now docker
fi

# 메모리가 작으면 이미지 빌드(특히 프론트엔드) 중에 메모리가 모자랄 수 있어 스왑 2GB 를 만든다.
mem_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if [ "$mem_mb" -lt 3500 ] && [ -z "$(swapon --show)" ]; then
  echo "== 스왑 2GB 생성 (메모리 ${mem_mb}MB)"
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

if [ ! -f .env ]; then
  echo "== .env 생성 (비밀 값은 무작위로 만든다)"
  (
    umask 077
    cat >.env <<EOF
WEB_PORT=80
DB_TYPE=postgres
POSTGRES_PASSWORD=$(openssl rand -hex 16)
JWT_SECRET=$(openssl rand -hex 32)
INSTRUCTOR_ID=admin
INSTRUCTOR_PASSWORD=$(openssl rand -hex 8)
SEED_SAMPLE_INSTRUCTORS=false
EOF
  )
fi

echo "== 빌드하고 실행 (처음에는 몇 분 걸린다)"
sudo docker compose up -d --build
sudo docker compose ps

echo
echo "끝. 브라우저에서 http://<EC2 퍼블릭 IP> 로 접속한다."
echo "강사 계정은 .env 의 INSTRUCTOR_ID / INSTRUCTOR_PASSWORD 이다:  grep INSTRUCTOR .env"
