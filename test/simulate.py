#!/usr/bin/env python3
"""Đóng vai cầu nối để thử giao diện mà không cần tài khoản Facebook: tạo vài cuộc trò chuyện giả cho mỗi tài khoản.
Chạy khi cụm Docker đang bật:  python3 test/simulate.py"""
import base64, json, os, subprocess, sys, time, urllib.error, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def synapse_url():
    # Máy chủ Matrix không mở cổng ra ngoài (trình duyệt chỉ đi qua cổng), nên phép thử gọi thẳng vào container.
    if os.environ.get('HUB_SYNAPSE_URL'):
        return os.environ['HUB_SYNAPSE_URL']
    ip = subprocess.check_output(['docker', 'inspect', '-f', '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}', 'hop-thu-gop-h2-synapse-1']).decode().strip()
    return 'http://%s:8008' % ip

BASE = synapse_url()
state = json.load(open(os.path.join(ROOT, 'data', 'state.json'), encoding='utf-8'))
q = urllib.parse.quote
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAT0lEQVR4nO3PQQ0AIBDAsAP/nuGNAvZYFSzZOjM7dOsA7QDtAO0A7QDtAO0A7QDtAO0A7QDtAO0A7QDtAO0A7QDtAO0A7QDtAO0A7QDtAO0BfLwBf3vRCjgAAAAASUVORK5CYII=')

def call(token, method, path, body=None, user=None, raw=None, ctype='application/json'):
    url = BASE + path + (('&' if '?' in path else '?') + 'user_id=' + q(user) if user else '')
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(url, method=method, data=data, headers={'Authorization': 'Bearer ' + token, 'Content-Type': ctype})
    try:
        return json.load(urllib.request.urlopen(req, timeout=30))
    except urllib.error.HTTPError as e:
        return {'_status': e.code, **json.load(e)}

def say(tok, room, user, body, extra=None):
    content = {'msgtype': 'm.text', 'body': body}
    content.update(extra or {})
    return call(tok, 'PUT', '/_matrix/client/v3/rooms/%s/send/m.room.message/%d' % (q(room), time.time() * 1e6), content, user)

def main():
    people = [('1001', 'Nguyễn Văn An'), ('1002', 'Trần Thị Bích'), ('1003', 'Lê Hoàng')]
    lines = ['Tối nay đi ăn không?', 'Gửi mình địa chỉ với nha https://example.com/ban-do', 'Còn hàng không shop?', 'Cảm ơn bạn nhiều 😊', 'Mai họp lúc 9h nha']
    made = {}
    for n, tokens in sorted(state['bridges'].items()):
        tok = tokens['as_token']; bot = '@fb%sbot:hop.local' % n
        for i, (pid, name) in enumerate(people[: 2 + int(n) % 2]):
            ghost = '@fb%s_%s:hop.local' % (n, pid)
            call(tok, 'POST', '/_matrix/client/v3/register', {'type': 'm.login.application_service', 'username': ghost[1:].split(':')[0]})
            call(tok, 'PUT', '/_matrix/client/v3/profile/%s/displayname' % q(ghost), {'displayname': name}, ghost)
            room = call(tok, 'POST', '/_matrix/client/v3/createRoom', {
                'name': name, 'is_direct': True, 'invite': ['@me:hop.local', ghost], 'preset': 'private_chat',
                'initial_state': [{'type': 'm.bridge', 'state_key': 'fb', 'content': {'bridgebot': bot, 'protocol': {'id': 'facebook'}}}],
            }, bot)
            rid = room.get('room_id')
            if not rid: print('lỗi tạo phòng:', room); continue
            call(tok, 'POST', '/_matrix/client/v3/join/' + q(rid), {}, ghost)
            say(tok, rid, ghost, 'Chào bạn, mình là %s (tài khoản %s)' % (name, n))
            say(tok, rid, ghost, lines[(i + int(n)) % len(lines)])
            made.setdefault(n, []).append((rid, ghost))
            if i == 0:
                up = call(tok, 'POST', '/_matrix/media/v3/upload?filename=anh.png', user=ghost, raw=PNG, ctype='image/png')
                call(tok, 'PUT', '/_matrix/client/v3/rooms/%s/send/m.room.message/%d' % (q(rid), time.time() * 1e6), {'msgtype': 'm.image', 'body': 'anh.png', 'url': up.get('content_uri'), 'info': {'mimetype': 'image/png', 'w': 64, 'h': 64}}, ghost)
            time.sleep(0.05)
    json.dump({'made': made}, open(os.path.join(ROOT, 'data', 'simulated.json'), 'w'))
    print('Đã tạo', sum(len(v) for v in made.values()), 'cuộc trò chuyện giả.')

