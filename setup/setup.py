#!/usr/bin/env python3
"""Sinh toàn bộ cấu hình cho Hộp Thư Gộp (Hướng 2) từ file accounts.txt.

Chạy lại bao nhiêu lần cũng được: khóa bí mật và mật khẩu đã sinh được giữ trong data/state.json,
nên thêm tài khoản hay đổi proxy không làm mất đăng nhập của các tài khoản khác.
Chỉ dùng thư viện chuẩn của Python.
"""
import base64
import json
import os
import re
import secrets
import sys
from urllib.parse import quote

ROOT = os.environ.get('HUB_ROOT') or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
SERVER = 'hop.local'
USER = 'me'
COLORS = ['#3b82f6', '#f97316', '#10b981', '#a855f7', '#ef4444', '#eab308', '#06b6d4', '#ec4899']
# Mặc định cầu nối được dựng ngay trên máy từ thư mục bridge/ (mã nguồn chính thức + bản vá web.facebook.com).
# Đặt HUB_BRIDGE_IMAGE để dùng một image có sẵn thay vì dựng (ví dụ dock.mau.dev/mautrix/meta:latest là bản chính thức chưa vá).
BRIDGE_IMAGE = os.environ.get('HUB_BRIDGE_IMAGE', '')
BRIDGE_LOCAL_IMAGE = 'hop-thu-gop-bridge:local'
SYNAPSE_IMAGE = os.environ.get('HUB_SYNAPSE_IMAGE', 'matrixdotorg/synapse:latest')
WEB_PORT = os.environ.get('HUB_WEB_PORT', '8765')
HTTP_PORT = os.environ.get('HUB_HTTP_PORT', '80')
HTTPS_PORT = os.environ.get('HUB_HTTPS_PORT', '443')
CADDY_TLS = os.environ.get('HUB_CADDY_TLS', '')  # chỉ dùng khi thử nghiệm: "internal" = chứng chỉ tự ký
COMMAND_PREFIX = '!fb'


def die(msg):
    print('LỖI: ' + msg)
    sys.exit(1)


# ---------------------------------------------------------------- accounts.txt

def parse_proxy(raw):
    """Nhận host:port, host:port:user:pass, user:pass@host:port, có thể kèm http:// https:// socks5:// ở đầu."""
    s = raw.strip()
    if not s:
        return None
    scheme = 'http'
    m = re.match(r'^([a-z0-9]+)://', s, re.I)
    if m:
        given = m.group(1).lower()
        if given in ('http', 'https'):
            scheme = given
        elif given in ('socks5', 'socks5h', 'socks'):
            scheme = 'socks5'
        else:
            raise ValueError('loại proxy "%s" chưa hỗ trợ (chỉ http, https, socks5)' % given)
        s = s[m.end():]
    s = s.rstrip('/')
    user = pwd = ''
    if '@' in s:
        cred, hostport = s.rsplit('@', 1)
        parts = hostport.split(':')
        if len(parts) != 2:
            raise ValueError('cần user:pass@host:port')
        host, port = parts
        user, _, pwd = cred.partition(':')
    else:
        p = s.split(':')
        if len(p) == 2:
            host, port = p
        elif len(p) == 4 and p[1].isdigit():
            host, port, user, pwd = p
        elif len(p) == 4 and p[3].isdigit():
            user, pwd, host, port = p
        else:
            raise ValueError('cần host:port hoặc host:port:user:pass')
    if not re.match(r'^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$', host, re.I):
        raise ValueError('địa chỉ proxy không hợp lệ')
    if not port.isdigit() or not 1 <= int(port) <= 65535:
        raise ValueError('cổng proxy không hợp lệ')
    auth = (quote(user, safe='') + ':' + quote(pwd, safe='') + '@') if user else ''
    return {'url': '%s://%s%s:%s' % (scheme, auth, host, port), 'label': '%s://%s:%s' % (scheme, host, port)}


