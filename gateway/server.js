'use strict';
// Cổng của Hộp Thư Gộp: trang web, đăng nhập, tài khoản nhân viên và phân quyền.
//
// Trình duyệt KHÔNG nói chuyện thẳng với máy chủ Matrix. Mọi yêu cầu đi qua đây:
//   - người dùng (chủ / nhân viên) đăng nhập bằng tài khoản của cổng, không phải tài khoản Matrix;
//   - cổng giữ token Matrix của @me và chỉ chuyển tiếp những lệnh nằm trong danh sách cho phép;
//   - nhân viên chỉ thấy cuộc trò chuyện của các tài khoản Facebook được cấp;
//   - mỗi tin gửi đi được gắn tên người gửi (chỉ lưu nội bộ, khách không thấy).
// Chỉ dùng thư viện có sẵn của Node.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CFG = JSON.parse(fs.readFileSync(process.env.HUB_CONFIG || '/hub/gateway.json', 'utf8'));
const DATA = process.env.HUB_DATA || '/data';
const WEB = path.resolve(process.env.HUB_WEB || '/web');
const PORT = Number(process.env.HUB_PORT || 8080);
const HS = new URL(CFG.hs || 'http://synapse:8008');
const ME = CFG.userId;
const TAG = 'vn.hopthugop.by';
const SESSION_MS = 30 * 864e5;
const OWNER_FILE = path.join(DATA, 'mat-khau-chu.txt');

const log = (...a) => console.log(new Date().toISOString(), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// ---------------------------------------------------------------- lưu trữ

function readJson(name, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8')); } catch { return fallback; }
}

function writeJson(name, value) {
  const file = path.join(DATA, name);
  fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 1), { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
}

fs.mkdirSync(DATA, { recursive: true });
let db = readJson('users.json', { users: [] });
let dbMtime = 0;
let sessions = readJson('sessions.json', {});
let sessionsDirty = false;

function statMtime() { try { return fs.statSync(path.join(DATA, 'users.json')).mtimeMs; } catch { return 0; } }
function saveDb() { writeJson('users.json', db); dbMtime = statMtime(); }
// Lệnh "reset-owner" sửa users.json từ ngoài; đọc lại nếu file đổi.
function refreshDb() { const m = statMtime(); if (m !== dbMtime) { db = readJson('users.json', db); dbMtime = m; } }
setInterval(() => { if (sessionsDirty) { sessionsDirty = false; writeJson('sessions.json', sessions); } }, 5000).unref();

const scrypt = (password, salt) => new Promise((resolve, reject) =>
  crypto.scrypt(String(password), Buffer.from(salt, 'hex'), 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? reject(e) : resolve(k.toString('hex')))));

async function setPassword(user, password) {
  user.salt = crypto.randomBytes(16).toString('hex');
  user.hash = await scrypt(password, user.salt);
}

async function checkPassword(user, password) {
  // Tài khoản không tồn tại vẫn tính một lần băm để thời gian trả lời không tiết lộ tên nào có thật.
  const salt = user ? user.salt : '00'.repeat(16);
  const got = Buffer.from(await scrypt(password, salt), 'hex');
  return !!user && crypto.timingSafeEqual(got, Buffer.from(user.hash, 'hex'));
}

function randomPassword() {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  const pick = () => Array.from(crypto.randomBytes(4), (b) => abc[b % abc.length]).join('');
  return [pick(), pick(), pick(), pick()].join('-');
}

async function resetOwner() {
  let owner = db.users.find((u) => u.role === 'owner');
  if (!owner) {
    owner = { id: 'admin', name: 'Chủ', role: 'owner', accounts: '*', created: Date.now() };
    db.users.unshift(owner);
  }
  const pw = randomPassword();
  await setPassword(owner, pw);
  owner.disabled = false;
  saveDb();
  fs.writeFileSync(OWNER_FILE, `Tên đăng nhập: ${owner.id}\nMật khẩu: ${pw}\n\nHãy đổi mật khẩu trong mục ⚙ sau khi đăng nhập. File này tự xóa khi bạn đổi mật khẩu.\n`, { mode: 0o600 });
  return owner;
}

const publicUser = (u) => ({ id: u.id, name: u.name, role: u.role, accounts: u.accounts, disabled: !!u.disabled, created: u.created, lastLogin: u.lastLogin || null });
const validAccounts = (list) => Array.isArray(list) && list.every((n) => CFG.accounts.some((a) => a.n === n));
const canSee = (user, n) => user.role === 'owner' || user.accounts === '*' || (Array.isArray(user.accounts) && user.accounts.includes(n));

function dropSessions(userId, except) {
  for (const [key, s] of Object.entries(sessions)) if (s.user === userId && key !== except) delete sessions[key];
  sessionsDirty = true;
}

// ---------------------------------------------------------------- chống dò mật khẩu

const fails = new Map();
const LIMITS = [['pair', 5], ['ip', 20], ['user', 50]];
const WINDOW = 15 * 60e3;

function failKeys(ip, userId) { return { pair: `p|${ip}|${userId}`, ip: `i|${ip}`, user: `u|${userId}` }; }

function lockedFor(ip, userId) {
  const keys = failKeys(ip, userId), now = Date.now();
  let wait = 0;
  for (const [kind, max] of LIMITS) {
    const f = fails.get(keys[kind]);
    if (f && now - f.first < WINDOW && f.n >= max) wait = Math.max(wait, f.first + WINDOW - now);
  }
  return wait;
}

function noteFail(ip, userId) {
  const keys = failKeys(ip, userId), now = Date.now();
  for (const [kind] of LIMITS) {
    const f = fails.get(keys[kind]);
    if (!f || now - f.first >= WINDOW) fails.set(keys[kind], { n: 1, first: now }); else f.n++;
  }
}

setInterval(() => { const now = Date.now(); for (const [k, f] of fails) if (now - f.first >= WINDOW) fails.delete(k); }, 60e3).unref();

// ---------------------------------------------------------------- nói chuyện với máy chủ Matrix