def extra():
    """Thêm nội dung phong phú để thử giao diện: lịch sử dài, trả lời, cảm xúc, tệp, video, nhóm, đã xem, đang nhập."""
    path = os.path.join(ROOT, 'data', 'simulated.json')
    data = json.load(open(path))
    if data.get('extra'):
        print('Đã có nội dung thử mở rộng.'); return
    made = data['made']
    tok = state['bridges']['1']['as_token']; bot = '@fb1bot:hop.local'; me = '@me:hop.local'
    dp = state['doublepuppet']['as_token']  # cầu nối dùng khóa này để gửi thay @me (tin gõ từ app Facebook)
    send = lambda room, user, content, t=tok: call(t, 'PUT', '/_matrix/client/v3/rooms/%s/send/m.room.message/%d' % (q(room), time.time() * 1e6), content, user)
    def new_room(name, ghosts, kind, channel):
        room = call(tok, 'POST', '/_matrix/client/v3/createRoom', {
            'name': name, 'is_direct': kind == 'dm', 'invite': [me] + [g for g, _ in ghosts], 'preset': 'private_chat',
            'initial_state': [{'type': 'm.bridge', 'state_key': 'fb', 'content': {'bridgebot': bot, 'protocol': {'id': 'facebook'}, 'channel': {'id': channel}, 'com.beeper.room_type.v2': kind}}],
        }, bot)
        rid = room['room_id']
        for g, _ in ghosts: call(tok, 'POST', '/_matrix/client/v3/join/' + q(rid), {}, g)
        return rid
    def ghost(pid, name):
        g = '@fb1_%s:hop.local' % pid
        call(tok, 'POST', '/_matrix/client/v3/register', {'type': 'm.login.application_service', 'username': g[1:].split(':')[0]})
        call(tok, 'PUT', '/_matrix/client/v3/profile/%s/displayname' % q(g), {'displayname': name}, g)
        return (g, name)

    # 1) trò chuyện riêng có mã Facebook thật sự (để có liên kết trang cá nhân) và đủ loại tin
    khach = ghost('100012345678901', 'Mai Anh')
    rid = new_room('Mai Anh', [khach], 'dm', '100012345678901')
    for i in range(1, 76):
        send(rid, khach[0] if i % 3 else me, {'msgtype': 'm.text', 'body': 'Tin cũ số %d' % i}, tok if i % 3 else dp)
    send(rid, me, {'msgtype': 'm.text', 'body': 'phí giao hàng 20-30k/1 đơn e'}, dp)
    mine = send(rid, me, {'msgtype': 'm.text', 'body': 'vd: Phí giao hàng 10 đơn thì sẽ là\n30 x 10 = 300k + 45K (15% phụ phí)'}, dp)['event_id']
    send(rid, khach[0], {'msgtype': 'm.text', 'body': 'dạ để em báo lại khách ạ'})
    send(rid, me, {'msgtype': 'm.text', 'body': 'ok e'}, dp)
    send(rid, khach[0], {'msgtype': 'm.text', 'body': 'anh xem giúp em mẫu này với ạ https://www.facebook.com/share/v/abc123'})
    up = call(tok, 'POST', '/_matrix/media/v3/upload?filename=anh.png', user=khach[0], raw=PNG, ctype='image/png')['content_uri']
    send(rid, khach[0], {'msgtype': 'm.video', 'body': 'video.mp4', 'url': up, 'info': {'mimetype': 'video/mp4', 'thumbnail_url': up, 'w': 360, 'h': 640}})
    send(rid, khach[0], {'msgtype': 'm.file', 'body': 'bao-gia-thang-12.pdf', 'url': up, 'info': {'mimetype': 'application/pdf', 'size': 482133}})
    send(rid, khach[0], {'msgtype': 'm.text', 'body': 'em gửi link ạ'})
    send(rid, khach[0], {'msgtype': 'm.text', 'body': 'đây ạ', 'm.relates_to': {'m.in_reply_to': {'event_id': mine}}})
    call(tok, 'PUT', '/_matrix/client/v3/rooms/%s/send/m.reaction/%d' % (q(rid), time.time() * 1e6), {'m.relates_to': {'rel_type': 'm.annotation', 'event_id': mine, 'key': '❤️'}}, khach[0])
    last = send(rid, me, {'msgtype': 'm.text', 'body': 'ok để a xem'}, dp)['event_id']
    call(tok, 'POST', '/_matrix/client/v3/rooms/%s/receipt/m.read/%s' % (q(rid), q(last)), {}, khach[0])
    made['1'].append((rid, khach[0]))

    # 2) nhóm
    people = [ghost('100000000000101', 'Đỗ Quang Huy'), ghost('100000000000102', 'Vũ Thu Trang'), ghost('100000000000103', 'Bùi Minh Khôi')]
    gid = new_room('Nhóm bán hàng', people, 'group_dm', '7300000000000001')
    send(gid, people[0][0], {'msgtype': 'm.text', 'body': 'Mai 9h họp nhé cả nhà'})
    send(gid, people[1][0], {'msgtype': 'm.text', 'body': 'ok anh'})
    send(gid, people[1][0], {'msgtype': 'm.text', 'body': 'em gửi file sau'})
    send(gid, people[2][0], {'msgtype': 'm.text', 'body': '😂'})
    send(gid, me, {'msgtype': 'm.text', 'body': 'hi'}, dp)
    made['1'].append((gid, people[0][0]))
    data['extra'] = {'dm': rid, 'group': gid, 'mine': mine, 'last': last, 'ghost': khach[0]}
    json.dump(data, open(path, 'w'))
    print('Đã thêm nội dung thử mở rộng.')