def read_accounts():
    path = os.path.join(ROOT, 'accounts.txt')
    if not os.path.exists(path):
        die('không thấy accounts.txt trong thư mục đang chạy.\n'
            'Thư mục này chưa phải thư mục cài đặt đầy đủ: accounts.txt phải nằm cạnh start.bat.\n'
            'Nếu bạn vừa chép bản cập nhật, hãy chép nó vào đúng thư mục cũ (nơi đang có accounts.txt và thư mục data).')
    accounts = []
    with open(path, encoding='utf-8-sig') as f:
        for lineno, line in enumerate(f, 1):
            line = line.strip()
            if not line or line.startswith('#'):
                continue
            parts = [p.strip() for p in line.split('|')]
            if len(parts) < 2 or not parts[0].isdigit():
                die('accounts.txt dòng %d: cần dạng "số | tên | proxy"' % lineno)
            n = int(parts[0])
            if not 1 <= n <= 20 or any(a['n'] == n for a in accounts):
                die('accounts.txt dòng %d: số thứ tự phải từ 1 đến 20 và không trùng nhau' % lineno)
            try:
                proxy = parse_proxy(parts[2] if len(parts) > 2 else '')
            except ValueError as e:
                die('accounts.txt dòng %d: proxy sai — %s' % (lineno, e))
            accounts.append({'n': n, 'name': parts[1] or 'FB %d' % n, 'proxy': proxy})
    if not accounts:
        die('accounts.txt chưa có tài khoản nào')
    return sorted(accounts, key=lambda a: a['n'])


def read_site():
    """site.txt: tên miền của trang chat khi chạy trên VPS. Không có tên miền thì chỉ mở trên chính máy này."""
    site = {'domain': '', 'history': '200', 'backup': 'on'}
    path = os.path.join(ROOT, 'site.txt')
    if not os.path.exists(path):
        return site
    with open(path, encoding='utf-8-sig') as f:
        for lineno, line in enumerate(f, 1):
            line = line.strip()
            if not line or line.startswith('#'):
                continue
            key, sep, value = line.partition('=')
            key, value = key.strip().lower(), value.strip()
            if not sep or key not in site:
                die('site.txt dòng %d: cần dạng "domain = chat.tenmien.com" hoặc "history = 200"' % lineno)
            site[key] = value
    d = site['domain'] = re.sub(r'^https?://', '', site['domain'].lower()).strip('/')
    if d and not (len(d) <= 253 and re.match(r'^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$', d)):
        die('site.txt: tên miền "%s" không hợp lệ (ví dụ đúng: chat.tenmien.com)' % d)
    if not re.match(r'^\d{1,5}$', site['history']) or int(site['history']) > 20000:
        die('site.txt: "history" phải là một số từ 0 đến 20000 (số tin nhắn cũ tải về cho mỗi cuộc trò chuyện)')
    site['history'] = int(site['history'])
    if site['backup'].lower() not in ('on', 'off'):
        die('site.txt: "backup" phải là on hoặc off')
    site['backup'] = site['backup'].lower() == 'on' and site['history'] > 0
    return site


# ---------------------------------------------------------------- sửa YAML theo dòng (giữ nguyên chú thích)

def _find(lines, path):
    idx = 0
    found = -1
    for depth, key in enumerate(path):
        pat = re.compile('^' + ' ' * (4 * depth) + re.escape(key) + r':')
        found = -1
        for i in range(idx, len(lines)):
            if pat.match(lines[i]):
                found = i
                break
            stripped = lines[i].strip()
            if depth and stripped and not stripped.startswith('#') and len(lines[i]) - len(lines[i].lstrip()) < 4 * depth:
                break
        if found < 0:
            raise KeyError('.'.join(path))
        idx = found + 1
    return found


def set_key(lines, path, value):
    i = _find(lines, path)
    lines[i] = ' ' * (4 * (len(path) - 1)) + path[-1] + ': ' + (value if isinstance(value, str) and value.startswith('RAW ') is False else value)
    return lines


def y(value):
    """Giá trị YAML an toàn."""
    if isinstance(value, bool):
        return 'true' if value else 'false'
    if isinstance(value, int):
        return str(value)
    return json.dumps(value, ensure_ascii=False)


