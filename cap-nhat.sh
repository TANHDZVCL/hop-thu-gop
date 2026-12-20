#!/bin/sh
# Cập nhật: tải bản mới nhất về thư mục này rồi khởi động lại. Dữ liệu, tin nhắn và đăng nhập Facebook giữ nguyên.
set -e
cd "$(dirname "$0")"
docker run --rm -v "$PWD:/work" -e HUB_ROOT=/work python:3.13-alpine python /work/setup/update.py
exec sh ./start.sh