def typing(room, user, on):
    return call(state['bridges']['1']['as_token'], 'PUT', '/_matrix/client/v3/rooms/%s/typing/%s' % (q(room), q(user)), {'typing': on, 'timeout': 20000}, user)


def read(room, user):
    """Người kia xem tới tin mới nhất của cuộc trò chuyện."""
    tok = state['bridges']['1']['as_token']
    chunk = call(tok, 'GET', '/_matrix/client/v3/rooms/%s/messages?dir=b&limit=1' % q(room), user=user).get('chunk') or []
    return call(tok, 'POST', '/_matrix/client/v3/rooms/%s/receipt/m.read/%s' % (q(room), q(chunk[0]['event_id'])), {}, user) if chunk else None


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == 'extra':
        extra(); sys.exit(0)
    if len(sys.argv) > 4 and sys.argv[1] == 'bot':  # python3 test/simulate.py bot <số tài khoản> <phòng> <nội dung>: bot cầu nối nói một câu
        n = sys.argv[2]
        print(call(state['bridges'][n]['as_token'], 'PUT', '/_matrix/client/v3/rooms/%s/send/m.room.message/%d' % (q(sys.argv[3]), time.time() * 1e6),
                   {'msgtype': 'm.notice', 'body': sys.argv[4]}, '@fb%sbot:hop.local' % n)); sys.exit(0)
    if len(sys.argv) > 4 and sys.argv[1] == 'flood':  # python3 test/simulate.py flood <số tài khoản> <thứ tự phòng> <số tin>: nhiều tin cũ dồn về như khi sao lưu nền chạy
        made = json.load(open(os.path.join(ROOT, 'data', 'simulated.json')))['made']
        rid, ghost = made[sys.argv[2]][int(sys.argv[3])]
        count = int(sys.argv[4]); base = time.time() - 86400 * 30
        for k in range(count):  # lô sau cũ hơn lô trước, trong mỗi lô thì tin cũ đi trước — đúng kiểu cầu nối tải ngược
            batch, pos = divmod(k, 50)
            ts = int((base - batch * 3600 + pos * 60) * 1000)
            call(state['bridges'][sys.argv[2]]['as_token'], 'PUT', '/_matrix/client/v3/rooms/%s/send/m.room.message/%d?ts=%d' % (q(rid), time.time() * 1e6, ts),
                 {'msgtype': 'm.text', 'body': 'Tin sao lưu %d' % k}, ghost if k % 4 else None) if k % 4 else call(state['doublepuppet']['as_token'], 'PUT', '/_matrix/client/v3/rooms/%s/send/m.room.message/%d?ts=%d' % (q(rid), time.time() * 1e6, ts), {'msgtype': 'm.text', 'body': 'Tin sao lưu %d' % k}, '@me:hop.local')
        print('đã gửi', count); sys.exit(0)
    if len(sys.argv) > 5 and sys.argv[1] == 'old':  # python3 test/simulate.py old <số tài khoản> <thứ tự phòng> <nội dung> <số phút trước>: một tin cũ được tải bù
        made = json.load(open(os.path.join(ROOT, 'data', 'simulated.json')))['made']
        rid, ghost = made[sys.argv[2]][int(sys.argv[3])]
        ts = int((time.time() - 60 * int(sys.argv[5])) * 1000)
        print(call(state['bridges'][sys.argv[2]]['as_token'], 'PUT', '/_matrix/client/v3/rooms/%s/send/m.room.message/%d?ts=%d' % (q(rid), time.time() * 1e6, ts),
                   {'msgtype': 'm.text', 'body': sys.argv[4]}, ghost)); sys.exit(0)
    if len(sys.argv) > 3 and sys.argv[1] == 'read':  # python3 test/simulate.py read <phòng> <người>
        print(read(sys.argv[2], sys.argv[3])); sys.exit(0)
    if len(sys.argv) > 4 and sys.argv[1] == 'typing':  # python3 test/simulate.py typing <phòng> <người> <1|0>
        print(typing(sys.argv[2], sys.argv[3], sys.argv[4] == '1')); sys.exit(0)
    if len(sys.argv) > 3 and sys.argv[1] == 'say':  # python3 test/simulate.py say <số tài khoản> <thứ tự phòng> <nội dung>
        made = json.load(open(os.path.join(ROOT, 'data', 'simulated.json')))['made']
        rid, ghost = made[sys.argv[2]][int(sys.argv[3])]
        print(say(state['bridges'][sys.argv[2]]['as_token'], rid, ghost, sys.argv[4]))
    else:
        main()
