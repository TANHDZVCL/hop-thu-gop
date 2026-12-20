#!/usr/bin/env python3
"""Tạo tài khoản Matrix nội bộ (@me:hop.local) mà giao diện chat dùng để đăng nhập. Chạy lại không sao."""
import hashlib
import hmac
import json
import os
import sys
import time
import urllib.error
import urllib.request

ROOT = os.environ.get('HUB_ROOT', '/work')
HS = os.environ.get('HUB_HS', 'http://synapse:8008')


def call(path, body=None):
    req = urllib.request.Request(HS + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            return res.status, json.load(res)
    except urllib.error.HTTPError as e:
        return e.code, json.load(e)


def main():
    with open(os.path.join(ROOT, 'data', 'state.json'), encoding='utf-8') as f:
        state = json.load(f)
    for _ in range(60):
        try:
            status, data = call('/_synapse/admin/v1/register')
            if status == 200:
                break
        except OSError:
            pass
        time.sleep(2)
    else:
        print('Máy chủ Matrix không phản hồi.')
        sys.exit(1)
    nonce = data['nonce']
    mac = hmac.new(state['registration_shared_secret'].encode(), digestmod=hashlib.sha1)
    mac.update(b'\x00'.join([nonce.encode(), b'me', state['password'].encode(), b'notadmin']))
    status, data = call('/_synapse/admin/v1/register', {
        'nonce': nonce, 'username': 'me', 'password': state['password'], 'admin': False, 'mac': mac.hexdigest(),
        'displayname': 'Tôi',
    })
    if status == 200:
        print('Đã tạo tài khoản nội bộ.')
    elif data.get('errcode') == 'M_USER_IN_USE':
        status, data = call('/_matrix/client/v3/login', {
            'type': 'm.login.password', 'identifier': {'type': 'm.id.user', 'user': 'me'}, 'password': state['password'],
            'device_id': 'HOPTHUGOP_INIT',
        })
        if status == 200:
            print('Tài khoản nội bộ đã có sẵn.')
        elif status == 403:
            print('LỖI: dữ liệu Docker đang có thuộc về một lần cài khác (mật khẩu nội bộ không khớp).')
            print('Cách 1 - giữ dữ liệu cũ: chép thư mục "data" của thư mục cài cũ đè vào thư mục này rồi chạy lại start.')
            print('Cách 2 - cài lại từ đầu (xóa tin nhắn và đăng nhập Facebook đã lưu): chạy lệnh')
            print('    docker compose -p hop-thu-gop-h2 down -v')
            print('rồi chạy lại start.')
            sys.exit(1)
        else:  # ví dụ máy chủ đang giới hạn số lần đăng nhập: không kết luận được, cứ chạy tiếp
            print('Tài khoản nội bộ đã có sẵn (chưa kiểm tra được mật khẩu: %s).' % data.get('error', status))
    else:
        print('Không tạo được tài khoản nội bộ:', data)
        sys.exit(1)


if __name__ == '__main__':
    main()
