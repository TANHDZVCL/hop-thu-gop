'use strict';
// Thử cổng (đăng nhập, nhân viên, phân quyền) qua HTTP. Chạy sau test/simulate.py, khi cổng vừa khởi động lại
// (bộ đếm chống dò mật khẩu nằm trong bộ nhớ):  docker compose restart gateway && node test/gateway-test.js
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { execFileSync } = require('child_process');

const BASE = process.env.HUB_URL || 'http://127.0.0.1:8765';
const ROOT = path.dirname(__dirname);
const NEW_OWNER_PASS = process.env.HUB_OWNER_PASS || 'chu-thu-nghiem-2026';
const made = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'simulated.json'), 'utf8')).made;
const roomsOf = (n) => (made[String(n)] || []).map(([id]) => id);
const enc = encodeURIComponent;
const ok = (text) => console.log('✓ ' + text);

async function call(token, method, url, body, raw) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined && !raw) headers['Content-Type'] = 'application/json';
  if (raw) headers['Content-Type'] = raw;
  const res = await fetch(BASE + url, { method, headers, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  const buf = Buffer.from(await res.arrayBuffer());
  let data = {};
  try { data = JSON.parse(buf.toString()); } catch {}
  return { status: res.status, data, buf, headers: res.headers };
}

// fetch tự chuẩn hóa đường dẫn; cái này gửi nguyên văn để thử đường dẫn lắt léo.
function rawGet(token, rawPath) {
  return new Promise((resolve, reject) => {
    const u = new URL(BASE);
    const req = http.request({ host: u.hostname, port: u.port, method: 'GET', path: rawPath, headers: token ? { Authorization: 'Bearer ' + token } : {} }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c)); res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject); req.end();
  });
}

const login = (user, password) => call(null, 'POST', '/hub/login', { user, password });
const sync = async (token) => Object.keys(((await call(token, 'GET', '/_matrix/client/v3/sync?timeout=0')).data.rooms || {}).join || {}).sort();
const send = (token, room, content) => call(token, 'PUT', `/_matrix/client/v3/rooms/${enc(room)}/send/m.room.message/t${Date.now()}${Math.random()}`, content);