let mxToken = (readJson('matrix-token.json', {}) || {}).token || null;

function hsRequest(method, pathAndQuery, headers, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: HS.hostname, port: HS.port || 80, method, path: pathAndQuery, headers }, resolve);
    req.on('error', reject);
    if (body && typeof body.pipe === 'function') { body.on('aborted', () => req.destroy()); body.pipe(req); } else req.end(body || undefined);
  });
}

function readAll(stream, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    stream.on('data', (c) => {
      size += c.length;
      if (limit && size > limit) { reject(Object.assign(new Error('too large'), { tooLarge: true })); stream.destroy(); return; }
      chunks.push(c);
    });
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });
}

async function mxLogin() {
  const body = JSON.stringify({ type: 'm.login.password', identifier: { type: 'm.id.user', user: ME }, password: CFG.password, device_id: 'HOPTHUGOP', initial_device_display_name: 'Cổng Hộp Thư Gộp' });
  const res = await hsRequest('POST', '/_matrix/client/v3/login', { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, body);
  const data = JSON.parse((await readAll(res)).toString() || '{}');
  if (res.statusCode !== 200) throw new Error('đăng nhập Matrix thất bại: ' + (data.error || res.statusCode));
  mxToken = data.access_token;
  writeJson('matrix-token.json', { token: mxToken });
}

// Gọi API Matrix dưới tên @me, trả về { status, data }.
async function mx(method, pathAndQuery, body, retry = true) {
  if (!mxToken) await mxLogin();
  const payload = body === undefined ? undefined : JSON.stringify(body);
  const headers = { Authorization: 'Bearer ' + mxToken };
  if (payload !== undefined) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = Buffer.byteLength(payload); }
  const res = await hsRequest(method, pathAndQuery, headers, payload);
  const text = (await readAll(res)).toString();
  let data = {};
  try { data = JSON.parse(text || '{}'); } catch {}
  if (res.statusCode === 401 && retry) { mxToken = null; return mx(method, pathAndQuery, body, false); }
  return { status: res.statusCode, data };
}

// ---------------------------------------------------------------- cuộc trò chuyện thuộc tài khoản Facebook nào

const roomInfo = new Map(); // roomId -> { acc, mgmt, space, at }
const roomPending = new Map();
let active = 0;
const waiting = [];
const slot = () => new Promise((resolve) => { if (active < 8) { active++; resolve(); } else waiting.push(resolve); });
const release = () => { const next = waiting.shift(); if (next) next(); else active--; };

function classify(events) {
  let creator = '', bridgeBot = '', space = false;
  const members = [];
  for (const ev of events) {
    const c = ev.content || {};
    if (ev.type === 'm.room.create') { creator = c.creator || ev.sender; space = c.type === 'm.space'; }
    else if (ev.type === 'm.bridge' || ev.type === 'uk.half-shot.bridge') { if (c.bridgebot) bridgeBot = c.bridgebot; }
    else if (ev.type === 'm.room.member' && (c.membership === 'join' || c.membership === 'invite')) members.push(ev.state_key);
  }
  let a = CFG.accounts.find((x) => x.bot === bridgeBot || x.bot === creator);
  if (!a) a = CFG.accounts.find((x) => members.includes(x.bot)) || CFG.accounts.find((x) => members.some((u) => u.startsWith(x.prefix)));
  return { acc: a ? a.n : null, mgmt: !!a && !bridgeBot && creator === ME, space };
}

function getRoom(id) {
  const cached = roomInfo.get(id);
  if (cached && (cached.acc != null || Date.now() - cached.at < 30e3)) return Promise.resolve(cached);
  if (roomPending.has(id)) return roomPending.get(id);
  const p = (async () => {
    await slot();
    try {
      const r = await mx('GET', `/_matrix/client/v3/rooms/${encodeURIComponent(id)}/state`);
      const info = r.status === 200 && Array.isArray(r.data) ? classify(r.data) : { acc: null, mgmt: false, space: false };
      info.at = Date.now();
      roomInfo.set(id, info);
      return info;
    } catch { return { acc: null, mgmt: false, space: false, at: 0 }; }
    finally { release(); roomPending.delete(id); }
  })();
  roomPending.set(id, p);
  return p;
}

const roomAllowed = (user, info) => user.role === 'owner' || (info.acc != null && !info.mgmt && !info.space && canSee(user, info.acc));

// Chạy nền: tự vào cuộc trò chuyện mới mà cầu nối mời, và theo dõi thay đổi của thông tin phòng.
// Cờ của từng cuộc trò chuyện, dùng chung cho mọi thiết bị và nhân viên: "chưa đọc" (đánh dấu tay) và "lưu trữ".
// Chỉ là sổ ghi của trang chat; không đổi gì bên Facebook.
let roomFlags = readJson('room-flags.json', {});
let flagsDirty = false;
setInterval(() => { if (flagsDirty) { flagsDirty = false; writeJson('room-flags.json', roomFlags); } }, 3000).unref();
function setFlag(id, key, on) {
  const f = roomFlags[id] || {};
  if (!!f[key] === !!on) return;
  if (on) f[key] = true; else delete f[key];
  if (Object.keys(f).length) roomFlags[id] = f; else delete roomFlags[id];
  flagsDirty = true;
}
function flagsFor(user) {
  const out = {};
  for (const [id, f] of Object.entries(roomFlags)) { const info = roomInfo.get(id); if (info && roomAllowed(user, info)) out[id] = f; }
  return out;
}

// Theo dõi việc tải tin nhắn cũ: cầu nối đưa tin cũ về với thời gian gốc của tin, nên tin nào "vừa tới mà đã cũ"
// là tin đang được tải bù. Trang chat dùng số liệu này để báo còn đang tải hay đã xong.
const OLD_MS = 10 * 60e3;
const historyStats = new Map(); // số tài khoản -> { old, rooms, last, more }
function historyStat(acc) {
  let st = historyStats.get(acc);
  if (!st) { st = { old: 0, rooms: 0, last: 0, more: false }; historyStats.set(acc, st); }
  return st;
}

