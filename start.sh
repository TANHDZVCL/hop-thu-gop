#!/bin/sh
# Linux / Mac / VPS: sinh cấu hình từ accounts.txt và site.txt rồi khởi động cả cụm.
set -e
cd "$(dirname "$0")"
docker version >/dev/null 2>&1 || { echo "Chưa thấy Docker (hoặc Docker chưa chạy, hoặc cần chạy bằng sudo)."; exit 1; }
# Thư mục này là bản mới (chưa có data/): lấy dữ liệu của bản cài cũ nằm gần đây, để không phải dán lại cookie.
# Đặt HUB_FRESH=1 nếu muốn cài mới hoàn toàn.
if [ ! -f data/state.json ] && [ -z "$HUB_FRESH" ]; then
  docker run --rm -v "$PWD:/work" -v "$(dirname "$PWD"):/sib1:ro" -v "$(dirname "$(dirname "$PWD")"):/sib2:ro" -e HUB_ROOT=/work python:3.13-alpine python /work/setup/inherit.py || true
fi
echo "[1/2] Sinh cấu hình ..."
docker run --rm -v "$PWD:/work" -e HUB_ROOT=/work python:3.13-alpine python /work/setup/setup.py
echo "[2/2] Khởi động máy chủ, cổng và các cầu nối (lần đầu phải tải về và dựng cầu nối, mất 5-15 phút) ..."
docker compose up -d --build --force-recreate --remove-orphans || { docker compose logs --no-log-prefix --tail 8 init 2>/dev/null; exit 1; }
echo
i=0
while [ $i -lt 30 ] && ! docker compose exec -T gateway wget -q -O /dev/null http://127.0.0.1:8080/hub/health 2>/dev/null; do i=$((i+1)); sleep 2; done
if docker compose exec -T gateway test -f /data/mat-khau-chu.txt 2>/dev/null; then
  echo "===== TÀI KHOẢN CHỦ (lần đầu) ====="
  docker compose exec -T gateway cat /data/mat-khau-chu.txt
  echo "==================================="
fi
echo "Xong. Xem địa chỉ trang chat ở dòng thông báo phía trên (bước 1)."