def set_block(lines, path, mapping):
    """Thay toàn bộ phần con của một khóa bằng mapping mới."""
    i = _find(lines, path)
    indent = 4 * (len(path) - 1)
    j = i + 1
    while j < len(lines) and lines[j].strip() and len(lines[j]) - len(lines[j].lstrip()) > indent:
        j += 1
    child = [' ' * (indent + 4) + json.dumps(k) + ': ' + y(v) for k, v in mapping.items()]
    lines[i] = ' ' * indent + path[-1] + ':' + ('' if child else ' {}')
    lines[i + 1:j] = child
    return lines


# ---------------------------------------------------------------- sinh file

def write(path, text, mode=None):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    if mode:
        try:
            os.chmod(path, mode)
        except OSError:
            pass


def load_state():
    path = os.path.join(DATA, 'state.json')
    state = {}
    if os.path.exists(path):
        with open(path, encoding='utf-8') as f:
            state = json.load(f)
    else:
        # Lần cài mới: dữ liệu (tin nhắn, phiên đăng nhập của cầu nối) nằm trong các volume Docker riêng của lần cài này,
        # để không dùng nhầm dữ liệu còn sót của một lần cài khác (mật khẩu nội bộ sẽ không khớp).
        state['install'] = secrets.token_hex(4)
    tok = lambda: secrets.token_urlsafe(40)
    state.setdefault('password', secrets.token_urlsafe(18))
    state.setdefault('registration_shared_secret', tok())
    state.setdefault('macaroon_secret_key', tok())
    state.setdefault('form_secret', tok())
    state.setdefault('signing_key', 'ed25519 a_%s %s' % (secrets.token_hex(2), base64.b64encode(os.urandom(32)).decode().rstrip('=')))
    state.setdefault('doublepuppet', {'as_token': tok(), 'hs_token': tok()})
    state.setdefault('bridges', {})
    return state


def registration(app_id, url, tokens, bot, prefix):
    users = ''
    if bot:
        users += "    - regex: '^@%s:%s$'\n      exclusive: true\n" % (bot, SERVER.replace('.', r'\.'))
        users += "    - regex: '^@%s.*:%s$'\n      exclusive: true\n" % (prefix, SERVER.replace('.', r'\.'))
    else:  # đăng ký phụ cho "double puppeting": cầu nối được phép gửi thay bạn
        users += "    - regex: '^@.*:%s$'\n      exclusive: false\n" % SERVER.replace('.', r'\.')
    return (
        'id: %s\nurl: %s\nas_token: %s\nhs_token: %s\nsender_localpart: %s\nrate_limited: false\n'
        'namespaces:\n  users:\n%s'
        'de.sorunome.msc2409.push_ephemeral: true\nreceive_ephemeral: true\n'
    ) % (app_id, url if url else 'null', tokens['as_token'], tokens['hs_token'], tokens['sender'], users)