// ---------------------------------------------------------------- chỉ mục theo thời gian
//
// Khi sao lưu nền chạy, cầu nối đưa tin cũ về SAU tin mới, nên thứ tự "tới trước tới sau" trên máy chủ Matrix không còn là
// thứ tự thời gian. Cổng vì thế tự giữ một chỉ mục (giờ của tin, mã tin) cho từng cuộc trò chuyện và là nơi trả lời:
// tin mới nhất là tin nào, cuộc trò chuyện có bao nhiêu tin và lùi về tới ngày nào, đã đọc tới đâu, và "60 tin trước thời điểm X".
// Chỉ mục nằm trong bộ nhớ, dựng lại mỗi lần cổng khởi động (đọc lùi toàn bộ lịch sử từ máy chủ Matrix nội bộ).

const MSG_TYPES = ['m.room.message', 'm.sticker'];
const INDEX_TYPES = [...MSG_TYPES, 'm.reaction', 'm.room.redaction'];
const index = new Map(); // mã phòng -> chỉ mục
let summaryVersion = 0;

function roomIndex(id) {
  let x = index.get(id);
  if (!x) {
    x = { items: [], sorted: true, known: new Map(), reactions: new Map(), reactionOf: new Map(), edits: new Map(),
      latest: null, lastIn: 0, oldest: 0, from: null, complete: false, crawling: null, v: ++summaryVersion };
    index.set(id, x);
  }
  return x;
}
const touch = (x) => { x.v = ++summaryVersion; };
const isEdit = (ev) => { const rel = (ev.content || {})['m.relates_to']; return !!rel && rel.rel_type === 'm.replace' && !!rel.event_id; };
// Bản rút gọn của một tin để hiện ở danh sách (không kèm tệp, không kèm định dạng).
function brief(ev) {
  const c = ev.content || {};
  const content = { msgtype: c.msgtype, body: typeof c.body === 'string' ? c.body.slice(0, 200) : undefined, filename: typeof c.filename === 'string' ? c.filename.slice(0, 120) : undefined };
  if (c[TAG]) content[TAG] = c[TAG];
  if (c.url) content.url = c.url;
  return { event_id: ev.event_id, type: ev.type, sender: ev.sender, origin_server_ts: ev.origin_server_ts || 0, content };
}

// Đưa một sự kiện vào chỉ mục. Trả về true nếu là sự kiện chưa từng thấy.
function indexEvent(roomId, ev) {
  if (!ev || !ev.event_id || !INDEX_TYPES.includes(ev.type)) return false;
  const x = roomIndex(roomId);
  if (x.known.has(ev.event_id)) return false;
  const ts = ev.origin_server_ts || 0;
  const c = ev.content || {};
  const rel = c['m.relates_to'];
  x.known.set(ev.event_id, ts);
  if (ev.type === 'm.reaction') {
    if (rel && rel.event_id && typeof rel.key === 'string') {
      if (!x.reactions.has(rel.event_id)) x.reactions.set(rel.event_id, new Map());
      x.reactions.get(rel.event_id).set(ev.event_id, { key: rel.key.slice(0, 40), sender: ev.sender, ts });
      x.reactionOf.set(ev.event_id, rel.event_id);
    }
    return true;
  }
  if (ev.type === 'm.room.redaction') {
    const target = ev.redacts || c.redacts;
    const of = x.reactionOf.get(target);
    if (of) { const m = x.reactions.get(of); if (m) { m.delete(target); if (!m.size) x.reactions.delete(of); } x.reactionOf.delete(target); }
    if (x.latest && x.latest.event_id === target) { x.latest = Object.assign({}, x.latest, { content: {} }); touch(x); }
    return true;
  }
  if (isEdit(ev)) {
    const old = x.edits.get(rel.event_id);
    if (!old || old.ts < ts) x.edits.set(rel.event_id, { id: ev.event_id, ts });
    if (x.latest && x.latest.event_id === rel.event_id && c['m.new_content']) { x.latest = brief(Object.assign({}, ev, { event_id: rel.event_id, origin_server_ts: x.latest.origin_server_ts, content: Object.assign({}, c['m.new_content'], c[TAG] ? { [TAG]: c[TAG] } : {}) })); touch(x); }
    return true;
  }
  const n = x.items.length;
  if (n && (ts < x.items[n - 1][0] || (ts === x.items[n - 1][0] && ev.event_id < x.items[n - 1][1]))) x.sorted = false;
  x.items.push([ts, ev.event_id]);
  if (!x.oldest || ts < x.oldest) x.oldest = ts;
  if (!x.latest || ts > x.latest.origin_server_ts || (ts === x.latest.origin_server_ts && ev.event_id > x.latest.event_id)) x.latest = brief(ev);
  if (ev.sender !== ME && c.msgtype !== 'm.notice' && ts > x.lastIn) x.lastIn = ts;
  touch(x);
  return true;
}

function sortIndex(x) {
  if (x.sorted) return;
  x.items.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  x.sorted = true;
}

