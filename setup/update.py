#!/usr/bin/env python3
"""Cập nhật gói tại chỗ: tải bản mới nhất từ kho ghi trong setup/kho.txt rồi chép đè lên thư mục này.

Giữ nguyên những thứ của riêng máy này: data/, accounts.txt, site.txt, web/custom.css, docker-compose.yml.
Không chạy mã nào của bản mới ở bước này; file khởi động sẽ chạy sau khi chép xong. Chỉ tải qua HTTPS từ github.com."""
import io
import os
import re
import shutil
import sys
import urllib.request
import zipfile

ROOT = os.environ.get('HUB_ROOT', '/work')
KEEP = {'accounts.txt', 'site.txt', 'web/custom.css', 'docker-compose.yml', 'cap-nhat.bat'}
SKIP_DIRS = ('data/', 'data-cu-', 'data.dang-chep/', '.git/', '.cap-nhat-tam/')
NEED = {'start.bat', 'start.sh', 'setup/setup.py', 'gateway/server.js', 'web/app.js', 'PHIEN-BAN.txt'}
MAX_BYTES = 30 * 1024 * 1024


def die(msg):
    print('KHÔNG CẬP NHẬT ĐƯỢC: ' + msg)
    sys.exit(1)


def read_source():
    cfg = {}
    with open(os.path.join(ROOT, 'setup', 'kho.txt'), encoding='utf-8-sig') as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith('#') and '=' in line:
                k, v = line.split('=', 1)
                cfg[k.strip()] = v.strip()
    m = re.match(r'^https://github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?/?$', cfg.get('repo', ''))
    branch = cfg.get('branch', 'main')
    if not m or not re.match(r'^[A-Za-z0-9_./-]+$', branch):
        die('setup/kho.txt phải có dòng "repo = https://github.com/<chủ>/<kho>" và "branch = main".')
    return m.group(1), m.group(2), branch


def version(path):
    try:
        return open(path, encoding='utf-8').read().strip()
    except OSError:
        return '?'


def main():
    owner, repo, branch = read_source()
    url = 'https://codeload.github.com/%s/%s/zip/refs/heads/%s' % (owner, repo, branch)
    print('Tải bản mới nhất từ github.com/%s/%s ...' % (owner, repo))
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'hop-thu-gop-updater'}), timeout=60) as res:
            data = res.read(MAX_BYTES + 1)
    except Exception as e:
        die('không tải được (%s). Kiểm tra mạng rồi thử lại.' % e)
    if len(data) > MAX_BYTES:
        die('gói tải về lớn bất thường.')
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        die('tệp tải về không phải gói hợp lệ.')
    names = [n for n in z.namelist() if not n.endswith('/')]
    top = names[0].split('/', 1)[0] + '/' if names else ''
    files = {}
    for n in names:
        if not n.startswith(top):
            die('gói có cấu trúc lạ.')
        rel = n[len(top):]
        parts = rel.split('/')
        if not rel or rel.startswith('/') or '..' in parts or '\\' in rel or ':' in rel:
            die('gói chứa đường dẫn không an toàn: %r' % n)
        files[rel] = n
    missing = NEED - set(files)
    if missing:
        die('gói tải về thiếu tệp: %s' % ', '.join(sorted(missing)))

    old = version(os.path.join(ROOT, 'PHIEN-BAN.txt'))
    new = z.read(files['PHIEN-BAN.txt']).decode('utf-8', 'replace').strip()
    changed = 0
    for rel, name in sorted(files.items()):
        if rel in KEEP or rel.startswith(SKIP_DIRS):
            if rel in ('accounts.txt', 'site.txt', 'web/custom.css') and not os.path.exists(os.path.join(ROOT, rel)):
                pass  # máy này chưa có thì vẫn chép bản mẫu
            elif rel == 'cap-nhat.bat' and not os.path.exists(os.path.join(ROOT, rel)):
                pass
            else:
                continue
        content = z.read(name)
        dest = os.path.join(ROOT, *rel.split('/'))
        try:
            if open(dest, 'rb').read() == content:
                continue
        except OSError:
            pass
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        tmp = dest + '.moi'
        with open(tmp, 'wb') as f:
            f.write(content)
        if rel.endswith('.sh'):
            os.chmod(tmp, 0o755)
        os.replace(tmp, dest)
        changed += 1
    if changed:
        print('Đã cập nhật %d tệp: bản %s → bản %s.' % (changed, old, new))
    else:
        print('Đang là bản mới nhất (bản %s). Không có gì thay đổi.' % new)
    print('Dữ liệu, tin nhắn và đăng nhập Facebook giữ nguyên.')


if __name__ == '__main__':
    main()