def bridge_config(template, acc, tokens, state, site):
    n = acc['n']
    lines = template.split('\n')
    # Mọi kết nối tới Facebook (kể cả ảnh/tệp và tin mã hóa đầu cuối) đều đi qua proxy của tài khoản.
    set_key(lines, ['network', 'proxy_media'], y(True))
    set_key(lines, ['network', 'proxy_e2ee'], y(True))
    set_key(lines, ['network', 'proxy_messenger_lite'], y(True))
    set_key(lines, ['network', 'proxy_other'], y(True))
    set_key(lines, ['bridge', 'command_prefix'], y(COMMAND_PREFIX))
    set_key(lines, ['bridge', 'personal_filtering_spaces'], y(False))
    set_block(lines, ['bridge', 'permissions'], {'@%s:%s' % (USER, SERVER): 'admin'})
    set_key(lines, ['database', 'type'], 'sqlite3-fk-wal')
    set_key(lines, ['database', 'uri'], y('file:/db/bridge.db?_txlock=immediate'))
    set_key(lines, ['homeserver', 'address'], 'http://synapse:8008')
    set_key(lines, ['homeserver', 'domain'], SERVER)
    set_key(lines, ['appservice', 'address'], 'http://bridge%d:29319' % n)
    set_key(lines, ['appservice', 'hostname'], '0.0.0.0')
    set_key(lines, ['appservice', 'port'], '29319')
    set_key(lines, ['appservice', 'id'], 'fb%d' % n)
    set_key(lines, ['appservice', 'bot', 'username'], 'fb%dbot' % n)
    set_key(lines, ['appservice', 'bot', 'displayname'], y('Cầu nối · ' + acc['name']))
    set_key(lines, ['appservice', 'as_token'], y(tokens['as_token']))
    set_key(lines, ['appservice', 'hs_token'], y(tokens['hs_token']))
    set_key(lines, ['appservice', 'username_template'], y('fb%d_{{.}}' % n))
    # Cho phép khôi phục tin nhắn mã hóa đầu cuối bằng mã PIN Messenger lúc đăng nhập (không nhập mã PIN thì bỏ qua).
    set_key(lines, ['network', 'e2ee_backfill'], y(site['history'] > 0))
    set_key(lines, ['backfill', 'enabled'], y(site['history'] > 0))
    # Số tin nhắn cũ tải về khi một cuộc trò chuyện xuất hiện lần đầu (máy chủ Matrix thường không chèn thêm lịch sử về sau được).
    set_key(lines, ['backfill', 'max_initial_messages'], str(site['history']))
    # Sao lưu nền: cầu nối cứ 20 giây lấy thêm 100 tin cũ hơn, lần lượt cho từng cuộc trò chuyện, tới khi hết lịch sử.
    # Tin cũ về SAU tin mới; cổng (gateway) xếp lại theo thời gian và tự tính "chưa đọc", nên không cần cầu nối đánh dấu đã đọc.
    set_key(lines, ['backfill', 'queue', 'enabled'], y(site['backup']))
    set_key(lines, ['backfill', 'queue', 'batch_size'], '100')
    set_key(lines, ['backfill', 'queue', 'batch_delay'], '20')
    set_key(lines, ['backfill', 'queue', 'max_batches'], '-1')
    set_key(lines, ['backfill', 'unread_hours_threshold'], '0' if site['backup'] else '720')
    set_key(lines, ['proxy', 'url'], y(acc['proxy']['url']) if acc['proxy'] else 'null')
    set_block(lines, ['double_puppet', 'servers'], {})
    set_block(lines, ['double_puppet', 'secrets'], {SERVER: 'as_token:' + state['doublepuppet']['as_token']})
    set_key(lines, ['logging', 'min_level'], 'info')
    return '\n'.join(lines)


HOMESERVER = '''# Máy chủ Matrix nội bộ — chỉ để chứa tin nhắn do cầu nối đưa về. Không kết nối với máy chủ Matrix nào khác.
server_name: "%(server)s"
pid_file: /data/homeserver.pid
listeners:
  - port: 8008
    tls: false
    type: http
    x_forwarded: true
    bind_addresses: ['0.0.0.0']
    resources:
      - names: [client]
        compress: false
database:
  name: sqlite3
  args:
    database: /data/homeserver.db
log_config: "/config/log.yaml"
media_store_path: /data/media_store
signing_key_path: "/config/signing.key"
registration_shared_secret: "%(registration_shared_secret)s"
macaroon_secret_key: "%(macaroon_secret_key)s"
form_secret: "%(form_secret)s"
report_stats: false
enable_registration: false
trusted_key_servers: []
federation_domain_whitelist: []
presence:
  enabled: false
url_preview_enabled: false
max_upload_size: 100M
rc_message: {per_second: 200, burst_count: 500}
rc_login:
  address: {per_second: 50, burst_count: 100}
  account: {per_second: 50, burst_count: 100}
rc_joins:
  local: {per_second: 100, burst_count: 200}
rc_invites:
  per_room: {per_second: 100, burst_count: 200}
  per_user: {per_second: 100, burst_count: 200}
app_service_config_files:
%(appservices)s
'''