const crawlFilter = encodeURIComponent(JSON.stringify({ types: INDEX_TYPES, lazy_load_members: true }));
// Đọc lùi lịch sử của một phòng từ mốc `from`. stopAtKnown: dừng khi gặp sự kiện đã có (lấp khoảng trống giữa hai lần đồng bộ).
async function readBack(roomId, from, stopAtKnown) {
  const x = roomIndex(roomId);
  for (;;) {
    await slot();
    let r;
    try { r = await mx('GET', `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=100&filter=${crawlFilter}` + (from ? '&from=' + encodeURIComponent(from) : '')); } finally { release(); }
    if (r.status !== 200) throw new Error('messages ' + r.status);
    const chunk = r.data.chunk || [];
    let hitKnown = false;
    for (const ev of chunk) { if (!indexEvent(roomId, ev) && INDEX_TYPES.includes(ev.type)) hitKnown = true; }
    if (!r.data.end || !chunk.length) return null;
    from = r.data.end;
    if (!stopAtKnown) x.from = from;
    if (stopAtKnown && hitKnown) return from;
  }
}
// Dựng chỉ mục đầy đủ cho một phòng (một lần). Gọi nhiều lần thì dùng chung một lượt chạy.
function crawl(roomId) {
  const x = roomIndex(roomId);
  if (x.complete) return Promise.resolve();
  if (!x.crawling) {
    x.crawling = (async () => {
      try { if (x.from) await readBack(roomId, x.from, false); x.complete = true; touch(x); }
      catch (err) { log('Chưa lập xong chỉ mục cho một cuộc trò chuyện:', err.message); }
      finally { x.crawling = null; }
    })();
  }
  return x.crawling;
}
let crawlQueued = new Set();
let crawlRunning = false;
async function crawlAll() {
  if (crawlRunning) return;
  crawlRunning = true;
  try {
    while (crawlQueued.size) {
      // cuộc trò chuyện có tin gần đây nhất được lập chỉ mục trước
      const ids = [...crawlQueued].sort((a, b) => ((roomIndex(b).latest || {}).origin_server_ts || 0) - ((roomIndex(a).latest || {}).origin_server_ts || 0)).slice(0, 3);
      for (const id of ids) crawlQueued.delete(id);
      await Promise.all(ids.map((id) => crawl(id)));
    }
  } finally { crawlRunning = false; }
}

// "Đã đọc tới giờ nào" của từng cuộc trò chuyện, dùng chung cho mọi người (lưu cùng file với cờ).
function setRead(id, ts) {
  if (!(ts > 0)) return;
  const f = roomFlags[id] || {};
  if ((f.read || 0) >= ts) return;
  f.read = ts;
  roomFlags[id] = f;
  flagsDirty = true;
  const x = index.get(id);
  if (x) touch(x);
}
async function tsOfEvent(roomId, eventId) {
  const x = roomIndex(roomId);
  if (x.known.has(eventId)) return x.known.get(eventId);
  const r = await mx('GET', `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/event/${encodeURIComponent(eventId)}`);
  return r.status === 200 ? r.data.origin_server_ts || 0 : 0;
}

function summaryFor(user, sinceV) {
  const rooms = [];
  let total = 0, done = 0;
  for (const [id, x] of index) {
    const info = roomInfo.get(id);
    if (!info || info.acc == null || info.mgmt || info.space || !roomAllowed(user, info)) continue;
    total++;
    if (x.complete) done++;
    if (x.v > sinceV) rooms.push({ id, n: x.items.length, o: x.oldest, i: x.lastIn, l: x.latest, done: x.complete });
  }
  return { v: summaryVersion, rooms, indexed: done, total };
}

// Trả về tối đa `limit` tin đứng ngay trước mốc (before, beforeId) theo thời gian, kèm cảm xúc và bản sửa mới nhất của chúng.
async function historyPage(roomId, before, beforeId, limit) {
  await crawl(roomId);
  const x = roomIndex(roomId);
  sortIndex(x);
  let end = x.items.length;
  if (before) {
    let lo = 0, hi = x.items.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; const it = x.items[mid]; if (it[0] < before || (it[0] === before && beforeId && it[1] < beforeId)) lo = mid + 1; else hi = mid; }
    end = lo;
  }
  const start = Math.max(0, end - limit);
  const picked = x.items.slice(start, end);
  const fetchEvent = async (id) => {
    await slot();
    try { const r = await mx('GET', `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/event/${encodeURIComponent(id)}`); return r.status === 200 ? r.data : null; }
    catch { return null; } finally { release(); }
  };
  const events = (await Promise.all(picked.map(([, id]) => fetchEvent(id)))).filter(Boolean);
  const edits = (await Promise.all(picked.map(([, id]) => (x.edits.has(id) ? fetchEvent(x.edits.get(id).id) : null)))).filter(Boolean);
  const reactions = [];
  for (const [, id] of picked) {
    for (const [rid, r] of x.reactions.get(id) || []) {
      reactions.push({ type: 'm.reaction', event_id: rid, sender: r.sender, origin_server_ts: r.ts, content: { 'm.relates_to': { rel_type: 'm.annotation', event_id: id, key: r.key } } });
    }
  }
  return { events, edits, reactions, more: start > 0, total: x.items.length, oldest: x.oldest, complete: x.complete };
}

