#!/usr/bin/env python3
"""Thư mục này là bản mới vừa giải nén (chưa có data/): lấy dữ liệu và cài đặt của bản cài cũ nằm gần đó,
để cập nhật xong vẫn giữ nguyên mật khẩu, nhân viên, tin nhắn và phiên đăng nhập Facebook (không phải dán lại cookie).

File khởi động gắn thư mục cha và thư mục ông của thư mục này vào /sib1 và /sib2 (chỉ đọc). Chỉ những thư mục có tên chứa
"hop-thu-gop" mới được xem xét, sâu tối đa hai tầng. Không tìm thấy bản cũ thì không làm gì (đây là một lần cài mới)."""
import json
import os
import shutil
import sys
import uuid

ROOT = os.environ.get('HUB_ROOT', '/work')
PLACES = [p for p in os.environ.get('HUB_SIBLINGS', '/sib1:/sib2').split(':') if p]
KEEP = ['accounts.txt', 'site.txt', os.path.join('web', 'custom.css')]


def subdirs(path):
    try:
        return sorted(e.path for e in os.scandir(path) if e.is_dir(follow_symlinks=False) and 'hop-thu-gop' in e.name.lower())
    except OSError:
        return []


def main():
    if os.path.exists(os.path.join(ROOT, 'data', 'state.json')):
        return
    marker = '.day-la-thu-muc-nay-' + uuid.uuid4().hex
    try:
        open(os.path.join(ROOT, marker), 'w').close()
    except OSError:
        return
    try:
        found = []
        for place in PLACES:
            for level1 in subdirs(place):
                for cand in [level1] + subdirs(level1):
                    state = os.path.join(cand, 'data', 'state.json')
                    if os.path.exists(os.path.join(cand, marker)) or not os.path.isfile(state):
                        continue
                    if not os.path.isfile(os.path.join(cand, 'setup', 'setup.py')):
                        continue  # không phải một bản cài của gói này
                    try:
                        json.load(open(state, encoding='utf-8'))
                    except (OSError, ValueError):
                        continue
                    found.append((os.path.getmtime(state), cand))
    finally:
        os.remove(os.path.join(ROOT, marker))
    if not found:
        print('Không thấy bản cài cũ ở gần thư mục này: đây là một lần cài mới.')
        return
    found.sort()
    old = found[-1][1]  # bản được chạy gần đây nhất
    shown = old.split('/', 2)[-1]
    print('Lấy dữ liệu và cài đặt từ bản cài cũ: %s' % shown)
    tmp = os.path.join(ROOT, 'data.dang-chep')
    shutil.rmtree(tmp, ignore_errors=True)
    shutil.copytree(os.path.join(old, 'data'), tmp, symlinks=False)
    for name in KEEP:
        src = os.path.join(old, name)
        if os.path.isfile(src):
            shutil.copyfile(src, os.path.join(ROOT, name))
    os.rename(tmp, os.path.join(ROOT, 'data'))
    print('Xong: giữ nguyên mật khẩu, nhân viên, tin nhắn và phiên đăng nhập Facebook. Không cần dán lại cookie.')


if __name__ == '__main__':
    try:
        main()
    except Exception as e:  # không bao giờ chặn việc khởi động
        print('Không lấy được dữ liệu của bản cũ (%s). Tiếp tục như một lần cài mới.' % e)
        sys.exit(0)