LOG = '''version: 1
formatters:
  precise:
    format: '%(asctime)s - %(name)s - %(levelname)s - %(message)s'
handlers:
  console:
    class: logging.StreamHandler
    formatter: precise
root:
  level: WARNING
  handlers: [console]
disable_existing_loggers: false
'''

CADDY = '''# Do setup/setup.py sinh ra từ site.txt. Caddy tự xin và gia hạn chứng chỉ HTTPS cho tên miền.
%(domain)s {
%(tls)s    encode zstd gzip
    header Strict-Transport-Security "max-age=31536000"
    reverse_proxy gateway:8080
}
'''


def compose(accounts, site, state):
    out = [
        '# File này do setup/setup.py sinh ra từ accounts.txt — đừng sửa tay, hãy sửa accounts.txt rồi chạy lại.',
        'name: hop-thu-gop-h2',
        'services:',
        '  synapse:',
        '    image: ' + SYNAPSE_IMAGE,
        '    restart: unless-stopped',
        '    environment:',
        '      SYNAPSE_CONFIG_PATH: /config/homeserver.yaml',
        '      UID: "0"',
        '      GID: "0"',
        '    volumes:',
        '      - ./data/synapse:/config:ro',
        '      - synapse-data:/data',
        '  init:',
        '    image: python:3.13-alpine',
        '    restart: "no"',
        '    depends_on:',
        '      synapse:',
        '        condition: service_healthy',
        '    volumes:',
        '      - ./setup:/setup:ro',
        '      - ./data:/work/data',
        '    environment:',
        '      HUB_ROOT: /work',
        '    command: ["python", "/setup/init_user.py"]',
    ]
    for a in accounts:
        n = a['n']
        out += [
            '  bridge%d:' % n,
        ] + (['    image: ' + BRIDGE_IMAGE] if BRIDGE_IMAGE else ['    image: ' + BRIDGE_LOCAL_IMAGE, '    build: ./bridge']) + [
            '    restart: unless-stopped',
            '    depends_on:',
            '      synapse:',
            '        condition: service_healthy',
            '    environment:',
            '      UID: "0"',
            '      GID: "0"',
            '    volumes:',
            '      - ./data/bridge%d:/data' % n,
            '      - bridge%d-db:/db' % n,
        ]
    out += [
        '  gateway:',
        '    image: node:22-alpine',
        '    restart: unless-stopped',
        '    init: true',
        '    depends_on:',
        '      synapse:',
        '        condition: service_healthy',
        '      init:',
        '        condition: service_completed_successfully',
        '    command: ["node", "/app/server.js"]',
        '    ports:',
        '      - "127.0.0.1:%s:8080"' % WEB_PORT,
        '    volumes:',
        '      - ./gateway:/app:ro',
        '      - ./web:/web:ro',
        '      - ./data/gateway.json:/hub/gateway.json:ro',
        '      - ./data/gateway:/data',
    ]
    if site['domain']:
        out += [
            '  caddy:',
            '    image: caddy:2-alpine',
            '    restart: unless-stopped',
            '    depends_on:',
            '      - gateway',
            '    ports:',
            '      - "%s:80"' % HTTP_PORT,
            '      - "%s:443"' % HTTPS_PORT,
            '    volumes:',
            '      - ./data/Caddyfile:/etc/caddy/Caddyfile:ro',
            '      - caddy-data:/data',
            '      - caddy-config:/config',
        ]
    out += ['volumes:']
    for v in ['synapse-data'] + ['bridge%d-db' % a['n'] for a in accounts]:
        out += ['  %s:' % v]
        if state.get('install'):  # bản cài cũ (chưa có mã cài) giữ nguyên tên volume cũ
            out += ['    name: hop-thu-gop-h2_%s-%s' % (v, state['install'])]
    if site['domain']:
        out += ['  caddy-data:', '  caddy-config:']
    return '\n'.join(out) + '\n'