async function background() {
  const types = ['m.room.create', 'm.bridge', 'uk.half-shot.bridge'];
  const msgTypes = MSG_TYPES;
  const filter = encodeURIComponent(JSON.stringify({
    room: { timeline: { limit: 100, types: [...types, ...INDEX_TYPES] }, state: { types, lazy_load_members: true }, ephemeral: { types: ['m.receipt'] }, account_data: { types: [] } },
    presence: { types: [] }, account_data: { types: [] },
  }));
  const invites = new Set();
  const seenRooms = new Set();
  let since = null, ready = false;
  for (;;) {
    try {
      const r = await mx('GET', `/_matrix/client/v3/sync?timeout=30000&filter=${filter}` + (since ? '&since=' + encodeURIComponent(since) : ''));
      if (r.status !== 200) throw new Error('sync ' + r.status + ' ' + (r.data.error || ''));
      if (!ready) { ready = true; log('Đã kết nối máy chủ Matrix.'); }
      const incremental = !!since; // lần đồng bộ đầu chỉ là chụp lại hiện trạng, không tính là tin đang về
      since = r.data.next_batch;
      const rooms = r.data.rooms || {};
      for (const id of Object.keys(rooms.invite || {})) invites.add(id);
      for (const id of Object.keys(rooms.leave || {})) { roomInfo.delete(id); invites.delete(id); seenRooms.delete(id); index.delete(id); crawlQueued.delete(id); if (roomFlags[id]) { delete roomFlags[id]; flagsDirty = true; } }
      const now = Date.now();
      await Promise.all(Object.entries(rooms.join || {}).map(async ([id, j]) => {
        invites.delete(id);
        const tl = j.timeline || {};
        const events = tl.events || [];
        const changed = [...((j.state || {}).events || []), ...events].some((e) => types.includes(e.type));
        if (changed) roomInfo.delete(id);
        const isNew = !seenRooms.has(id);
        seenRooms.add(id);
        // --- chỉ mục thời gian
        const x = roomIndex(id);
        for (const ev of events) {
          indexEvent(id, ev);
          // Tin đến mà lúc tới nơi đã cũ hơn 7 ngày (tin đang được sao lưu về): không tính là chưa đọc.
          if (MSG_TYPES.includes(ev.type) && ev.sender !== ME && now - (ev.origin_server_ts || now) > 7 * 864e5) setRead(id, ev.origin_server_ts);
        }
        if (isNew) {
          if (tl.limited && tl.prev_batch) { x.from = tl.prev_batch; crawlQueued.add(id); } else { x.complete = true; touch(x); }
          // Lần đầu thấy phòng này mà chưa có mốc "đã đọc": lấy theo máy chủ (không có tin chưa đọc thì coi như đã đọc hết).
          if (!(roomFlags[id] && roomFlags[id].read) && j.unread_notifications && !j.unread_notifications.notification_count && !incremental) setRead(id, now);
        } else if (tl.limited && tl.prev_batch) {
          readBack(id, tl.prev_batch, true).catch((err) => log('Chưa lấp được khoảng trống của chỉ mục:', err.message)); // giữa hai lần đồng bộ có nhiều hơn 100 sự kiện
        }
        // @me đã đọc (trên điện thoại hoặc ở trang này): ghi mốc theo GIỜ của tin được đọc
        for (const eph of (j.ephemeral || {}).events || []) {
          if (eph.type !== 'm.receipt') continue;
          for (const [eventId, kinds] of Object.entries(eph.content || {})) {
            if (['m.read', 'm.read.private'].some((k) => kinds && kinds[k] && kinds[k][ME])) setRead(id, await tsOfEvent(id, eventId));
          }
        }
        const old = incremental ? events.filter((e) => msgTypes.includes(e.type) && now - (e.origin_server_ts || now) > OLD_MS).length : 0;
        // Có tin mới thì cuộc trò chuyện đang lưu trữ tự quay lại danh sách, như Messenger.
        if (incremental && roomFlags[id] && roomFlags[id].archived && events.some((e) => msgTypes.includes(e.type) && now - (e.origin_server_ts || now) <= OLD_MS)) setFlag(id, 'archived', false);
        if (!roomInfo.has(id) || old || (incremental && isNew)) {
          const info = await getRoom(id);
          if (!incremental || info.acc == null || info.mgmt || info.space) return;
          const st = historyStat(info.acc);
          if (isNew) { st.rooms++; st.last = Date.now(); }
          if (old) { st.old += old; st.last = Date.now(); if ((j.timeline || {}).limited) st.more = true; }
        }
      }));
      crawlAll().catch(() => {});
      for (const id of invites) {
        const j = await mx('POST', `/_matrix/client/v3/join/${encodeURIComponent(id)}`, {});
        if (j.status === 200 || j.status === 403 || j.status === 404) invites.delete(id);
      }
    } catch (err) {
      if (ready) log('Mất kết nối máy chủ Matrix:', err.message);
      ready = false;
      await sleep(3000);
    }
  }
}

// ---------------------------------------------------------------- HTTP

function send(res, status, body, headers) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': buf.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, headers));
  res.end(buf);
}
const deny = (res, status, error, errcode) => send(res, status, { error, errcode: errcode || 'HUB_DENIED' });

function clientIp(req) {
  if (CFG.trustProxy) {
    const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (xff.length) return xff[xff.length - 1];
  }
  return req.socket.remoteAddress || '';
}

async function jsonBody(req, limit) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) throw Object.assign(new Error('cần Content-Type: application/json'), { status: 415 });
  try {
    const data = JSON.parse((await readAll(req, limit)).toString() || '{}');
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('bad');
    return data;
  } catch (err) {
    throw Object.assign(new Error(err.tooLarge ? 'nội dung quá lớn' : 'JSON không hợp lệ'), { status: err.tooLarge ? 413 : 400 });
  }
}

function authenticate(req) {
  const m = /^Bearer ([A-Za-z0-9_-]{20,})$/.exec(req.headers.authorization || '');
  if (!m) return null;
  const key = sha(m[1]);
  const s = sessions[key];
  if (!s) return null;
  if (s.exp < Date.now()) { delete sessions[key]; sessionsDirty = true; return null; }
  const user = db.users.find((u) => u.id === s.user);
  if (!user || user.disabled) return null;
  if (s.exp - Date.now() < SESSION_MS - 864e5) { s.exp = Date.now() + SESSION_MS; sessionsDirty = true; }
  return { user, key };
}

const ID_RE = /^[a-z0-9][a-z0-9._-]{1,31}$/;
const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 60);
const goodPassword = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 200;

function meInfo(user) {
  return {
    user: { id: user.id, name: user.name, role: user.role },
    matrixUserId: ME,
    mustChange: user.role === 'owner' && fs.existsSync(OWNER_FILE), // chủ còn dùng mật khẩu sinh sẵn lần đầu
    accounts: CFG.accounts.filter((a) => canSee(user, a.n)).map((a) => ({
      n: a.n, name: a.name, color: a.color, bot: a.bot, prefix: a.prefix, proxy: user.role === 'owner' ? a.proxy : undefined,
    })),
  };
}

