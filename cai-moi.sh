#!/bin/sh
# Cài mới hoàn toàn: bỏ dữ liệu đang dùng ở thư mục này và bắt đầu lại từ đầu (phải dán lại cookie).
# Dữ liệu cũ không bị xóa: thư mục data được đổi tên thành data-cu-...
set -e
cd "$(dirname "$0")"
printf 'Cài mới hoàn toàn (phải đăng nhập lại và dán lại cookie). Gõ Y rồi Enter để tiếp tục: '
read ans
[ "$ans" = "Y" ] || [ "$ans" = "y" ] || exit 0
[ -f docker-compose.yml ] && docker compose down
[ -d data ] && mv data "data-cu-$(date +%s)"
HUB_FRESH=1 exec sh ./start.sh