def main():
    accounts = read_accounts()
    site = read_site()
    os.makedirs(DATA, exist_ok=True)
    state = load_state()
    state['doublepuppet'].setdefault('sender', 'dp_' + secrets.token_hex(6))
    with open(os.path.join(ROOT, 'setup', 'bridge-config.template.yaml'), encoding='utf-8') as f:
        template = f.read()

    appservices = ['  - /config/appservices/doublepuppet.yaml']
    write(os.path.join(DATA, 'synapse', 'appservices', 'doublepuppet.yaml'), registration('doublepuppet', '', state['doublepuppet'], '', ''))
    web_accounts = []
    for a in accounts:
        n = a['n']
        tokens = state['bridges'].setdefault(str(n), {'as_token': secrets.token_urlsafe(40), 'hs_token': secrets.token_urlsafe(40), 'sender': 'fb%d_%s' % (n, secrets.token_hex(6))})
        reg = registration('fb%d' % n, 'http://bridge%d:29319' % n, tokens, 'fb%dbot' % n, 'fb%d_' % n)
        write(os.path.join(DATA, 'synapse', 'appservices', 'fb%d.yaml' % n), reg)
        write(os.path.join(DATA, 'bridge%d' % n, 'registration.yaml'), reg)
        write(os.path.join(DATA, 'bridge%d' % n, 'config.yaml'), bridge_config(template, a, tokens, state, site))
        appservices.append('  - /config/appservices/fb%d.yaml' % n)
        web_accounts.append({
            'n': n, 'name': a['name'], 'color': COLORS[(n - 1) % len(COLORS)],
            'bot': '@fb%dbot:%s' % (n, SERVER), 'prefix': '@fb%d_' % n,
            'proxy': a['proxy']['label'] if a['proxy'] else '',
        })

    write(os.path.join(DATA, 'synapse', 'homeserver.yaml'), HOMESERVER % dict(state, server=SERVER, appservices='\n'.join(appservices)))
    write(os.path.join(DATA, 'synapse', 'log.yaml'), LOG)
    write(os.path.join(DATA, 'synapse', 'signing.key'), state['signing_key'] + '\n')
    # Cấu hình của cổng (trang web + đăng nhập + phân quyền). Trình duyệt không bao giờ nhận được file này.
    write(os.path.join(DATA, 'gateway.json'), json.dumps({
        'hs': 'http://synapse:8008', 'userId': '@%s:%s' % (USER, SERVER), 'password': state['password'],
        'commandPrefix': COMMAND_PREFIX, 'trustProxy': bool(site['domain']), 'accounts': web_accounts,
    }, ensure_ascii=False, indent=2), 0o600)
    os.makedirs(os.path.join(DATA, 'gateway'), exist_ok=True)
    for old in ('nginx.conf', 'web-config.json'):  # file của bản cũ; web-config.json từng chứa mật khẩu nội bộ
        try:
            os.remove(os.path.join(DATA, old))
        except OSError:
            pass
    if site['domain']:
        write(os.path.join(DATA, 'Caddyfile'), CADDY % {'domain': site['domain'], 'tls': '    tls %s\n' % CADDY_TLS if CADDY_TLS else ''})
    write(os.path.join(DATA, 'state.json'), json.dumps(state, indent=2), 0o600)
    write(os.path.join(ROOT, 'docker-compose.yml'), compose(accounts, site, state))

    if site['domain']:
        print('Trang chat sẽ mở ở https://%s (cần trỏ tên miền về máy này và mở cổng 80, 443).' % site['domain'])
    else:
        print('Chưa đặt tên miền trong site.txt: trang chat chỉ mở trên chính máy này ở http://localhost:%s' % WEB_PORT)
    print('Đã sinh cấu hình cho %d tài khoản:' % len(accounts))
    for a in accounts:
        print('  %d. %-20s %s' % (a['n'], a['name'], 'proxy ' + a['proxy']['label'] if a['proxy'] else 'KHÔNG proxy (dùng IP của máy chạy Docker)'))


if __name__ == '__main__':
    main()