async function hubApi(req, res, url) {
  const p = url.pathname;
  if (p === '/hub/health') return send(res, 200, { ok: true });
  refreshDb();

  if (p === '/hub/login' && req.method === 'POST') {
    const body = await jsonBody(req, 4096);
    const id = String(body.user || '').trim().toLowerCase().slice(0, 64);
    const ip = clientIp(req);
    const wait = lockedFor(ip, id);
    if (wait) return send(res, 429, { error: `Sai mật khẩu quá nhiều lần. Thử lại sau ${Math.ceil(wait / 60e3)} phút.`, errcode: 'HUB_LOCKED' });
    const user = db.users.find((u) => u.id === id && !u.disabled) || null;
    if (!(await checkPassword(user, String(body.password || '')))) {
      noteFail(ip, id);
      log('Đăng nhập thất bại:', JSON.stringify(id), 'từ', ip);
      return deny(res, 401, 'Sai tên đăng nhập hoặc mật khẩu.', 'HUB_BAD_LOGIN');
    }
    fails.delete(failKeys(ip, id).pair); // đăng nhập đúng thì xóa bộ đếm sai của cặp (địa chỉ, tên) này
    const token = crypto.randomBytes(32).toString('base64url');
    sessions[sha(token)] = { user: user.id, exp: Date.now() + SESSION_MS };
    sessionsDirty = true;
    user.lastLogin = Date.now();
    saveDb();
    log('Đăng nhập:', user.id, 'từ', ip);
    return send(res, 200, Object.assign({ token }, meInfo(user)));
  }

  const auth = authenticate(req);
  if (!auth) return deny(res, 401, 'Chưa đăng nhập.', 'HUB_UNAUTHORIZED');
  const { user } = auth;

  if (p === '/hub/me' && req.method === 'GET') return send(res, 200, meInfo(user));

  // Tình hình tải tin nhắn cũ của từng tài khoản Facebook mà người này được xem (tính từ lúc cổng khởi động).
  if (p === '/hub/status' && req.method === 'GET') {
    const now = Date.now();
    return send(res, 200, {
      upMs: Math.round(process.uptime() * 1000),
      history: CFG.accounts.filter((a) => canSee(user, a.n) && historyStats.has(a.n)).map((a) => {
        const st = historyStats.get(a.n);
        return { n: a.n, old: st.old, rooms: st.rooms, more: st.more, idleMs: now - st.last };
      }),
      flags: flagsFor(user),
      summary: summaryFor(user, Number(url.searchParams.get('v')) || 0),
    });
  }

  // Một trang lịch sử theo thời gian của một cuộc trò chuyện.
  if (p === '/hub/history' && req.method === 'GET') {
    const roomId = url.searchParams.get('room') || '';
    const info = await getRoom(roomId);
    if (!roomAllowed(user, info) || (info.acc == null && user.role !== 'owner')) return deny(res, 403, 'Bạn không có quyền với cuộc trò chuyện này.');
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 60));
    return send(res, 200, await historyPage(roomId, Number(url.searchParams.get('before')) || 0, url.searchParams.get('beforeId') || '', limit));
  }

  // Đặt / bỏ cờ "chưa đọc" và "lưu trữ" cho một hay nhiều cuộc trò chuyện mà người này được xem.
  if (p === '/hub/rooms/flags' && req.method === 'POST') {
    const body = await jsonBody(req, 64 * 1024);
    const ids = Array.isArray(body.rooms) ? body.rooms.filter((x) => typeof x === 'string' && x.length < 256).slice(0, 500) : [];
    if (!ids.length || !(['unread', 'archived'].some((k) => typeof body[k] === 'boolean') || body.read === true)) return deny(res, 400, 'Yêu cầu không hợp lệ.');
    let changed = 0;
    for (const id of ids) {
      const info = await getRoom(id);
      if (info.acc == null || info.mgmt || info.space || !roomAllowed(user, info)) continue;
      for (const key of ['unread', 'archived']) if (typeof body[key] === 'boolean') setFlag(id, key, body[key]);
      if (body.read === true) { setRead(id, Math.max(Date.now(), (index.get(id) || {}).lastIn || 0)); setFlag(id, 'unread', false); } // đã đọc hết tới lúc này
      changed++;
    }
    if (!changed) return deny(res, 403, 'Bạn không có quyền với cuộc trò chuyện này.');
    return send(res, 200, { flags: flagsFor(user) });
  }

  if (p === '/hub/logout' && req.method === 'POST') { delete sessions[auth.key]; sessionsDirty = true; return send(res, 200, {}); }

  if (p === '/hub/password' && req.method === 'POST') {
    const body = await jsonBody(req, 4096);
    if (!(await checkPassword(user, String(body.old || '')))) return deny(res, 403, 'Mật khẩu hiện tại không đúng.');
    if (!goodPassword(body.new)) return deny(res, 400, 'Mật khẩu mới cần ít nhất 8 ký tự.');
    await setPassword(user, body.new);
    saveDb();
    dropSessions(user.id, auth.key);
    if (user.role === 'owner') fs.rmSync(OWNER_FILE, { force: true });
    return send(res, 200, {});
  }

  // ---- từ đây chỉ dành cho chủ
  if (!p.startsWith('/hub/users')) return deny(res, 404, 'Không có chức năng này.');
  if (user.role !== 'owner') return deny(res, 403, 'Chỉ chủ mới quản lý được nhân viên.');

  if (p === '/hub/users' && req.method === 'GET') return send(res, 200, { users: db.users.map(publicUser) });

  if (p === '/hub/users' && req.method === 'POST') {
    const body = await jsonBody(req, 8192);
    const id = String(body.id || '').trim().toLowerCase();
    const name = cleanName(body.name) || id;
    if (!ID_RE.test(id)) return deny(res, 400, 'Tên đăng nhập gồm 2–32 ký tự: chữ thường không dấu, số, dấu chấm, gạch.');
    if (db.users.some((u) => u.id === id)) return deny(res, 409, 'Tên đăng nhập này đã có.');
    if (!goodPassword(body.password)) return deny(res, 400, 'Mật khẩu cần ít nhất 8 ký tự.');
    if (!validAccounts(body.accounts)) return deny(res, 400, 'Danh sách tài khoản Facebook không hợp lệ.');
    const created = { id, name, role: 'staff', accounts: [...new Set(body.accounts)], created: Date.now() };
    await setPassword(created, body.password);
    db.users.push(created);
    saveDb();
    log('Chủ tạo nhân viên:', id);
    return send(res, 200, { user: publicUser(created) });
  }

  const m = /^\/hub\/users\/([^/]+)$/.exec(p);
  const target = m && db.users.find((u) => u.id === decodeURIComponent(m[1]));
  if (!target) return deny(res, 404, 'Không thấy người dùng này.');

  if (req.method === 'POST') {
    const body = await jsonBody(req, 8192);
    let relogin = false;
    if (body.name !== undefined) target.name = cleanName(body.name) || target.id;
    if (body.password !== undefined) {
      if (!goodPassword(body.password)) return deny(res, 400, 'Mật khẩu cần ít nhất 8 ký tự.');
      await setPassword(target, body.password);
      relogin = true;
    }
    if (body.accounts !== undefined || body.disabled !== undefined) {
      if (target.role === 'owner') return deny(res, 400, 'Không đổi quyền hay khóa tài khoản chủ được.');
      if (body.accounts !== undefined) {
        if (!validAccounts(body.accounts)) return deny(res, 400, 'Danh sách tài khoản Facebook không hợp lệ.');
        target.accounts = [...new Set(body.accounts)];
      }
      if (body.disabled !== undefined) target.disabled = !!body.disabled;
      relogin = true;
    }
    saveDb();
    // Đổi quyền, đổi mật khẩu hay khóa: mọi phiên đang mở của người đó phải đăng nhập lại.
    if (relogin) dropSessions(target.id, target.id === user.id ? auth.key : undefined);
    log('Chủ sửa người dùng:', target.id);
    return send(res, 200, { user: publicUser(target) });
  }

  if (req.method === 'DELETE') {
    if (target.role === 'owner') return deny(res, 400, 'Không xóa tài khoản chủ được.');
    db.users = db.users.filter((u) => u !== target);
    saveDb();
    dropSessions(target.id);
    log('Chủ xóa nhân viên:', target.id);
    return send(res, 200, {});
  }
  return deny(res, 405, 'Không hỗ trợ.');
}