(async () => {
  // ---- chưa đăng nhập
  assert.strictEqual((await call(null, 'GET', '/hub/me')).status, 401);
  assert.strictEqual((await call(null, 'GET', '/_matrix/client/v3/sync?timeout=0')).status, 401);
  assert.strictEqual((await call('x'.repeat(43), 'GET', '/_matrix/client/v3/sync?timeout=0')).status, 401);
  assert.strictEqual((await call(null, 'GET', '/config.json')).status, 404, 'file cấu hình cũ (từng chứa mật khẩu) không còn');
  for (const p of ['/../gateway/server.js', '/..%2f..%2fhub/gateway.json', '/%2e%2e/%2e%2e/hub/gateway.json', '/.env', '/app.js/../../data/users.json']) {
    const r = await rawGet(null, p);
    assert.ok([400, 401, 404].includes(r.status), p + ' -> ' + r.status); // 401: đường dẫn được chuẩn hóa thành /hub/…, là API cần đăng nhập
    assert.ok(!/password|salt/.test(r.text));
  }
  assert.strictEqual((await call(null, 'GET', '/')).status, 200);
  ok('chưa đăng nhập: không đọc được gì ngoài trang đăng nhập; không lấy được file ngoài thư mục web');

  // ---- chủ
  const first = execFileSync('docker', ['compose', 'exec', '-T', 'gateway', 'sh', '-c', 'cat /data/mat-khau-chu.txt 2>/dev/null || true'], { cwd: ROOT }).toString();
  const firstPass = (/Mật khẩu: (\S+)/.exec(first) || [])[1] || NEW_OWNER_PASS;
  assert.strictEqual((await login('admin', 'sai-mat-khau')).status, 401);
  let r = await login('admin', firstPass);
  assert.strictEqual(r.status, 200, 'chủ đăng nhập');
  let owner = r.data.token;
  assert.strictEqual(r.data.user.role, 'owner');
  if (first) {
    assert.strictEqual(r.data.mustChange, true);
    assert.strictEqual((await call(owner, 'POST', '/hub/password', { old: 'sai', new: NEW_OWNER_PASS })).status, 403);
    assert.strictEqual((await call(owner, 'POST', '/hub/password', { old: firstPass, new: 'ngan' })).status, 400);
    assert.strictEqual((await call(owner, 'POST', '/hub/password', { old: firstPass, new: NEW_OWNER_PASS })).status, 200);
    assert.strictEqual((await login('admin', firstPass)).status, 401, 'mật khẩu lần đầu hết hiệu lực');
    assert.strictEqual((await call(owner, 'GET', '/hub/me')).data.mustChange, false);
    assert.strictEqual(execFileSync('docker', ['compose', 'exec', '-T', 'gateway', 'sh', '-c', 'ls /data/mat-khau-chu.txt 2>/dev/null || echo gone'], { cwd: ROOT }).toString().trim(), 'gone');
    ok('chủ đăng nhập bằng mật khẩu lần đầu, đổi mật khẩu, file mật khẩu lần đầu tự xóa');
  }
  const all = await sync(owner);
  assert.ok(all.length >= 10, 'chủ thấy mọi cuộc trò chuyện');
  assert.strictEqual((await call(owner, 'GET', '/hub/me')).data.accounts.length, 4);

  // ---- tạo nhân viên
  await call(owner, 'DELETE', '/hub/users/lan');
  assert.strictEqual((await call(owner, 'POST', '/hub/users', { id: 'Lan Anh', name: 'x', password: 'mat-khau-dai', accounts: [1] })).status, 400);
  assert.strictEqual((await call(owner, 'POST', '/hub/users', { id: 'lan', name: 'Lan', password: 'ngan', accounts: [1] })).status, 400);
  assert.strictEqual((await call(owner, 'POST', '/hub/users', { id: 'lan', name: 'Lan', password: 'mat-khau-dai', accounts: [99] })).status, 400);
  assert.strictEqual((await call(owner, 'POST', '/hub/users', { id: 'lan', name: 'Lan', password: 'lan-mat-khau-1', accounts: [1, 2] })).status, 200);
  assert.strictEqual((await call(owner, 'POST', '/hub/users', { id: 'lan', name: 'Lan', password: 'lan-mat-khau-1', accounts: [1] })).status, 409);
  assert.strictEqual((await call(owner, 'POST', '/hub/users', { id: 'admin', name: 'x', password: 'lan-mat-khau-1', accounts: [] })).status, 409);
  const listed = (await call(owner, 'GET', '/hub/users')).data.users;
  assert.ok(listed.every((u) => !('hash' in u) && !('salt' in u)), 'danh sách không lộ mật khẩu băm');
  ok('chủ tạo nhân viên "lan" được xem FB 1 và FB 2; dữ liệu sai bị từ chối');

  // ---- nhân viên
  r = await login('lan', 'lan-mat-khau-1');
  assert.strictEqual(r.status, 200);
  let staff = r.data.token;
  assert.deepStrictEqual(r.data.accounts.map((a) => a.n), [1, 2]);
  assert.ok(r.data.accounts.every((a) => a.proxy === undefined), 'nhân viên không thấy proxy');
  assert.deepStrictEqual(await sync(staff), [...roomsOf(1), ...roomsOf(2)].sort(), 'nhân viên chỉ thấy cuộc trò chuyện của FB 1 và FB 2');
  ok('nhân viên chỉ thấy ' + (roomsOf(1).length + roomsOf(2).length) + ' cuộc trò chuyện của FB 1, FB 2 (chủ thấy ' + all.length + ')');

  const mine = roomsOf(1)[0], other = roomsOf(3)[0];
  assert.strictEqual((await call(staff, 'GET', `/_matrix/client/v3/rooms/${enc(mine)}/messages?dir=b&limit=5`)).status, 200);
  assert.strictEqual((await call(staff, 'GET', `/_matrix/client/v3/rooms/${enc(other)}/messages?dir=b&limit=5`)).status, 403);
  assert.strictEqual((await send(staff, other, { msgtype: 'm.text', body: 'lén gửi' })).status, 403);
  assert.strictEqual((await call(staff, 'POST', `/_matrix/client/v3/rooms/${enc(other)}/receipt/m.read/${enc('$x')}`, {})).status, 403);
  r = await rawGet(staff, `/_matrix/client/v3/rooms/${enc(mine)}/../${enc(other)}/messages?dir=b&limit=5`);
  assert.strictEqual(r.status, 403, 'đường dẫn lắt léo');
  r = await rawGet(staff, `/_matrix/client/v3/rooms/${enc(mine)}%2F..%2F${enc(other)}/messages?dir=b&limit=5`);
  assert.ok(r.status === 403 || r.status === 404, 'đường dẫn mã hóa: ' + r.status);
  for (const [method, url, body] of [
    ['GET', '/hub/users'], ['POST', '/hub/users', { id: 'x1', password: 'mat-khau-dai', accounts: [] }], ['POST', '/hub/users/lan', { accounts: [1, 2, 3, 4] }],
    ['POST', '/_matrix/client/v3/createRoom', {}], ['POST', `/_matrix/client/v3/join/${enc(other)}`, {}],
    ['GET', '/_matrix/client/v3/account/whoami'], ['GET', '/_matrix/client/v3/joined_rooms'], ['GET', `/_matrix/client/v3/rooms/${enc(mine)}/state`],
    ['PUT', `/_matrix/client/v3/rooms/${enc(mine)}/state/m.room.name/`, { name: 'x' }], ['PUT', `/_matrix/client/v3/rooms/${enc(mine)}/redact/${enc('$x')}/t1`, {}],
    ['PUT', `/_matrix/client/v3/rooms/${enc(other)}/send/m.reaction/t2`, {}], ['POST', '/_matrix/client/v3/logout', {}], ['GET', '/_synapse/admin/v1/server_version'],
    ['PUT', `/_matrix/client/v3/rooms/${enc(mine)}/send/m.room.name/t3`, { name: 'x' }], ['PUT', `/_matrix/client/v3/rooms/${enc(other)}/typing/${enc('@me:hop.local')}`, { typing: true }],
    ['PUT', `/_matrix/client/v3/rooms/${enc(mine)}/typing/${enc('@fb1bot:hop.local')}`, { typing: true }], ['GET', `/_matrix/client/v3/rooms/${enc(other)}/event/${enc('$x')}`],
    ['POST', `/_matrix/client/v3/rooms/${enc(mine)}/leave`, {}],
  ]) assert.strictEqual((await call(staff, method, url, body)).status, 403, method + ' ' + url);
  ok('nhân viên bị chặn: cuộc trò chuyện của tài khoản khác, quản lý người dùng, và mọi lệnh ngoài danh sách cho phép');

  // ---- gửi tin: gắn tên người gửi, không giả mạo được
  r = await send(staff, mine, { msgtype: 'm.text', body: 'Dạ shop còn hàng ạ', 'vn.hopthugop.by': { id: 'admin', name: 'Chủ' } });
  assert.strictEqual(r.status, 200);
  const sent = r.data.event_id;
  r = await call(owner, 'GET', `/_matrix/client/v3/rooms/${enc(mine)}/messages?dir=b&limit=5`);
  const ev = r.data.chunk.find((e) => e.event_id === sent);
  assert.deepStrictEqual(ev.content['vn.hopthugop.by'], { id: 'lan', name: 'Lan' });
  ok('tin của nhân viên được ghi tên người gửi là "Lan"; tự ghi tên người khác thì bị ghi đè');
  for (const body of ['!fb logout', '  !FB delete-portal', '> <@a:b> hi\n\n!fb logout', '!fbx']) {
    assert.strictEqual((await send(staff, mine, { msgtype: 'm.text', body })).status, 403, JSON.stringify(body));
  }
  assert.strictEqual((await send(staff, mine, { msgtype: 'm.text', body: '* x', 'm.new_content': { msgtype: 'm.text', body: '!fb logout' } })).status, 403);
  assert.strictEqual((await send(staff, mine, { msgtype: 'm.text', body: 'mã giảm giá: !fb10' })).status, 200);
  ok('nhân viên không gửi được lệnh điều khiển cầu nối (!fb …) trong cuộc trò chuyện với khách');

  // ---- thả cảm xúc, thu hồi, đang nhập, lấy một tin
  const ownerMsg = (await send(owner, mine, { msgtype: 'm.text', body: 'Tin của chủ' })).data.event_id;
  const staffMsg = (await send(staff, mine, { msgtype: 'm.text', body: 'Tin của nhân viên' })).data.event_id;
  const react = (target) => ({ 'm.relates_to': { rel_type: 'm.annotation', event_id: target, key: '❤️' } });
  r = await call(staff, 'PUT', `/_matrix/client/v3/rooms/${enc(mine)}/send/m.reaction/r${Date.now()}`, react(ownerMsg));
  assert.strictEqual(r.status, 200, 'nhân viên thả cảm xúc');
  const staffReaction = r.data.event_id;
  r = await call(staff, 'GET', `/_matrix/client/v3/rooms/${enc(mine)}/event/${enc(staffReaction)}`);
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.data.content['vn.hopthugop.by'], { id: 'lan', name: 'Lan' }, 'cảm xúc cũng ghi tên người thả');
  const redact = (who, target) => call(who, 'PUT', `/_matrix/client/v3/rooms/${enc(mine)}/redact/${enc(target)}/x${Date.now()}${Math.random()}`, {});
  assert.strictEqual((await redact(staff, ownerMsg)).status, 403, 'nhân viên không thu hồi được tin của người khác');
  assert.strictEqual((await redact(staff, staffReaction)).status, 200, 'nhân viên bỏ được cảm xúc của mình');
  assert.strictEqual((await redact(staff, staffMsg)).status, 200, 'nhân viên thu hồi được tin của mình');
  const staffMsg2 = (await send(staff, mine, { msgtype: 'm.text', body: 'Tin thứ hai của nhân viên' })).data.event_id;
  assert.strictEqual((await redact(owner, staffMsg2)).status, 200, 'chủ thu hồi được tin của nhân viên');
  r = await call(owner, 'GET', `/_matrix/client/v3/rooms/${enc(mine)}/event/${enc(staffMsg2)}`);
  assert.ok(r.status === 200 && !r.data.content.body, 'tin đã thu hồi không còn nội dung');
  assert.strictEqual((await call(staff, 'PUT', `/_matrix/client/v3/rooms/${enc(mine)}/typing/${enc('@me:hop.local')}`, { typing: true, timeout: 999999 })).status, 200);
  assert.strictEqual((await call(staff, 'PUT', `/_matrix/client/v3/rooms/${enc(mine)}/typing/${enc('@me:hop.local')}`, { typing: false })).status, 200);
  ok('thả / bỏ cảm xúc, thu hồi tin (nhân viên chỉ thu hồi được tin của mình, chủ thu hồi được mọi tin gửi đi), báo đang nhập');

  // ---- cờ chưa đọc / lưu trữ dùng chung, danh sách thành viên, tình hình tải tin cũ
  assert.strictEqual((await call(null, 'GET', '/hub/status')).status, 401);
  r = await call(staff, 'POST', '/hub/rooms/flags', { rooms: [mine], unread: true, archived: true });
  assert.strictEqual(r.status, 200);
  const marks = (f) => ({ unread: !!(f || {}).unread, archived: !!(f || {}).archived }); // (cờ còn có mốc "read" theo giờ)
  assert.deepStrictEqual(marks(r.data.flags[mine]), { unread: true, archived: true });
  assert.deepStrictEqual(marks((await call(owner, 'GET', '/hub/status')).data.flags[mine]), { unread: true, archived: true }, 'chủ thấy cờ do nhân viên đặt');
  assert.strictEqual((await call(staff, 'POST', '/hub/rooms/flags', { rooms: [other], unread: true })).status, 403, 'không đặt được cờ cho cuộc trò chuyện không được xem');
  assert.strictEqual((await call(staff, 'POST', '/hub/rooms/flags', { rooms: [mine] })).status, 400);
  assert.strictEqual((await call(owner, 'POST', '/hub/rooms/flags', { rooms: [other], unread: true })).status, 200);
  r = await call(staff, 'GET', '/hub/status');
  assert.ok(r.status === 200 && Array.isArray(r.data.history) && !(other in r.data.flags), 'nhân viên không thấy cờ của cuộc trò chuyện ngoài quyền');
  assert.strictEqual((await call(owner, 'POST', '/hub/rooms/flags', { rooms: [other], unread: false })).status, 200);
  execFileSync('python3', [path.join(__dirname, 'simulate.py'), 'say', '1', '0', 'Tin mới làm cuộc trò chuyện hết lưu trữ']);
  let unarchived = false;
  for (let i = 0; i < 40 && !unarchived; i++) { await new Promise((ok2) => setTimeout(ok2, 500)); unarchived = !((await call(owner, 'GET', '/hub/status')).data.flags[mine] || {}).archived; }
  assert.ok(unarchived, 'có tin mới thì cuộc trò chuyện tự bỏ lưu trữ');
  assert.strictEqual((await call(owner, 'POST', '/hub/rooms/flags', { rooms: [mine], unread: false })).status, 200);
  execFileSync('python3', [path.join(__dirname, 'simulate.py'), 'old', '1', '0', 'Tin cũ được tải bù', '100000']);
  let hist = null;
  for (let i = 0; i < 40 && !hist; i++) { await new Promise((ok2) => setTimeout(ok2, 500)); hist = (await call(owner, 'GET', '/hub/status')).data.history.find((h) => h.n === 1 && h.old >= 1) || null; }
  assert.ok(hist && hist.idleMs < 60000, 'cổng đếm được tin cũ đang về: ' + JSON.stringify(hist));
  // ---- chỉ mục theo thời gian: tin cũ về SAU tin mới vẫn nằm đúng chỗ
  const histPage = async (who, room, extra2) => call(who, 'GET', `/hub/history?room=${enc(room)}&limit=3${extra2 || ''}`);
  r = await histPage(owner, mine);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.data.events.length, 3);
  assert.ok(!r.data.events.some((e) => e.content.body === 'Tin cũ được tải bù'), 'trang mới nhất không chứa tin cũ vừa về');
  assert.ok(r.data.events.every((e, i2, all2) => !i2 || all2[i2 - 1].origin_server_ts <= e.origin_server_ts), 'xếp theo giờ tăng dần');
  assert.strictEqual(r.data.more, true);
  let seenOld = false, pages = 0, cursor = r.data.events[0];
  while (cursor && pages < 60) {
    const pg = await call(owner, 'GET', `/hub/history?room=${enc(mine)}&limit=100&before=${cursor.origin_server_ts}&beforeId=${enc(cursor.event_id)}`);
    assert.ok(pg.data.events.every((e) => e.origin_server_ts <= cursor.origin_server_ts), 'trang sau chỉ gồm tin cũ hơn');
    if (pg.data.events.some((e) => e.content.body === 'Tin cũ được tải bù')) { seenOld = true; assert.strictEqual(pg.data.more, false, 'tin cũ nhất nằm ở trang cuối'); assert.strictEqual(pg.data.events[0].content.body, 'Tin cũ được tải bù'); }
    cursor = pg.data.more ? pg.data.events[0] : null;
    pages++;
  }
  assert.ok(seenOld, 'lùi tới cùng thì gặp tin cũ');
  r = await call(owner, 'GET', '/hub/status?v=0');
  const sumMine = r.data.summary.rooms.find((x) => x.id === mine);
  assert.ok(sumMine && sumMine.l.content.body !== 'Tin cũ được tải bù' && sumMine.n >= 4 && sumMine.o < Date.now() - 9 * 3600e3, 'tóm tắt: tin mới nhất không đổi, tin cũ nhất lùi về đúng');
  assert.ok(!((await call(staff, 'GET', '/hub/status?v=0')).data.summary.rooms.some((x) => x.id === other)), 'nhân viên không thấy tóm tắt của cuộc trò chuyện ngoài quyền');
  assert.strictEqual((await histPage(staff, mine)).status, 200);
  assert.strictEqual((await histPage(staff, other)).status, 403);
  // đã đọc theo giờ, dùng chung
  const unreadOf = async (who) => { const d = (await call(who, 'GET', '/hub/status?v=0')).data; const x = d.summary.rooms.find((y) => y.id === mine); return x.i > ((d.flags[mine] || {}).read || 0); };
  assert.strictEqual(await unreadOf(owner), true, 'có tin đến chưa đọc');
  assert.strictEqual((await call(staff, 'POST', '/hub/rooms/flags', { rooms: [mine], read: true })).status, 200);
  assert.strictEqual(await unreadOf(owner), false, 'nhân viên đọc thì chủ cũng thấy đã đọc');
  execFileSync('python3', [path.join(__dirname, 'simulate.py'), 'old', '1', '0', 'Thêm một tin cũ nữa', '900']);
  await new Promise((ok2) => setTimeout(ok2, 2500));
  assert.strictEqual(await unreadOf(owner), false, 'tin cũ về sau không làm cuộc trò chuyện thành chưa đọc');
  execFileSync('python3', [path.join(__dirname, 'simulate.py'), 'say', '1', '0', 'Tin mới thật sự']);
  let nowUnread = false;
  for (let i = 0; i < 20 && !nowUnread; i++) { await new Promise((ok2) => setTimeout(ok2, 500)); nowUnread = await unreadOf(owner); }
  assert.ok(nowUnread, 'tin mới thật sự thì thành chưa đọc');
  // 230 tin cũ dồn về (nhiều hơn một lần đồng bộ chứa được): chỉ mục không sót, không trùng, đúng thứ tự
  const countOf = async () => ((await call(owner, 'GET', '/hub/status?v=0')).data.summary.rooms.find((x) => x.id === mine) || {}).n;
  const nBefore = await countOf();
  execFileSync('python3', [path.join(__dirname, 'simulate.py'), 'flood', '1', '0', '230']);
  let nAfter = nBefore;
  for (let i = 0; i < 60 && nAfter < nBefore + 230; i++) { await new Promise((ok2) => setTimeout(ok2, 500)); nAfter = await countOf(); }
  assert.strictEqual(nAfter, nBefore + 230, 'chỉ mục đếm đủ số tin cũ vừa về');
  const allIds = [];
  let cur2 = null, lastTs = Infinity;
  for (let pages2 = 0; pages2 < 40; pages2++) {
    const pg = await call(owner, 'GET', `/hub/history?room=${enc(mine)}&limit=100` + (cur2 ? `&before=${cur2.origin_server_ts}&beforeId=${enc(cur2.event_id)}` : ''));
    assert.strictEqual(pg.status, 200);
    for (const e of [...pg.data.events].reverse()) { assert.ok(e.origin_server_ts <= lastTs, 'giờ không tăng khi lùi về quá khứ'); lastTs = e.origin_server_ts; allIds.push(e.event_id); }
    if (!pg.data.more) break;
    cur2 = pg.data.events[0];
  }
  assert.strictEqual(allIds.length, nAfter, 'lùi hết lịch sử thì đúng bằng số tin trong chỉ mục');
  assert.strictEqual(new Set(allIds).size, allIds.length, 'không tin nào bị lặp');
  ok('chỉ mục theo thời gian: lịch sử phân trang đúng thứ tự dù tin cũ về sau; tin mới nhất và "chưa đọc" không bị tin cũ làm sai; đúng quyền');

  r = await call(staff, 'GET', `/_matrix/client/v3/rooms/${enc(mine)}/joined_members`);
  assert.ok(r.status === 200 && r.data.joined && Object.keys(r.data.joined).length >= 2);
  assert.strictEqual((await call(staff, 'GET', `/_matrix/client/v3/rooms/${enc(other)}/joined_members`)).status, 403);
  ok('cờ chưa đọc / lưu trữ dùng chung (đúng quyền, tự bỏ lưu trữ khi có tin mới), danh sách thành viên, đếm tin cũ đang về');

  // ---- ảnh / tệp
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  r = await call(staff, 'POST', '/_matrix/media/v3/upload?filename=a.png', png, 'image/png');
  assert.strictEqual(r.status, 200);
  const [, server, mediaId] = /^mxc:\/\/([^/]+)\/(.+)$/.exec(r.data.content_uri);
  r = await call(staff, 'GET', `/_matrix/client/v1/media/download/${server}/${mediaId}`);
  assert.strictEqual(r.status, 200);
  assert.ok(r.buf.equals(png), 'tải về đúng nội dung đã tải lên');
  assert.strictEqual((await call(null, 'GET', `/_matrix/client/v1/media/download/${server}/${mediaId}`)).status, 401);
  ok('tải ảnh lên và tải về qua cổng nguyên vẹn; chưa đăng nhập thì không tải được');

  // ---- đổi quyền / khóa / xóa: phiên cũ mất hiệu lực ngay
  assert.strictEqual((await call(owner, 'POST', '/hub/users/lan', { accounts: [3] })).status, 200);
  assert.strictEqual((await call(staff, 'GET', '/hub/me')).status, 401, 'đổi quyền: phải đăng nhập lại');
  staff = (await login('lan', 'lan-mat-khau-1')).data.token;
  assert.deepStrictEqual(await sync(staff), roomsOf(3).sort());
  assert.strictEqual((await send(staff, mine, { msgtype: 'm.text', body: 'x' })).status, 403);
  assert.strictEqual((await call(owner, 'POST', '/hub/users/lan', { disabled: true })).status, 200);
  assert.strictEqual((await call(staff, 'GET', '/_matrix/client/v3/sync?timeout=0')).status, 401);
  assert.strictEqual((await login('lan', 'lan-mat-khau-1')).status, 401, 'tài khoản bị khóa không đăng nhập được');
  assert.strictEqual((await call(owner, 'POST', '/hub/users/lan', { disabled: false, accounts: [1, 2] })).status, 200);
  staff = (await login('lan', 'lan-mat-khau-1')).data.token;
  const staff2 = (await login('lan', 'lan-mat-khau-1')).data.token;
  assert.strictEqual((await call(staff, 'POST', '/hub/password', { old: 'lan-mat-khau-1', new: 'lan-mat-khau-2' })).status, 200);
  assert.strictEqual((await call(staff, 'GET', '/hub/me')).status, 200);
  assert.strictEqual((await call(staff2, 'GET', '/hub/me')).status, 401, 'đổi mật khẩu: thiết bị khác bị đăng xuất');
  assert.strictEqual((await call(owner, 'POST', '/hub/users/admin', { disabled: true })).status, 400);
  assert.strictEqual((await call(owner, 'DELETE', '/hub/users/admin')).status, 400);
  ok('đổi quyền, khóa, đổi mật khẩu đều thu hồi phiên cũ; không khóa hay xóa được tài khoản chủ');

  // ---- chủ vẫn bị giới hạn trong danh sách lệnh cho phép
  assert.strictEqual((await call(owner, 'GET', '/_synapse/admin/v1/server_version')).status, 403);
  assert.strictEqual((await call(owner, 'POST', '/_matrix/client/v3/logout', {})).status, 403);
  assert.strictEqual((await call(owner, 'POST', '/hub/logout', {})).status, 200);
  assert.strictEqual((await call(owner, 'GET', '/hub/me')).status, 401);
  owner = (await login('admin', NEW_OWNER_PASS)).data.token;
  assert.ok(owner);
  ok('đăng xuất thu hồi phiên');

  // ---- chống dò mật khẩu
  for (let i = 0; i < 5; i++) assert.strictEqual((await login('lan', 'doan-mo-' + i)).status, 401);
  r = await login('lan', 'lan-mat-khau-2');
  assert.strictEqual(r.status, 429, 'sau 5 lần sai, kể cả mật khẩu đúng cũng bị chặn tạm');
  assert.strictEqual((await call(staff, 'GET', '/hub/me')).status, 200, 'phiên đang mở không bị ảnh hưởng');
  ok('sai mật khẩu 5 lần thì bị khóa tạm 15 phút: ' + r.data.error);

  console.log('\nCỔNG: TẤT CẢ BƯỚC KIỂM TRA ĐỀU ĐẠT');
})().catch((err) => { console.error('THẤT BẠI:', err); process.exit(1); });