// Những lệnh Matrix được phép. Mọi thứ khác bị từ chối, kể cả với chủ.
const ROUTES = [
  { name: 'sync', method: 'GET', re: /^\/_matrix\/client\/v3\/sync$/ },
  { name: 'messages', method: 'GET', re: /^\/_matrix\/client\/v3\/rooms\/([^/]+)\/messages$/, room: true },
  { name: 'send', method: 'PUT', re: /^\/_matrix\/client\/v3\/rooms\/([^/]+)\/send\/(?:m\.room\.message|m\.reaction)\/[^/]+$/, room: true },
  { name: 'redact', method: 'PUT', re: /^\/_matrix\/client\/v3\/rooms\/([^/]+)\/redact\/([^/]+)\/[^/]+$/, room: true },
  { name: 'typing', method: 'PUT', re: /^\/_matrix\/client\/v3\/rooms\/([^/]+)\/typing\/([^/]+)$/, room: true },
  { name: 'event', method: 'GET', re: /^\/_matrix\/client\/v3\/rooms\/([^/]+)\/event\/([^/]+)$/, room: true },
  { name: 'members', method: 'GET', re: /^\/_matrix\/client\/v3\/rooms\/([^/]+)\/joined_members$/, room: true },
  { name: 'receipt', method: 'POST', re: /^\/_matrix\/client\/v3\/rooms\/([^/]+)\/receipt\/(?:m\.read|m\.read\.private)\/[^/]+$/, room: true },
  { name: 'upload', method: 'POST', re: /^\/_matrix\/media\/v3\/upload$/ },
  { name: 'media', method: 'GET', re: /^\/_matrix\/client\/v1\/media\/(?:download|thumbnail)\/[^/]+\/[^/]+$/ },
  { name: 'join', method: 'POST', re: /^\/_matrix\/client\/v3\/join\/[^/]+$/, owner: true },
  { name: 'createRoom', method: 'POST', re: /^\/_matrix\/client\/v3\/createRoom$/, owner: true },
];

async function filterSync(user, data) {
  const out = { next_batch: data.next_batch, rooms: { join: {}, leave: {} } };
  const rooms = data.rooms || {};
  await Promise.all(Object.keys(rooms.join || {}).map(async (id) => {
    if (roomAllowed(user, await getRoom(id))) out.rooms.join[id] = rooms.join[id];
  }));
  for (const id of Object.keys(rooms.leave || {})) {
    const info = roomInfo.get(id);
    if (info && roomAllowed(user, info)) out.rooms.leave[id] = {};
  }
  return out;
}

// Cầu nối coi mọi tin bắt đầu bằng tiền tố lệnh (kể cả trong cuộc trò chuyện với khách) là lệnh điều khiển,
// ví dụ đăng xuất tài khoản Facebook. Nhân viên không được gửi những tin như vậy.
const PREFIX = CFG.commandPrefix || '!fb';
function isCommand(body) {
  const text = String(body == null ? '' : body).replace(/^(?:>[^\n]*\n|\s)+/, ''); // bỏ phần trích dẫn khi trả lời
  return text.toLowerCase().startsWith(PREFIX.toLowerCase()) || String(body == null ? '' : body).trimStart().toLowerCase().startsWith(PREFIX.toLowerCase());
}

async function matrixApi(req, res, url) {
  const auth = authenticate(req);
  if (!auth) return deny(res, 401, 'Chưa đăng nhập.', 'HUB_UNAUTHORIZED');
  const { user } = auth;
  let route = null, match = null;
  for (const r of ROUTES) { match = r.method === req.method && r.re.exec(url.pathname); if (match) { route = r; break; } }
  if (!route) return deny(res, 403, 'Lệnh này không được phép.');
  if (route.owner && user.role !== 'owner') return deny(res, 403, 'Chỉ chủ mới dùng được chức năng này.');
  if (route.room) {
    let roomId;
    try { roomId = decodeURIComponent(match[1]); } catch { return deny(res, 400, 'Mã cuộc trò chuyện không hợp lệ.'); }
    if (user.role !== 'owner' && !roomAllowed(user, await getRoom(roomId))) return deny(res, 403, 'Bạn không có quyền với cuộc trò chuyện này.');
  }

  if (!mxToken) await mxLogin();
  const target = url.pathname + url.search;
  const headers = { Authorization: 'Bearer ' + mxToken };
  let body;
  if (route.name === 'send') {
    const content = await jsonBody(req, 256 * 1024);
    if (user.role !== 'owner' && (isCommand(content.body) || isCommand((content['m.new_content'] || {}).body))) {
      return deny(res, 403, `Tin nhắn không được bắt đầu bằng "${PREFIX}" (đó là lệnh điều khiển cầu nối, chỉ chủ mới dùng được).`);
    }
    content[TAG] = { id: user.id, name: user.name }; // ai gửi — chỉ nằm trong bản lưu nội bộ, cầu nối không chuyển sang Messenger
    body = JSON.stringify(content);
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = Buffer.byteLength(body);
  } else if (route.name === 'redact') {
    // Thu hồi tin nhắn (hoặc bỏ cảm xúc). Nhân viên chỉ thu hồi được thứ do chính mình gửi; chủ thu hồi được mọi tin gửi đi.
    if (user.role !== 'owner') {
      let target;
      try { target = decodeURIComponent(match[2]); } catch { return deny(res, 400, 'Mã tin nhắn không hợp lệ.'); }
      const ev = await mx('GET', `/_matrix/client/v3/rooms/${encodeURIComponent(decodeURIComponent(match[1]))}/event/${encodeURIComponent(target)}`);
      const by = ev.status === 200 && ev.data.sender === ME && ev.data.content ? ev.data.content[TAG] : null;
      if (!by || by.id !== user.id) return deny(res, 403, 'Bạn chỉ thu hồi được tin do chính mình gửi.');
    }
    await jsonBody(req, 4096);
    body = '{}';
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = 2;
  } else if (route.name === 'typing') {
    let who;
    try { who = decodeURIComponent(match[2]); } catch { who = ''; }
    if (who !== ME) return deny(res, 403, 'Lệnh này không được phép.');
    const t = await jsonBody(req, 4096);
    body = JSON.stringify(t.typing ? { typing: true, timeout: 8000 } : { typing: false });
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = Buffer.byteLength(body);
  } else if (req.method !== 'GET') {
    body = req; // tải tệp lên: chuyển thẳng, không giữ trong bộ nhớ
    for (const h of ['content-type', 'content-length']) if (req.headers[h]) headers[h] = req.headers[h];
  }

  let up = await hsRequest(req.method, target, headers, body);
  if (up.statusCode === 401 && typeof body !== 'object') { // token Matrix hết hạn: đăng nhập lại rồi thử một lần nữa
    up.resume();
    mxToken = null;
    await mxLogin();
    headers.Authorization = 'Bearer ' + mxToken;
    up = await hsRequest(req.method, target, headers, body);
  }
  if (up.statusCode === 401) { up.resume(); mxToken = null; return deny(res, 502, 'Máy chủ nội bộ từ chối. Hãy thử lại.', 'HUB_UPSTREAM'); }

  if (route.name === 'sync' && user.role !== 'owner' && up.statusCode === 200) {
    const data = JSON.parse((await readAll(up)).toString());
    return send(res, 200, await filterSync(user, data));
  }
  const pass = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  for (const h of ['content-type', 'content-length', 'content-disposition']) if (up.headers[h]) pass[h] = up.headers[h];
  if (route.name === 'media') { pass['Cache-Control'] = 'private, max-age=86400'; pass['Content-Security-Policy'] = "sandbox; default-src 'none'"; }
  res.writeHead(up.statusCode, pass);
  up.pipe(res);
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };

function staticFile(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return deny(res, 405, 'Không hỗ trợ.');
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { return deny(res, 400, 'Đường dẫn không hợp lệ.'); }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(WEB, '.' + rel);
  const type = MIME[path.extname(file).toLowerCase()];
  if (!file.startsWith(WEB + path.sep) || rel.split('/').some((s) => s.startsWith('.')) || !type) return deny(res, 404, 'Không thấy trang.');
  fs.readFile(file, (err, buf) => {
    if (err) return deny(res, 404, 'Không thấy trang.');
    res.writeHead(200, {
      'Content-Type': type, 'Content-Length': buf.length, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
    });
    res.end(req.method === 'HEAD' ? undefined : buf);
  });
}

async function handle(req, res) {
  let url;
  try { url = new URL(req.url, 'http://hub'); } catch { return deny(res, 400, 'Yêu cầu không hợp lệ.'); }
  try {
    if (url.pathname.startsWith('/hub/')) return await hubApi(req, res, url);
    if (url.pathname.startsWith('/_matrix/') || url.pathname.startsWith('/_synapse/')) return await matrixApi(req, res, url);
    return staticFile(req, res, url);
  } catch (err) {
    if (res.headersSent) { res.destroy(); return; }
    if (err.status) return deny(res, err.status, err.message);
    log('Lỗi xử lý', req.method, url.pathname, '-', err.message);
    return deny(res, 502, 'Máy chủ nội bộ chưa sẵn sàng. Thử lại sau ít giây.', 'HUB_UPSTREAM');
  }
}

async function main() {
  if (process.argv[2] === 'reset-owner') {
    const owner = await resetOwner();
    dropSessionsOnDisk(owner.id);
    console.log(fs.readFileSync(OWNER_FILE, 'utf8'));
    return;
  }
  if (!db.users.some((u) => u.role === 'owner')) { await resetOwner(); log('Đã tạo tài khoản chủ. Mật khẩu lần đầu nằm trong file mat-khau-chu.txt.'); }
  dbMtime = statMtime();
  const server = http.createServer(handle);
  server.headersTimeout = 60e3;
  server.requestTimeout = 30 * 60e3; // đủ cho việc tải tệp lớn qua mạng chậm
  server.listen(PORT, '0.0.0.0', () => log('Cổng Hộp Thư Gộp chạy ở cổng', PORT));
  background();
}

function dropSessionsOnDisk(userId) {
  const all = readJson('sessions.json', {});
  for (const [key, s] of Object.entries(all)) if (s.user === userId) delete all[key];
  writeJson('sessions.json', all);
}

main().catch((err) => { console.error(err); process.exit(1); });
