'use strict';
// Giao diện chat của Hộp Thư Gộp (Hướng 2). Mọi yêu cầu đi qua "cổng" (gateway/server.js): cổng lo đăng nhập,
// phân quyền nhân viên, rồi chuyển tiếp tới máy chủ Matrix nội bộ; các cầu nối mautrix-meta chuyển tin giữa Matrix và Messenger.

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text; // luôn dùng textContent: nội dung tin nhắn là dữ liệu không tin cậy
  return node;
};
const enc = encodeURIComponent;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const C = '/_matrix/client/v3';
const LS = {
  get(key, fallback) { try { const v = localStorage.getItem('hub_' + key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, value) { localStorage.setItem('hub_' + key, JSON.stringify(value)); },
};
const PRESETS = { dark: 'Tối', light: 'Sáng', midnight: 'Xanh đêm', sakura: 'Hồng phấn' };

// Biểu tượng vẽ sẵn (chuỗi cố định, không chứa dữ liệu người dùng).
const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/>',
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  like: '<path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3z" fill="currentColor"/><path d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3" fill="currentColor"/>',
  reply: '<polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
  more: '<circle cx="12" cy="5" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="19" r="1.4" fill="currentColor"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  belloff: '<path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><line x1="1" y1="1" x2="23" y2="23"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  file: '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/>',
  down: '<polyline points="6 9 12 15 18 9"/>',
  up: '<polyline points="18 15 12 9 6 15"/>',
  back: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3" fill="currentColor"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  archive: '<polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/>',
};
function icon(name, size) {
  const t = document.createElement('template');
  const s = size || 20;
  t.innerHTML = `<svg class="ic" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  return t.content.firstChild;
}
function setIcon(node, name, size) { node.dataset.icon = name; const old = node.querySelector(':scope > svg.ic'); if (old) old.remove(); node.prepend(icon(name, size)); }
function iconBtn(name, title, cls) { const b = el('button', 'icon-btn' + (cls ? ' ' + cls : '')); b.type = 'button'; b.title = title; b.append(icon(name, 18)); return b; }

const TAG = 'vn.hopthugop.by'; // cổng gắn vào mỗi tin gửi đi: ai trong nhóm đã gửi
const QUICK_REACTIONS = ['❤️', '😆', '😮', '😢', '😡', '👍'];
const EMOJIS = ('😀 😃 😄 😁 😆 😅 🤣 😂 🙂 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 😴 😷 🤒 🤕 🤢 🤧 🥵 🥶 😵 🤯 🥳 😎 🤓 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 😤 😡 😠 🤬 😈 💀 💩 🤡 👻 👍 👎 👌 ✌️ 🤞 🤟 🤙 👋 👏 🙌 🙏 🤝 💪 ❤️ 🧡 💛 💚 💙 💜 🖤 💔 💕 💞 💯 🔥 ✨ ⭐ 🎉 🎁 🌹 🌸 ☀️ 🌙 ☔ ⚡ ✅ ❌ ❗ ❓ 💰 📞 📍 🕐 🚗 🍜 ☕ 🍺').split(' ');

let cfg = null;
let token = null; // phiên đăng nhập của cổng (không phải token Matrix)
let user = null;  // { id, name, role: 'owner' | 'staff' }
let me = '';      // tài khoản Matrix dùng chung mà cầu nối gửi/nhận thay
let since = null;
let synced = false;
let current = null;
let filterAcc = null;
let query = '';
let tab = 'all';
let panelKind = null;
let replyTo = null;      // tin đang được trả lời
let chatQuery = '';      // tìm trong cuộc trò chuyện
let chatHits = [];
let chatHitAt = -1;
const rooms = new Map();
const settings = Object.assign({ preset: 'dark', accent: '#3b82f6', fontSize: 14, compact: false, sendRead: true, sendTyping: true, notify: true, css: '', infoOpen: window.innerWidth >= 1180 }, LS.get('settings', {}));
const muted = new Set(LS.get('muted', []));
const openSections = Object.assign({ about: true, media: true, privacy: true }, LS.get('sections', {}));

// ------------------------------------------------ gọi API

async function api(method, path, body) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && data.errcode === 'HUB_UNAUTHORIZED' && token) { // phiên hết hạn hoặc bị chủ thu hồi
      LS.set('session', null);
      location.reload();
      await new Promise(() => {});
    }
    const err = new Error(data.error || 'HTTP ' + res.status);
    err.status = res.status;
    err.code = data.errcode;
    throw err;
  }
  return data;
}

async function loadMe() {
  const info = await api('GET', '/hub/me');
  user = info.user;
  user.mustChange = !!info.mustChange;
  me = info.matrixUserId;
  cfg = { accounts: info.accounts };
}

const isOwner = () => !!user && user.role === 'owner';
const byOf = (ev) => {
  const t = (ev.content || {})[TAG];
  return t && typeof t.id === 'string' ? { id: t.id, name: String(t.name || t.id).slice(0, 60) } : null;
};

// ------------------------------------------------ ảnh / tệp (máy chủ yêu cầu kèm token nên phải tải qua fetch)

const blobCache = new Map();
const mediaQueue = [];
let mediaActive = 0;

function mxcPath(mxc, thumb) {
  const m = /^mxc:\/\/([^/]+)\/([^/?#]+)/.exec(mxc || '');
  if (!m) return null;
  const base = `/_matrix/client/v1/media/${thumb ? 'thumbnail' : 'download'}/${enc(m[1])}/${enc(m[2])}`;
  return thumb ? `${base}?width=${thumb}&height=${thumb}&method=${thumb <= 160 ? 'crop' : 'scale'}` : base;
}

function pumpMedia() {
  while (mediaActive < 6 && mediaQueue.length) {
    const job = mediaQueue.shift();
    mediaActive++;
    fetch(job.path, { headers: { Authorization: 'Bearer ' + token } })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((b) => job.resolve(URL.createObjectURL(b)), (e) => { blobCache.delete(job.path); job.reject(e); })
      .finally(() => { mediaActive--; pumpMedia(); });
  }
}

function media(mxc, thumb) {
  const path = mxcPath(mxc, thumb);
  if (!path) return Promise.reject(new Error('no media'));
  if (!blobCache.has(path)) blobCache.set(path, new Promise((resolve, reject) => { mediaQueue.push({ path, resolve, reject }); pumpMedia(); }));
  return blobCache.get(path);
}

function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/);
  return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

function avatarEl(mxc, name, color) {
  const a = el('div', 'avatar', initials(name));
  if (color) a.style.setProperty('--acc', color);
  if (mxc) media(mxc, 96).then((url) => { const img = el('img'); img.src = url; img.alt = ''; img.draggable = false; a.replaceChildren(img); }, () => {});
  return a;
}

function fileSize(n) {
  if (!n) return '';
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(0) + ' KB';
  return (n / 1048576).toFixed(1) + ' MB';
}

// ------------------------------------------------ mô hình phòng chat

function room(id) {
  let r = rooms.get(id);
  if (!r) {
    r = { id, name: '', avatar: '', creator: '', bridgeBot: '', roomType: '', channelId: '', isSpace: false, members: new Map(), heroes: [], joined: 0,
      events: [], ids: new Set(), reactions: new Map(), edits: new Map(), extra: new Map(), typing: [], seen: new Map(),
      unread: 0, prev: undefined, loadingOlder: false, acc: null, mgmt: false, ts: 0, lastRead: null, att: null };
    rooms.set(id, r);
  }
  return r;
}

function applyState(r, ev) {
  const c = ev.content || {};
  if (ev.type === 'm.room.name') r.name = c.name || '';
  else if (ev.type === 'm.room.avatar') r.avatar = c.url || '';
  else if (ev.type === 'm.room.create') { r.creator = c.creator || ev.sender; r.isSpace = c.type === 'm.space'; }
  else if (ev.type === 'm.bridge' || ev.type === 'uk.half-shot.bridge') {
    if (c.bridgebot) r.bridgeBot = c.bridgebot;
    r.roomType = c['com.beeper.room_type.v2'] || c['com.beeper.room_type'] || r.roomType;
    if (c.channel && c.channel.id) r.channelId = String(c.channel.id);
  } else if (ev.type === 'm.room.member') r.members.set(ev.state_key, { name: c.displayname || '', avatar: c.avatar_url || '', membership: c.membership });
}

const isMessage = (ev) => ev.type === 'm.room.message' || ev.type === 'm.sticker';

function redact(r, target) {
  const ev = r.events.find((e) => e.event_id === target);
  if (ev) { ev.content = {}; ev.gone = true; }
  for (const map of r.reactions.values()) map.delete(target);
}

// Trả về true nếu đây là một tin nhắn mới hiển thị được.
function addEvent(r, ev, prepend) {
  if (!ev.event_id || r.ids.has(ev.event_id)) return false;
  r.ids.add(ev.event_id);
  if (ev.state_key != null) { if (!prepend) applyState(r, ev); return false; }
  const c = ev.content || {};
  const rel = c['m.relates_to'];
  if (ev.type === 'm.reaction' && rel && rel.event_id) {
    if (!r.reactions.has(rel.event_id)) r.reactions.set(rel.event_id, new Map());
    r.reactions.get(rel.event_id).set(ev.event_id, { key: rel.key || '👍', sender: ev.sender });
    return false;
  }
  if (ev.type === 'm.room.redaction') { redact(r, ev.redacts || c.redacts); return false; }
  if (!isMessage(ev)) return false;
  if (rel && rel.rel_type === 'm.replace' && rel.event_id) {
    const old = r.edits.get(rel.event_id);
    if (!old || old.ts < ev.origin_server_ts) r.edits.set(rel.event_id, { content: c['m.new_content'] || c, ts: ev.origin_server_ts });
    return false;
  }
  if (prepend) r.events.unshift(ev);
  else { // xếp theo giờ của tin: tin cũ đang được tải bù có thể tới sau tin mới
    const ts = ev.origin_server_ts || 0;
    let i = r.events.length;
    while (i > 0 && (r.events[i - 1].origin_server_ts || 0) > ts) i--;
    r.events.splice(i, 0, ev);
  }
  return true;
}

function applyEphemeral(r, ev) {
  const c = ev.content || {};
  if (ev.type === 'm.typing') r.typing = (c.user_ids || []).filter((u) => u !== me && !isBot(u));
  else if (ev.type === 'm.receipt') {
    for (const [eventId, kinds] of Object.entries(c)) {
      for (const [who, info] of Object.entries((kinds && kinds['m.read']) || {})) {
        if (who === me || isBot(who)) continue;
        const old = r.seen.get(who);
        const ts = (info && info.ts) || 0;
        if (!old || old.ts <= ts) r.seen.set(who, { id: eventId, ts });
      }
    }
  }
}

// Danh sách thành viên đầy đủ: cần để ghi tên những người đã xem tin trong nhóm (đồng bộ thường chỉ kèm người vừa nhắn).
async function loadMembers(r) {
  if (r.membersLoaded || r.mgmt) return;
  r.membersLoaded = true;
  try {
    const d = await api('GET', `${C}/rooms/${enc(r.id)}/joined_members`);
    for (const [u, m] of Object.entries(d.joined || {})) {
      const old = r.members.get(u) || {};
      r.members.set(u, { name: m.display_name || old.name || '', avatar: m.avatar_url || old.avatar || '', membership: 'join' });
    }
    if (r.id === current) { nodeCache = new Map(); renderMessages(); renderInfo(); }
  } catch { r.membersLoaded = false; }
}

const accOf = (n) => cfg.accounts.find((a) => a.n === n) || null;
const isBot = (userId) => cfg.accounts.some((a) => a.bot === userId);

function classify(r) {
  const hasBot = (a) => r.members.has(a.bot) || r.heroes.includes(a.bot);
  let a = cfg.accounts.find((x) => x.bot === r.bridgeBot || x.bot === r.creator);
  if (!a) a = cfg.accounts.find(hasBot) || cfg.accounts.find((x) => [...r.members.keys()].some((u) => u.startsWith(x.prefix)));
  r.acc = a ? a.n : null;
  r.mgmt = !!a && !r.bridgeBot && r.creator === me; // phòng điều khiển: do mình tạo để ra lệnh cho bot cầu nối
}

function memberName(r, userId) {
  const m = r.members.get(userId);
  if (m && m.name) return m.name;
  if (userId === me) return 'Bạn';
  return userId.slice(1).split(':')[0];
}
const firstName = (name) => String(name || '').trim().split(/\s+/).pop() || name;

// Những người còn lại trong cuộc trò chuyện. Phòng đã có tên thì máy chủ không gửi "heroes", khi đó dùng danh sách thành viên đã biết.
function others(r) {
  const list = r.heroes.filter((u) => u !== me && !isBot(u));
  if (list.length) return list;
  return [...r.members.entries()].filter(([u, m]) => u !== me && !isBot(u) && m.membership !== 'leave').map(([u]) => u);
}
// Nhóm hay trò chuyện riêng: cầu nối ghi loại phòng vào m.bridge; không có thì đoán theo số người.
function isGroup(r) {
  if (r.roomType) return r.roomType !== 'dm';
  return others(r).length > 1;
}
function otherUser(r) {
  if (isGroup(r)) return null;
  const a = accOf(r.acc);
  const list = others(r);
  return (a && list.find((u) => u.startsWith(a.prefix))) || list[0] || null;
}
// Mã Facebook của người kia nằm ngay trong tên tài khoản ảo mà cầu nối tạo: @fb1_<mã>:máy-chủ
function fbId(r) {
  if (isGroup(r)) return '';
  const a = accOf(r.acc), u = otherUser(r);
  const id = a && u && u.startsWith(a.prefix) ? u.slice(a.prefix.length).split(':')[0] : '';
  if (/^\d{5,}$/.test(id)) return id;
  return /^\d{5,}$/.test(r.channelId) ? r.channelId : ''; // trò chuyện riêng: mã cuộc trò chuyện chính là mã của người kia
}
const profileUrl = (r) => (fbId(r) ? 'https://www.facebook.com/' + fbId(r) : '');
function threadUrl(r) {
  const id = /^\d{5,}$/.test(r.channelId) ? r.channelId : fbId(r);
  return id ? 'https://www.facebook.com/messages/t/' + id : '';
}

function roomName(r) {
  if (r.mgmt) { const a = accOf(r.acc); return 'Điều khiển cầu nối · ' + (a ? a.name : ''); }
  if (r.name) return r.name;
  return others(r).map((u) => memberName(r, u)).join(', ') || 'Cuộc trò chuyện';
}

function roomAvatar(r) {
  if (r.avatar) return r.avatar;
  const other = others(r)[0];
  const m = other && r.members.get(other);
  return (m && m.avatar) || '';
}

const contentOf = (r, ev) => (r.edits.has(ev.event_id) ? r.edits.get(ev.event_id).content : ev.content || {});
const isGone = (ev, c) => ev.gone || (!c.msgtype && ev.type !== 'm.sticker');
const kindOf = (ev, c) => (ev.type === 'm.sticker' ? 'm.sticker' : c.msgtype);
// Thông báo của cầu nối chen vào cuộc trò chuyện với khách (ví dụ "tin chưa gửi được").
const isSystem = (r, ev) => !r.mgmt && (ev.content || {}).msgtype === 'm.notice' && ev.sender !== me;

// Bot cầu nối chỉ nói tiếng Anh. Dịch những câu hay gặp; câu lạ thì giữ nguyên.
const BOT_STATES = {
  CONNECTED: 'đang kết nối tốt', CONNECTING: 'đang kết nối…', BACKFILLING: 'đang tải tin nhắn cũ', STARTING: 'đang khởi động',
  TRANSIENT_DISCONNECT: 'tạm mất kết nối, đang tự thử lại', BAD_CREDENTIALS: 'phiên đăng nhập hết hiệu lực — cần đăng nhập lại bằng cookie mới',
  UNKNOWN_ERROR: 'gặp lỗi không rõ', LOGGED_OUT: 'đã đăng xuất', UNCONFIGURED: 'chưa đăng nhập', RUNNING: 'đang chạy', BRIDGE_UNREACHABLE: 'cầu nối không phản hồi',
};
const BOT_REASONS = [
  [/Got logged out immediately/i, 'Facebook đăng xuất phiên này ngay lập tức (cookie đã hết hiệu lực hoặc bị từ chối). Hãy bấm “Sao chép cookie” lại trong app Hướng 1 rồi thử lần nữa.'],
  [/(?:Challenge|Checkpoint|Consent) required/i, 'Facebook yêu cầu xác minh tài khoản (checkpoint). Hãy mở Facebook trong app Hướng 1, hoàn tất bước xác minh, rồi sao chép cookie và thử lại.'],
  [/Missing cookies/i, 'thiếu cookie. Hãy bấm “Sao chép cookie” lại rồi dán nguyên văn.'],
  [/rate-limiting login attempts/i, 'Facebook đang tạm giới hạn số lần đăng nhập từ mạng này. Hãy chờ ít phút rồi thử lại.'],
  [/error while loading your messages/i, 'Facebook báo lỗi khi tải tin nhắn sau khi đăng nhập. Hãy thử lại sau.'],
  [/Internal error logging in/i, 'cầu nối gặp lỗi nội bộ khi đăng nhập. Hãy thử lại; nếu vẫn lỗi, xem nhật ký của cầu nối.'],
];
const BOT_RULES = [
  [/^Hello, I'm an? (.+?) bridge bot\.[\s\S]*management room\.$/, (m) => `Xin chào, tôi là bot cầu nối ${m[1]}.\n\nĐây là phòng điều khiển của tài khoản này. Bình thường bạn không cần gõ lệnh ở đây: hãy dùng mục “Tài khoản & cầu nối” để đăng nhập.`],
  [/^Hello, I'm an? (.+?) bridge bot\.[\s\S]*$/, (m) => `Xin chào, tôi là bot cầu nối ${m[1]}.`],
  [/^Enter a JSON object with your cookies[\s\S]*$/, () => 'Đang chờ cookie của tài khoản (trang chat tự gửi khi bạn bấm “Đăng nhập bằng cookie”).'],
  [/^Login URL: <(.+?)>[\s\S]*$/, (m) => 'Trang lấy cookie: ' + m[1]],
  [/^(?:Successfully logged in|Logged in) as (.+?)(?: \((\d+)\))?$/, (m) => `✅ Đăng nhập thành công: ${m[1]}${m[2] ? ' (ID ' + m[2] + ')' : ''}.\nCác cuộc trò chuyện sẽ lần lượt hiện ở danh sách bên trái trong vài phút.`],
  [/^(?:Login failed|Failed to start login|Failed to prepare login process|Failed to submit input): ([\s\S]*)$/, (m) => { const r = BOT_REASONS.find(([re]) => re.test(m[1])); return '❌ Đăng nhập thất bại: ' + (r ? r[1] : m[1]); }],
  [/^Facebook needs you to complete a security check[\s\S]*$/, () => 'Facebook yêu cầu hoàn tất bước kiểm tra bảo mật. Hãy mở Facebook trong app Hướng 1, làm xong bước đó, rồi sao chép cookie và thử lại.'],
  [/^Facebook couldn't load your messages[\s\S]*$/, () => 'Facebook không tải được tin nhắn. Hãy mở Messenger trong app Hướng 1 để đăng nhập, rồi sao chép cookie và thử lại.'],
  [/^Sign in to Facebook in the browser[\s\S]*$/, () => 'Hãy đăng nhập Facebook trong app Hướng 1 rồi sao chép cookie và thử lại.'],
  [/^You're not logged in$/, () => 'Tài khoản này chưa đăng nhập.'],
  [/^Logged out$/, () => 'Đã đăng xuất.'],
  [/^Unknown command, use the `help` command for help\.$/, () => 'Lệnh không đúng. Gõ !fb help để xem danh sách lệnh.'],
  [/^Missing some keys: ([\s\S]*)$/, (m) => 'Cookie thiếu các mục: ' + m[1] + '. Hãy bấm “Sao chép cookie” lại rồi dán nguyên văn.'],
  [/^(?:Failed to parse input as JSON|Failed to parse curl|Input is not valid JSON)[\s\S]*$/, () => 'Cookie không đúng định dạng. Hãy bấm “Sao chép cookie” lại trong app Hướng 1 rồi dán nguyên văn.'],
  [/^You already have an ongoing (.+?)\. You can use `(.+?)` to cancel it\.$/, (m) => `Đang có một lượt đăng nhập dở dang. Gõ ${m[2]} để hủy rồi thử lại.`],
  [/^.+ cancelled\.$/, () => 'Đã hủy.'],
  [/^No ongoing command\.$/, () => 'Không có lệnh nào đang chạy.'],
  [/^Login `(.+?)` not found$/, (m) => `Không thấy phiên đăng nhập ${m[1]}.`],
  // khôi phục tin nhắn mã hóa đầu cuối bằng mã PIN
  [/^Restore your encrypted Messenger chat history\?[\s\S]*$/, () => 'Khôi phục tin nhắn cũ của các cuộc trò chuyện mã hóa đầu cuối? Việc này cần mã PIN “lưu trữ bảo mật” mà bạn đã đặt trong Messenger.'],
  [/^Please enter your Encrypted chat history\b[\s\S]*$/, () => 'Hãy gõ một trong ba chữ sau rồi bấm Enter:\n• restore — khôi phục bằng mã PIN 6 số\n• recovery_code — khôi phục bằng mã khôi phục 40 ký tự\n• skip — bỏ qua, không tải tin mã hóa cũ'],
  [/^Couldn't verify your PIN\. Messenger reports (\d+) attempts? remaining\.[\s\S]*$/, (m) => `❌ Mã PIN không đúng. Messenger báo còn ${m[1]} lần thử.\nNếu không nhớ chắc mã PIN, hãy gõ skip để bỏ qua: nhập sai hết số lần thì Messenger khóa việc khôi phục bằng mã PIN.`],
  [/^Your PIN was entered incorrectly too many times[\s\S]*$/, () => '❌ Mã PIN đã bị nhập sai quá nhiều lần. Hãy đặt lại mã PIN trong Messenger trên thiết bị còn giữ tin nhắn, rồi đăng nhập lại ở đây.'],
  [/^Enter your six-digit PIN[\s\S]*$/, () => 'Mã PIN phải gồm đúng 6 chữ số. Hãy nhập lại, hoặc gõ skip để bỏ qua.'],
  [/^Couldn't restore encrypted history\.[\s\S]*$/, () => 'Chưa khôi phục được tin nhắn mã hóa. Hãy nhập lại mã PIN, hoặc gõ skip để bỏ qua.'],
  [/^Enter your Messenger secure storage PIN[\s\S]*$/, () => 'Nhập mã PIN lưu trữ bảo mật của Messenger để khôi phục tin nhắn mã hóa.'],
  [/^Please enter your Secure storage PIN\b[\s\S]*$/, () => 'Gõ mã PIN 6 số rồi bấm Enter (tin chứa mã PIN được che và cầu nối xóa ngay sau khi đọc). Gõ skip để bỏ qua.'],
  [/^Your encrypted chat history is protected with a recovery code[\s\S]*$/, () => 'Kho tin nhắn mã hóa của tài khoản này được bảo vệ bằng mã khôi phục 40 ký tự, không phải mã PIN.'],
  [/^Enter your 40-character[\s\S]*$/, () => 'Nhập mã khôi phục 40 ký tự của Messenger để khôi phục tin nhắn mã hóa.'],
  [/^Please enter your Recovery code\b[\s\S]*$/, () => 'Gõ mã khôi phục 40 ký tự rồi bấm Enter. Gõ skip để bỏ qua.'],
  [/^Couldn't restore encrypted history with that recovery code[\s\S]*$/, () => 'Mã khôi phục không dùng được. Hãy kiểm tra và nhập lại, hoặc gõ skip để bỏ qua.'],
  [/^Restored encrypted chat history\.$/, () => '✅ Đã khôi phục kho tin nhắn mã hóa. Tin cũ của các cuộc trò chuyện mã hóa sẽ lần lượt hiện ra.'],
  [/^Encrypted chat history is already restored\.$/, () => 'Kho tin nhắn mã hóa đã được khôi phục từ trước.'],
  [/^(?:Skipped restoring encrypted chat history|Continued without restoring encrypted chat history)\.$/, () => 'Đã bỏ qua việc khôi phục tin nhắn mã hóa.'],
  [/^Messenger has no encrypted chat history backup for this account\.$/, () => 'Tài khoản này chưa bật “lưu trữ bảo mật” trên Messenger nên không có kho tin nhắn mã hóa để khôi phục.'],
  [/^(?:Couldn't check your saved history|Messenger hasn't confirmed history setup yet)[\s\S]*$/, () => 'Chưa kiểm tra được kho tin nhắn mã hóa. Gõ restore để thử lại, hoặc skip để bỏ qua.'],
  [/^Messenger didn't start restoring history for this session[\s\S]*$/, () => 'Messenger không bắt đầu khôi phục cho phiên này. Hãy đăng nhập lại bằng cookie mới để khôi phục tin nhắn mã hóa.'],
  [/^Encrypted chat history is already being restored[\s\S]*$/, () => 'Đang khôi phục, chờ một chút rồi thử lại.'],
  [/^Couldn't (?:save history setup|queue your saved history)[\s\S]*$/, () => 'Chưa lưu được thiết lập khôi phục. Gõ skip để thử lưu lại.'],
  [/^Invalid value: ([\s\S]*)$/, () => 'Giá trị vừa nhập không hợp lệ. Hãy nhập lại.'],
  [/^(?:\u26a0\ufe0f? ?)?Your message (?:was not|may not have been) bridged:? ?([\s\S]*)$/, (m) => '⚠ Tin nhắn chưa gửi được sang Messenger' + (m[1] ? ': ' + m[1] : '.')],
];
function viBot(text) {
  const t = String(text || '').trim();
  for (const [re, fn] of BOT_RULES) { const m = re.exec(t); if (m) return fn(m); }
  // danh sách phiên đăng nhập:  * `id` (tên) - `TRẠNG_THÁI`
  const lines = t.split('\n');
  if (lines.some((l) => /^\* `.+?` \(.*\) - `\w*`$/.test(l))) {
    return lines.map((l) => { const m = /^\* `(.+?)` \((.*)\) - `(\w*)`$/.exec(l); return m ? `• ${m[2] || 'Tài khoản'} (ID ${m[1]}) — ${BOT_STATES[m[3]] || m[3] || 'chưa rõ trạng thái'}` : l; }).filter((l) => l.trim()).join('\n');
  }
  return String(text || '');
}
function shownBody(r, ev, c) {
  if ((r.mgmt && ev.sender !== me) || isSystem(r, ev)) return viBot(c.body);
  const text = String(c.body || '');
  if (r.mgmt && ev.sender === me) { // những thứ bí mật mình vừa gửi cho bot: che đi trong lúc chờ cầu nối xóa
    if (/^\s*\d{6}\s*$/.test(text)) return '••••••';
    if (/^!fb\s*\{/.test(text)) return '(cookie — đã che)';
    if (/^\s*(?:[0-9A-Za-z][ \t-]*){40}\s*$/.test(text)) return '(mã khôi phục — đã che)';
  }
  return text;
}

// Tự trả lời câu hỏi khôi phục tin nhắn mã hóa bằng mã PIN đã nhập ở mục Tài khoản & cầu nối. Mã PIN chỉ nằm trong bộ nhớ
// của trang cho tới lúc gửi (tối đa vài phút) và chỉ được gửi một lần: nếu sai, người dùng tự nhập lại trong phòng điều khiển.
const historyAuto = new Map(); // số tài khoản -> { pin, choice, until }
function autoHistory(r, ev) {
  if (!r.mgmt || !isBot(ev.sender)) return;
  const st = historyAuto.get(r.acc);
  if (!st) return;
  if (Date.now() > st.until) { historyAuto.delete(r.acc); return; }
  const text = String((ev.content || {}).body || '');
  if (!st.choice && /Options:[^\n]*`restore`/.test(text)) {
    st.choice = true;
    if (!st.pin) historyAuto.delete(r.acc);
    sendText(r.id, st.pin ? 'restore' : 'skip').catch(() => {});
  } else if (st.choice && st.pin && /^Please enter your Secure storage PIN\b/m.test(text)) {
    const pin = st.pin;
    historyAuto.delete(r.acc);
    sendText(r.id, pin).catch(() => {});
  } else if (/^(?:Login failed|Logged in as|Messenger has no encrypted chat history backup|Your encrypted chat history is protected with a recovery code)/m.test(text)) historyAuto.delete(r.acc);
}
// Bot đang chờ mã PIN: che chữ trong ô nhập.
function updateSecretInput() {
  const r = rooms.get(current);
  const last = r && r.mgmt ? r.events[r.events.length - 1] : null;
  const on = !!last && isBot(last.sender) && /^Please enter your (?:Secure storage PIN|Recovery code)\b/m.test(String((last.content || {}).body || ''));
  const input = $('input');
  input.classList.toggle('secret', on);
  input.placeholder = on ? 'Nhập mã ở đây (chữ được che) rồi bấm Enter' : 'Aa';
}

function plainPreview(r, ev) {
  const c = contentOf(r, ev);
  const kind = kindOf(ev, c);
  if (isGone(ev, c)) return 'Tin nhắn đã bị thu hồi';
  if (kind === 'm.sticker') return 'Nhãn dán';
  if (kind === 'm.image') return '📷 Ảnh';
  if (kind === 'm.video') return '🎬 Video';
  if (kind === 'm.audio') return '🎤 Tin nhắn thoại';
  if (kind === 'm.file') return '📎 ' + (c.filename || c.body || 'Tệp');
  return shownBody(r, ev, c).replace(/\s+/g, ' ');
}

function preview(r, ev) {
  if (!ev) return '';
  const by = ev.sender === me ? byOf(ev) : null;
  const who = ev.sender === me ? (by && by.id !== user.id ? by.name : 'Bạn') + ': '
    : isGroup(r) && !isSystem(r, ev) ? firstName(memberName(r, ev.sender)) + ': ' : '';
  return who + plainPreview(r, ev).slice(0, 120);
}

// "1 phút", "3 giờ", "2 ngày" như danh sách của Messenger.
function ago(ts) {
  if (!ts) return '';
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return 'vừa xong';
  if (s < 3600) return Math.floor(s / 60) + ' phút';
  if (s < 86400) return Math.floor(s / 3600) + ' giờ';
  if (s < 7 * 86400) return Math.floor(s / 86400) + ' ngày';
  if (s < 35 * 86400) return Math.floor(s / (7 * 86400)) + ' tuần';
  return new Date(ts).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function stamp(ts) {
  const d = new Date(ts), now = new Date();
  const time = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return time;
  if (now - d < 6 * 864e5) return d.toLocaleDateString('vi-VN', { weekday: 'long' }) + ' ' + time;
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + time;
}

// ------------------------------------------------ đồng bộ

function setConn(ok, text) {
  const c = $('conn');
  c.classList.toggle('bad', !ok);
  c.textContent = ok ? 'Đã kết nối' : 'Mất kết nối máy chủ' + (text ? ' — ' + text : '') + '. Đang thử lại…';
}

function handleSync(data) {
  const rs = data.rooms || {};
  // Lời mời vào cuộc trò chuyện mới do cổng tự nhận ở phía máy chủ, không cần trình duyệt nào đang mở.
  for (const id of Object.keys(rs.leave || {})) { rooms.delete(id); if (current === id) closeChat(); }
  const fresh = [];
  let touchedCurrent = false, typingCurrent = false, reloadCurrent = false;
  for (const [id, j] of Object.entries(rs.join || {})) {
    const r = room(id);
    const sum = j.summary || {};
    if (sum['m.heroes']) r.heroes = sum['m.heroes'];
    if (sum['m.joined_member_count'] != null) r.joined = sum['m.joined_member_count'];
    for (const ev of (j.state && j.state.events) || []) applyState(r, ev);
    const tl = j.timeline || {};
    // Giữa hai lần đồng bộ có quá nhiều sự kiện: phần đang giữ có thể thiếu, lần mở tới sẽ lấy lại từ cổng.
    if (tl.limited && synced) { r.hist = null; if (id === current) reloadCurrent = true; }
    const before = r.ids.size;
    for (const ev of tl.events || []) {
      const ts = ev.origin_server_ts || 0;
      // Cuộc trò chuyện đang mở chỉ giữ một "cửa sổ" tin gần nhất. Tin cũ hơn cửa sổ (đang được sao lưu nền đưa về)
      // thì bỏ qua ở đây; cuộn lên sẽ lấy từ cổng theo đúng thứ tự thời gian.
      if (r.hist && r.hist.ready && r.hist.more && isMessage(ev) && ev.state_key == null && r.events.length && ts < (r.events[0].origin_server_ts || 0)
        && !(((ev.content || {})['m.relates_to'] || {}).rel_type === 'm.replace')) continue;
      if (addEvent(r, ev, false)) {
        if (ev.sender !== me && !isSystem(r, ev) && ts > (r.lastIn || 0)) r.lastIn = ts;
        if (ev.sender !== me) r.typing = r.typing.filter((u) => u !== ev.sender);
        if ((ev.content || {}).url) r.att = null; // có ảnh / tệp mới: bảng thông tin sẽ tải lại danh sách
        // chỉ báo tin thật sự mới; tin cũ đang được tải bù thì không bật thông báo
        if (synced && ev.sender !== me && Date.now() - (ev.origin_server_ts || 0) < 2 * 60e3) fresh.push([r, ev]);
      }
    }
    for (const ev of (j.ephemeral && j.ephemeral.events) || []) { applyEphemeral(r, ev); if (id === current) typingCurrent = true; }
    classify(r);
    if (id === current && (r.ids.size !== before || typingCurrent)) touchedCurrent = true;
  }
  synced = true;
  if (reloadCurrent && rooms.has(current)) loadLatest(rooms.get(current)).then(() => { nodeCache = new Map(); renderMessages(); markRead(); });
  if (touchedCurrent) { renderMessages(); renderTyping(); markRead(); updateSecretInput(); }
  renderSidebar();
  if (panelKind === 'accounts') renderAccountsStatus();
  fresh.forEach(([r, ev]) => { autoHistory(r, ev); notify(r, ev); });
}

async function syncLoop() {
  const filter = enc(JSON.stringify({ room: { timeline: { limit: 40 }, state: { lazy_load_members: true, include_redundant_members: true } }, presence: { types: [] } }));
  let backoff = 1000;
  for (;;) {
    try {
      const data = await api('GET', `${C}/sync?timeout=30000&filter=${filter}` + (since ? '&since=' + enc(since) : ''));
      since = data.next_batch;
      handleSync(data);
      setConn(true);
      backoff = 1000;
    } catch (err) {
      setConn(false, err.message);
      await sleep(backoff);
      backoff = Math.min(backoff * 2, 15000);
    }
  }
}

function notify(r, ev) {
  if (!settings.notify || r.mgmt || r.isSpace || muted.has(r.id) || isSystem(r, ev) || !('Notification' in window) || Notification.permission !== 'granted') return;
  if (r.id === current && document.hasFocus()) return;
  const a = accOf(r.acc);
  const n = new Notification(roomName(r) + (a ? ' · ' + a.name : ''), { body: preview(r, ev), tag: r.id });
  n.onclick = () => { window.focus(); openChat(r.id); };
}

// ---- tin mới nhất / chưa đọc: tính theo GIỜ của tin, lấy cái mới hơn giữa những gì trang đang giữ và tóm tắt của cổng
let summary = new Map(); // mã phòng -> { n: số tin đã lưu, o: giờ tin cũ nhất, i: giờ tin đến mới nhất, l: tin mới nhất, done }
let summaryV = 0;
let indexing = { indexed: 0, total: 0 };
const sumOf = (r) => summary.get(r.id) || {};
function latestEvent(r) {
  const local = r.events[r.events.length - 1] || null, remote = sumOf(r).l || null;
  if (!local) return remote;
  if (!remote) return local;
  return (remote.origin_server_ts || 0) > (local.origin_server_ts || 0) ? remote : local;
}
const roomTs = (r) => (latestEvent(r) || {}).origin_server_ts || 0;
const lastInTs = (r) => Math.max(r.lastIn || 0, sumOf(r).i || 0);
const readTs = (r) => Math.max(r.readTs || 0, (flags[r.id] || {}).read || 0);

// Báo đã đọc:
//  - với cổng: "đã đọc hết tới lúc này" (mọi thiết bị và nhân viên thấy giống nhau);
//  - với máy chủ Matrix: biên nhận vào tin MỚI NHẤT THEO GIỜ, để cầu nối báo "đã xem" sang Messenger (m.read.private nếu đã tắt Thông báo đã đọc).
// Trả về false nếu không có gì mới để báo.
function sendReadReceipts(r) {
  const newest = (latestEvent(r) || {}).event_id;
  if (!isUnread(r) && r.lastRead === newest) return false;
  r.lastRead = newest;
  r.readTs = Math.max(Date.now(), lastInTs(r));
  if (flags[r.id]) delete flags[r.id].unread;
  api('POST', '/hub/rooms/flags', { rooms: [r.id], read: true }).catch(() => {});
  if (newest) api('POST', `${C}/rooms/${enc(r.id)}/receipt/${settings.sendRead && !r.mgmt ? 'm.read' : 'm.read.private'}/${enc(newest)}`, {}).catch(() => {});
  return true;
}

async function markRead() {
  const r = rooms.get(current);
  if (!r || document.hidden || !document.hasFocus()) return;
  if (!sendReadReceipts(r)) return;
  renderSidebar();
}

// ------------------------------------------------ khung trái

function visibleRooms() {
  return [...rooms.values()].filter((r) => !r.isSpace && !r.mgmt && r.acc != null);
}

const rowCache = new Map(); // mã phòng -> { sig, node }
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

// Cờ dùng chung do cổng lưu: { mã phòng: { unread: true, archived: true } }
let flags = {};
const flagOf = (r, key) => !!(flags[r.id] && flags[r.id][key]);
const isUnread = (r) => lastInTs(r) > readTs(r) || flagOf(r, 'unread');
const isArchived = (r) => flagOf(r, 'archived');
let selecting = false;          // đang chọn nhiều đoạn chat
const selected = new Set();

async function setFlags(ids, change) {
  for (const id of ids) { // đổi ngay trên màn hình, rồi mới báo cổng
    const f = Object.assign({}, flags[id]);
    for (const [k, v] of Object.entries(change)) { if (v) f[k] = true; else delete f[k]; }
    if (Object.keys(f).length) flags[id] = f; else delete flags[id];
  }
  renderSidebar();
  try { flags = (await api('POST', '/hub/rooms/flags', Object.assign({ rooms: ids }, change))).flags || {}; } catch (err) { alert(err.message); await pollHistory(); }
  renderSidebar();
}

// Đánh dấu đã đọc mà không cần mở: xóa số tin chưa đọc ở máy chủ và bỏ cờ "chưa đọc".
function markRoomsRead(ids) {
  for (const id of ids) {
    const r = rooms.get(id);
    if (r) sendReadReceipts(r);
  }
  renderSidebar();
}

function toggleMuteIds(ids, on) {
  for (const id of ids) { if (on) muted.add(id); else muted.delete(id); }
  LS.set('muted', [...muted]);
  renderSidebar(); renderInfo();
}

function setSelecting(on, firstId) {
  selecting = on;
  selected.clear();
  if (on && firstId) selected.add(firstId);
  rowCache.clear();
  renderSidebar();
}

function rowMenu(r, anchor) {
  const menu = el('div', 'menu');
  const item = (ic, label, fn, cls) => { const b = el('button', 'menu-item' + (cls ? ' ' + cls : '')); b.type = 'button'; b.append(icon(ic, 16), el('span', null, label)); b.onclick = (e) => { e.stopPropagation(); closeFloat(); fn(); }; menu.append(b); };
  if (isUnread(r)) item('eye', 'Đánh dấu là đã đọc', () => markRoomsRead([r.id]));
  else item('eye', 'Đánh dấu là chưa đọc', () => setFlags([r.id], { unread: true }));
  item(muted.has(r.id) ? 'bell' : 'belloff', muted.has(r.id) ? 'Bật thông báo' : 'Tắt thông báo', () => toggleMuteIds([r.id], !muted.has(r.id)));
  if (profileUrl(r)) item('user', 'Xem trang cá nhân', () => window.open(profileUrl(r), '_blank', 'noopener'));
  if (threadUrl(r)) item('external', 'Mở trên Messenger (gọi, chặn, báo cáo…)', () => window.open(threadUrl(r), '_blank', 'noopener'));
  item('check', 'Chọn đoạn chat', () => setSelecting(true, r.id));
  item('archive', isArchived(r) ? 'Bỏ lưu trữ' : 'Lưu trữ đoạn chat', () => setFlags([r.id], { archived: !isArchived(r) }));
  openFloat(anchor, menu);
}

function renderSelectBar(count) {
  const bar = $('select-bar');
  bar.hidden = !selecting;
  if (!selecting) return;
  const ids = () => [...selected];
  const btn = (label, fn) => { const b = el('button', 'ghost-btn small', label); b.type = 'button'; b.disabled = !selected.size; b.onclick = () => { fn(ids()); setSelecting(false); }; return b; };
  const cancel = el('button', 'ghost-btn small', 'Xong'); cancel.type = 'button'; cancel.onclick = () => setSelecting(false);
  const allBtn = el('button', 'ghost-btn small', 'Chọn tất cả'); allBtn.type = 'button';
  allBtn.onclick = () => { for (const n of document.querySelectorAll('#list .row')) selected.add(n.dataset.id); rowCache.clear(); renderSidebar(); };
  const title = el('b', 'select-count', `Đã chọn ${selected.size}` + (count ? ` / ${count}` : ''));
  const acts = el('div', 'select-actions');
  acts.append(btn('Đã đọc', markRoomsRead), btn('Chưa đọc', (x) => setFlags(x, { unread: true })), btn('Tắt thông báo', (x) => toggleMuteIds(x, true)),
    tab === 'archived' ? btn('Bỏ lưu trữ', (x) => setFlags(x, { archived: false })) : btn('Lưu trữ', (x) => setFlags(x, { archived: true })));
  const head = el('div', 'select-head'); head.append(title, allBtn, cancel);
  bar.replaceChildren(head, acts);
}

function renderSidebar() {
  const all = visibleRooms();
  const live = all.filter((r) => !isArchived(r));
  const total = live.reduce((n, r) => n + (isUnread(r) ? 1 : 0), 0);
  $('total-unread').hidden = !total;
  $('total-unread').textContent = String(total);
  document.title = total ? `(${total}) Hộp Thư Gộp` : 'Hộp Thư Gộp';

  const chips = $('chips');
  chips.replaceChildren();
  chips.hidden = cfg.accounts.length < 2;
  const allChip = el('button', 'chip' + (filterAcc === null ? ' active' : ''), 'Tất cả');
  allChip.onclick = () => { filterAcc = null; renderSidebar(); };
  chips.append(allChip);
  for (const a of cfg.accounts) {
    const chip = el('button', 'chip' + (filterAcc === a.n ? ' active' : ''));
    const dot = el('span', 'dot'); dot.style.background = a.color;
    chip.append(dot, el('span', null, a.name));
    const unread = live.filter((r) => r.acc === a.n && isUnread(r)).length;
    if (unread) chip.append(el('span', 'count', String(unread)));
    chip.onclick = () => { filterAcc = a.n; renderSidebar(); };
    chips.append(chip);
  }
  for (const t of document.querySelectorAll('#tabs .tab')) t.classList.toggle('active', t.dataset.tab === tab);

  const q = fold(query.trim());
  const rows = all
    .filter((r) => (tab === 'archived') === isArchived(r))
    .filter((r) => (filterAcc === null || r.acc === filterAcc) && (tab !== 'unread' || isUnread(r) || r.id === current) && (tab !== 'group' || isGroup(r)))
    .map((r) => ({ r, name: roomName(r), snip: preview(r, latestEvent(r)), ts: roomTs(r) }))
    .filter((x) => !q || fold(x.name).includes(q) || fold(x.snip).includes(q))
    .sort((x, y) => y.ts - x.ts);
  renderSelectBar(rows.length);

  const list = $('list');
  if (!rows.length) {
    list.replaceChildren(el('div', 'list-empty', !synced ? 'Đang tải…' : tab === 'archived' && !q ? 'Chưa lưu trữ cuộc trò chuyện nào.'
      : q || tab !== 'all' ? 'Không có cuộc trò chuyện phù hợp.'
        : all.length ? 'Không có cuộc trò chuyện nào.'
          : isOwner() ? 'Chưa có cuộc trò chuyện. Hãy đăng nhập tài khoản Facebook ở mục “Tài khoản & cầu nối”.'
            : cfg.accounts.length ? 'Chưa có cuộc trò chuyện nào.' : 'Bạn chưa được cấp tài khoản Facebook nào. Hãy hỏi chủ.'));
    return;
  }
  // Dòng nào không đổi thì giữ nguyên (ảnh đại diện không bị nháy mỗi lần có tin mới).
  const nodes = [];
  for (const { r, name, snip, ts } of rows) {
    const a = accOf(r.acc);
    const shown = r.typing.length ? 'Đang nhập…' : snip;
    const when = ts ? '· ' + ago(ts) : '';
    const unread = isUnread(r);
    const sig = [name, shown, when, unread ? 1 : 0, r.id === current ? 1 : 0, muted.has(r.id) ? 1 : 0, a.n, a.name, roomAvatar(r), selecting ? (selected.has(r.id) ? 2 : 1) : 0].join('\u0001');
    const cached = rowCache.get(r.id);
    if (cached && cached.sig === sig) { nodes.push(cached.node); continue; }
    const row = el('div', 'row' + (unread ? ' unread' : '') + (r.id === current ? ' active' : '') + (muted.has(r.id) ? ' muted' : '') + (selecting && selected.has(r.id) ? ' picked' : ''));
    row.dataset.id = r.id;
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.style.setProperty('--acc', a.color);
    const av = el('div', 'row-avatar');
    av.append(avatarEl(roomAvatar(r), name, a.color), el('span', 'acc-dot'));
    const body = el('div', 'row-body');
    const top = el('div', 'row-top');
    top.append(el('span', 'row-name', name), el('span', 'row-acc', a.name));
    const bottom = el('div', 'row-bottom');
    bottom.append(el('span', 'row-snippet', shown), el('span', 'row-time', when));
    body.append(top, bottom);
    const side = el('div', 'row-side');
    if (selecting) {
      const box = el('span', 'row-check' + (selected.has(r.id) ? ' on' : '')); if (selected.has(r.id)) box.append(icon('check', 14));
      side.append(box);
    } else {
      if (muted.has(r.id)) side.append(icon('belloff', 14));
      const more = iconBtn('more', 'Tùy chọn của đoạn chat', 'small row-more');
      more.onclick = (e) => { e.stopPropagation(); rowMenu(r, more); };
      side.append(more, el('span', 'row-dot'));
    }
    row.append(av, body, side);
    const act = () => {
      if (!selecting) return openChat(r.id);
      if (selected.has(r.id)) selected.delete(r.id); else selected.add(r.id);
      renderSidebar();
    };
    row.onclick = act;
    row.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === row) { e.preventDefault(); act(); } };
    rowCache.set(r.id, { sig, node: row });
    nodes.push(row);
  }
  let cur = list.firstChild;
  for (const node of nodes) { if (node === cur) cur = cur.nextSibling; else list.insertBefore(node, cur); }
  while (cur) { const next = cur.nextSibling; cur.remove(); cur = next; }
}

// ------------------------------------------------ báo việc tải tin nhắn cũ đang chạy hay đã xong

let HISTORY_QUIET = 5 * 60e3; // không có tin cũ nào về trong ngần này thời gian thì coi là đã tải xong
let historyState = [];        // [{ n, old, rooms, more, idleMs }]
const num = (n) => Number(n).toLocaleString('vi-VN');
const historyActive = (n) => historyState.some((h) => h.n === n && h.idleMs < HISTORY_QUIET);
const historyDone = (n) => historyState.some((h) => h.n === n && h.idleMs >= HISTORY_QUIET && (h.old || h.rooms));

function renderHistoryStatus() {
  const box = $('history-status');
  const shown = historyState.filter((h) => h.old || h.rooms);
  const active = shown.filter((h) => h.idleMs < HISTORY_QUIET);
  const sig = JSON.stringify(shown.map((h) => [h.n, h.old, h.rooms]));
  if (!shown.length || (!active.length && LS.get('historyDismissed', '') === sig)) { box.hidden = true; return; }
  box.hidden = false;
  box.className = 'history-status' + (active.length ? ' active' : ' done');
  const lines = (active.length ? active : shown).map((h) => {
    const a = accOf(h.n);
    return `${a ? a.name : 'FB ' + h.n}: ${h.more ? 'hơn ' : ''}${num(h.old)} tin cũ` + (h.rooms ? ` · ${num(h.rooms)} cuộc trò chuyện mới` : '');
  });
  const text = el('div', 'history-text');
  text.append(el('b', null, active.length ? 'Đang tải tin nhắn cũ…' : 'Đã tải xong tin nhắn cũ'));
  for (const l of lines) text.append(el('span', null, l));
  text.append(el('small', null, active.length ? 'Tin vẫn đang về nên danh sách còn nhảy. Cứ để trang mở.' : `Không có thêm tin cũ nào về trong ${Math.round(HISTORY_QUIET / 60e3)} phút qua.`));
  const lead = el('span', active.length ? 'dots' : 'history-check', active.length ? null : '✓');
  box.replaceChildren(lead, text);
  if (!active.length) {
    const close = iconBtn('x', 'Ẩn thông báo này', 'small');
    close.onclick = () => { LS.set('historyDismissed', sig); renderHistoryStatus(); };
    box.append(close);
  }
}

async function pollHistory() {
  let data;
  try { data = await api('GET', '/hub/status?v=' + summaryV); } catch { return; }
  historyState = data.history || [];
  const before = JSON.stringify(flags);
  flags = data.flags || {};
  let changed = JSON.stringify(flags) !== before;
  const sum = data.summary || {};
  for (const x of sum.rooms || []) { summary.set(x.id, x); changed = true; }
  if (sum.v) summaryV = sum.v;
  indexing = { indexed: sum.indexed || 0, total: sum.total || 0 };
  if (changed) renderSidebar();
  renderHistoryStatus();
  if (panelKind === 'accounts') renderAccountsStatus();
  if (panelKind === 'backup') renderBackup();
  if (changed && current && !$('info').hidden) renderInfo();
}

// ------------------------------------------------ ô nổi (chọn cảm xúc, trình đơn của tin nhắn)

let floatEl = null;
function closeFloat() { if (floatEl) { floatEl.remove(); floatEl = null; } }
function openFloat(anchor, content, cls) {
  closeFloat();
  floatEl = el('div', 'float ' + (cls || ''));
  floatEl.append(content);
  document.body.append(floatEl);
  const a = anchor.getBoundingClientRect(), f = floatEl.getBoundingClientRect();
  let top = a.top - f.height - 6;
  if (top < 8) top = a.bottom + 6;
  let left = a.left + a.width / 2 - f.width / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - f.width - 8));
  floatEl.style.top = top + 'px';
  floatEl.style.left = left + 'px';
}

function emojiGrid(onPick) {
  const grid = el('div', 'emoji-grid');
  for (const e of EMOJIS) {
    const b = el('button', 'emoji', e); b.type = 'button';
    b.onclick = (ev) => { ev.stopPropagation(); onPick(e); };
    grid.append(b);
  }
  return grid;
}

// ------------------------------------------------ khung trò chuyện

function show(which) {
  $('empty').hidden = which !== 'empty';
  $('chat').hidden = which !== 'chat';
  $('panel').hidden = which !== 'panel';
  document.body.classList.toggle('in-chat', which !== 'empty');
  if (which !== 'panel') panelKind = null;
  if (which !== 'chat') { $('info').hidden = true; document.body.classList.remove('info-open'); }
}

function closeChat() { stopTyping(); current = null; setReply(null); closeFloat(); show('empty'); renderSidebar(); }

let nodeCache = new Map(); // mã tin nhắn -> { sig, node, bubble, bubbleSig }

function openChat(id) {
  const r = rooms.get(id);
  if (!r) return;
  if (current !== id) { stopTyping(); setReply(null); infoOverlay = false; nodeCache = new Map(); chatQuery = ''; $('chat-search').hidden = true; $('chat-search-input').value = ''; $('messages').replaceChildren(); }
  current = id;
  closeFloat();
  show('chat');
  const a = accOf(r.acc);
  const name = roomName(r);
  $('chat-name').textContent = name;
  $('chat-sub').textContent = r.mgmt ? 'Phòng điều khiển — bot báo kết quả đăng nhập ở đây' : (a ? 'Trả lời bằng tài khoản ' + a.name + (isGroup(r) ? ' · Nhóm' : '') : '');
  $('chat-avatar').replaceWith(Object.assign(avatarEl(r.mgmt ? '' : roomAvatar(r), r.mgmt ? '⚙' : name, a && a.color), { id: 'chat-avatar' }));
  $('btn-info').hidden = r.mgmt;
  renderMessages('bottom');
  renderTyping();
  renderSidebar();
  renderInfo();
  loadMembers(r);
  updateSendButton();
  updateSecretInput();
  $('input').focus();
  const wasReady = !!(r.hist && r.hist.ready);
  const ready = wasReady ? Promise.resolve() : loadLatest(r);
  ready.then(() => {
    if (current !== id) return;
    if (!wasReady) nodeCache = new Map(); // danh sách tin vừa được thay bằng bản lấy từ cổng: dựng lại các dòng
    renderMessages('bottom');
    renderInfo();
    markRead();
    renderSidebar();
    fillViewport(r);
  });
}

const hasMore = (r) => !!(r.hist && r.hist.ready && r.hist.more);

// Trang tin mới nhất (theo giờ) của một cuộc trò chuyện, lấy từ chỉ mục của cổng. Thay cho phần đồng bộ đã gom được,
// vì khi sao lưu nền đang chạy thì "những sự kiện tới sau cùng" có thể là tin rất cũ.
async function loadLatest(r) {
  if (r.histLoading) return r.histLoading;
  r.histLoading = (async () => {
    try {
      const d = await api('GET', `/hub/history?room=${enc(r.id)}&limit=60`);
      const keep = r.events;
      r.events = []; r.ids = new Set(); r.reactions = new Map(); r.edits = new Map();
      for (const ev of [...(d.events || []), ...(d.edits || []), ...(d.reactions || [])]) addEvent(r, ev, false);
      const floor = r.events.length ? r.events[0].origin_server_ts || 0 : 0;
      for (const ev of keep) if ((ev.origin_server_ts || 0) >= floor) addEvent(r, ev, false); // tin vừa tới trong lúc chờ
      r.hist = { ready: true, more: !!d.more };
    } catch (err) {
      r.hist = { ready: true, more: false, error: err.message }; // không lấy được: dùng tạm phần đã gom từ đồng bộ
    }
    r.histLoading = null;
  })();
  return r.histLoading;
}

function linkify(node, text) {
  const re = /https?:\/\/[^\s<>"']+/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) node.append(text.slice(last, m.index));
    const a = el('a', null, m[0]);
    a.href = m[0]; a.target = '_blank'; a.rel = 'noopener noreferrer';
    node.append(a);
    last = m.index + m[0].length;
  }
  if (last < text.length) node.append(text.slice(last));
}
const linksIn = (text) => String(text || '').match(/https?:\/\/[^\s<>"']+/g) || [];

async function saveFile(mxc, name) {
  const url = await media(mxc);
  const a = el('a'); a.href = url; a.download = name || 'tep'; a.click();
}

function openLightbox(mxc, name, isVideo) {
  const box = $('lightbox');
  const old = box.querySelector('video'); if (old) old.remove();
  const img = $('lightbox-img');
  img.hidden = !!isVideo; img.removeAttribute('src');
  box.hidden = false;
  media(mxc).then((u) => {
    if (box.hidden) return;
    $('lightbox-save').href = u; $('lightbox-save').download = name || (isVideo ? 'video' : 'anh');
    if (isVideo) { const v = el('video'); v.controls = true; v.autoplay = true; v.src = u; box.append(v); } else img.src = u;
  }, () => closeLightbox());
}
function closeLightbox() { const box = $('lightbox'); const v = box.querySelector('video'); if (v) v.remove(); box.hidden = true; }

// Ảnh tải xong làm khung cao thêm: nếu đang ở cuối thì vẫn giữ ở cuối.
function stickBottom() { const box = $('messages'); if (box.scrollHeight - box.scrollTop - box.clientHeight < 420) box.scrollTop = box.scrollHeight; }

const isBigEmoji = (t) => t.length <= 16 && /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\u200d|\ufe0f|\s)+$/u.test(t) && /\p{Extended_Pictographic}/u.test(t);

function bubbleFor(r, ev) {
  const c = contentOf(r, ev);
  const b = el('div', 'bubble');
  if (isGone(ev, c)) { b.classList.add('gone'); b.textContent = 'Tin nhắn đã bị thu hồi'; return b; }
  const kind = kindOf(ev, c);
  const info = c.info || {};
  const name = c.filename || c.body || '';
  if ((kind === 'm.image' || kind === 'm.sticker') && c.url) {
    b.classList.add(kind === 'm.sticker' ? 'sticker' : 'media');
    const img = el('img'); img.alt = name || 'Ảnh'; img.draggable = false;
    if (info.w && info.h && kind !== 'm.sticker') { const k = Math.min(1, 320 / info.w, 360 / info.h); img.width = Math.max(40, Math.round(info.w * k)); img.height = Math.max(40, Math.round(info.h * k)); }
    media(c.url, 640).then((u) => { img.src = u; }, () => { b.classList.remove('media'); b.textContent = '(Không tải được ảnh)'; });
    img.onload = stickBottom;
    img.onclick = () => openLightbox(c.url, name, false);
    b.append(img);
  } else if (kind === 'm.video' && c.url) {
    b.classList.add('media');
    const tile = el('button', 'video-tile'); tile.type = 'button'; tile.title = 'Phát video';
    if (info.w && info.h) { const k = Math.min(1, 280 / info.w, 340 / info.h); tile.style.width = Math.round(info.w * k) + 'px'; tile.style.height = Math.round(info.h * k) + 'px'; }
    if (info.thumbnail_url) { const img = el('img'); img.alt = ''; img.draggable = false; media(info.thumbnail_url, 640).then((u) => { img.src = u; }, () => {}); tile.append(img); }
    const play = el('span', 'play'); play.append(icon('play', 26)); tile.append(play);
    tile.onclick = async () => {
      tile.disabled = true; tile.classList.add('loading');
      try { const v = el('video'); v.controls = true; v.autoplay = true; v.src = await media(c.url); tile.replaceWith(v); } catch { tile.classList.remove('loading'); tile.disabled = false; }
    };
    b.append(tile);
  } else if (kind === 'm.audio' && c.url) {
    const btn = el('button', 'file'); btn.type = 'button'; btn.append(icon('play', 16), el('span', null, 'Tin nhắn thoại' + (info.duration ? ' · ' + Math.round(info.duration / 1000) + ' giây' : '')));
    btn.onclick = async () => {
      btn.disabled = true;
      try { const p = el('audio'); p.controls = true; p.autoplay = true; p.src = await media(c.url); btn.replaceWith(p); } catch { btn.disabled = false; }
    };
    b.append(btn);
  } else if (kind === 'm.file' && c.url) {
    const btn = el('button', 'file'); btn.type = 'button';
    const text = el('span', 'file-text'); text.append(el('b', null, name || 'Tệp đính kèm'), el('small', null, fileSize(info.size)));
    btn.append(icon('file', 22), text);
    btn.onclick = () => saveFile(c.url, name);
    b.append(btn);
  } else {
    const text = shownBody(r, ev, c);
    if (kind === 'm.notice') b.classList.add('notice');
    if (isBigEmoji(text.trim())) { b.classList.add('big-emoji'); b.textContent = text.trim(); } else linkify(b, text);
  }
  // chú thích đi kèm ảnh / video / tệp
  if (c.url && c.filename && c.body && c.body !== c.filename && kind !== 'm.sticker') { const cap = el('div', 'caption'); linkify(cap, c.body); b.append(cap); }
  return b;
}

function quotedEvent(r, id) {
  const ev = r.events.find((e) => e.event_id === id) || r.extra.get(id);
  if (ev || r.extra.has(id)) return ev || null;
  r.extra.set(id, null); // đang lấy
  api('GET', `${C}/rooms/${enc(r.id)}/event/${enc(id)}`).then((e) => { if (isMessage(e)) { r.extra.set(id, e); if (r.id === current) renderMessages(); } }, () => {});
  return null;
}

function reactionSummary(r, ev) {
  const reacts = r.reactions.get(ev.event_id);
  const counts = new Map();
  if (reacts) for (const x of reacts.values()) { const o = counts.get(x.key) || { n: 0, mine: false }; o.n++; if (x.sender === me) o.mine = true; counts.set(x.key, o); }
  return counts;
}

async function toggleReaction(r, ev, key) {
  closeFloat();
  const reacts = r.reactions.get(ev.event_id) || new Map();
  const mine = [...reacts.entries()].filter(([, x]) => x.sender === me);
  try {
    // Messenger chỉ cho mỗi người một cảm xúc trên một tin: bỏ cái cũ trước khi thả cái mới.
    for (const [id] of mine) await api('PUT', `${C}/rooms/${enc(r.id)}/redact/${enc(id)}/${txn()}`, {});
    if (!mine.some(([, x]) => x.key === key)) {
      await api('PUT', `${C}/rooms/${enc(r.id)}/send/m.reaction/${txn()}`, { 'm.relates_to': { rel_type: 'm.annotation', event_id: ev.event_id, key } });
    }
  } catch (err) { alert('Không thả được cảm xúc: ' + err.message); }
}

async function unsend(r, ev) {
  closeFloat();
  if (!confirm('Thu hồi tin nhắn này với mọi người?')) return;
  try { await api('PUT', `${C}/rooms/${enc(r.id)}/redact/${enc(ev.event_id)}/${txn()}`, {}); } catch (err) { alert('Không thu hồi được: ' + err.message); }
}

function setReply(ev) {
  replyTo = ev || null;
  const r = rooms.get(current);
  $('reply-bar').hidden = !replyTo || !r;
  if (!replyTo || !r) return;
  $('reply-bar-title').textContent = 'Đang trả lời ' + (replyTo.sender === me ? 'chính mình' : memberName(r, replyTo.sender));
  $('reply-bar-body').textContent = plainPreview(r, replyTo).slice(0, 140);
  $('input').focus();
}

function actionsFor(r, ev, out) {
  const acts = el('div', 'msg-actions');
  const react = iconBtn('smile', 'Bày tỏ cảm xúc', 'small');
  react.onclick = (e) => {
    e.stopPropagation();
    const bar = el('div', 'react-bar');
    const mineKeys = new Set([...(r.reactions.get(ev.event_id) || new Map()).values()].filter((x) => x.sender === me).map((x) => x.key));
    for (const k of QUICK_REACTIONS) {
      const b = el('button', 'emoji' + (mineKeys.has(k) ? ' on' : ''), k); b.type = 'button';
      b.onclick = (e2) => { e2.stopPropagation(); toggleReaction(r, ev, k); };
      bar.append(b);
    }
    const more = el('button', 'emoji plus'); more.type = 'button'; more.title = 'Cảm xúc khác'; more.append(icon('plus', 18));
    more.onclick = (e2) => { e2.stopPropagation(); openFloat(react, emojiGrid((k) => toggleReaction(r, ev, k)), 'emoji-float'); };
    bar.append(more);
    openFloat(react, bar);
  };
  const reply = iconBtn('reply', 'Trả lời', 'small');
  reply.onclick = (e) => { e.stopPropagation(); setReply(ev); };
  const more = iconBtn('more', 'Xem thêm', 'small');
  more.onclick = (e) => {
    e.stopPropagation();
    const menu = el('div', 'menu');
    const c = contentOf(r, ev);
    const item = (ic, label, fn, cls) => { const b = el('button', 'menu-item' + (cls ? ' ' + cls : '')); b.type = 'button'; b.append(icon(ic, 16), el('span', null, label)); b.onclick = (e2) => { e2.stopPropagation(); fn(); }; menu.append(b); };
    if (c.body && !c.url) item('copy', 'Sao chép', () => { closeFloat(); navigator.clipboard.writeText(String(c.body)).catch(() => {}); });
    if (c.url) item('download', 'Tải về', () => { closeFloat(); saveFile(c.url, c.filename || c.body); });
    if (isGroup(r)) item('eye', 'Ai đã xem?', () => whoRead(r, ev, more));
    if (out) item('trash', 'Thu hồi', () => unsend(r, ev), 'danger');
    openFloat(more, menu);
  };
  acts.append(react, reply, more);
  return acts;
}

function buildMsg(r, ev, o) {
  const wrap = el('div', 'msg ' + (o.out ? 'out' : 'in') + (o.first ? ' first' : '') + (o.last ? ' last' : '') + (o.hit ? ' hit' : '') + (o.hitNow ? ' hit-now' : ''));
  wrap.dataset.id = ev.event_id;
  const by = o.out ? byOf(ev) : null;
  if (o.out) wrap.dataset.by = by ? by.id : '';
  wrap.title = new Date(ev.origin_server_ts).toLocaleString('vi-VN') + (o.out && !r.mgmt ? ' · ' + (by ? (by.id === user.id ? 'Bạn gửi' : by.name + ' gửi') : 'Gửi từ ứng dụng Facebook') : '');
  if (!o.out) {
    const av = el('div', 'msg-avatar');
    if (o.last) { const m = r.members.get(ev.sender) || {}; av.append(avatarEl(m.avatar || '', memberName(r, ev.sender))); }
    wrap.append(av);
  }
  const col = el('div', 'msg-col');
  if (o.label) col.append(el('div', 'msg-sender', o.label));
  const c = contentOf(r, ev);
  const gone = isGone(ev, c);
  if (o.replyId && !gone) {
    const q = quotedEvent(r, o.replyId);
    const ref = el('div', 'reply-ref');
    const who = el('div', 'reply-who');
    const from = o.out ? 'Bạn' : memberName(r, ev.sender);
    const to = q ? (q.sender === ev.sender ? 'chính mình' : q.sender === me ? 'bạn' : memberName(r, q.sender)) : 'một tin nhắn';
    who.append(icon('reply', 12), el('span', null, `${from} đã trả lời ${to}`));
    const quote = el('button', 'quote', q ? plainPreview(r, q).slice(0, 160) : 'Tin nhắn gốc chưa tải về'); quote.type = 'button';
    quote.onclick = () => jumpTo(o.replyId);
    ref.append(who, quote);
    col.append(ref);
  }
  let cached = nodeCache.get(ev.event_id);
  const bubbleSig = (r.edits.has(ev.event_id) ? r.edits.get(ev.event_id).ts : 0) + '|' + (gone ? 1 : 0);
  const bubble = cached && cached.bubbleSig === bubbleSig ? cached.bubble : bubbleFor(r, ev);
  const line = el('div', 'bubble-line');
  line.append(bubble);
  if (!gone && !r.mgmt) line.append(actionsFor(r, ev, o.out));
  col.append(line);
  const counts = reactionSummary(r, ev);
  if (counts.size) {
    const rl = el('div', 'reactions');
    for (const [key, x] of counts) {
      const chip = el('button', x.mine ? 'mine' : '', x.n > 1 ? `${key} ${x.n}` : key); chip.type = 'button';
      chip.title = x.mine ? 'Bấm để bỏ cảm xúc của bạn' : 'Bấm để thả cảm xúc này';
      chip.onclick = () => toggleReaction(r, ev, key);
      rl.append(chip);
    }
    col.append(rl);
  }
  if (o.edited || o.seen) col.append(el('div', 'msg-meta', [o.edited ? 'đã sửa' : '', o.seen ? 'Đã xem' : ''].filter(Boolean).join(' · ')));
  if (o.readers.length) {
    const row = el('button', 'readers'); row.type = 'button';
    row.title = 'Đã xem tới đây: ' + o.readers.map((u) => memberName(r, u)).join(', ');
    for (const u of o.readers.slice(0, 7)) { const m = r.members.get(u) || {}; row.append(avatarEl(m.avatar || '', memberName(r, u))); }
    if (o.readers.length > 7) row.append(el('span', 'readers-more', '+' + (o.readers.length - 7)));
    row.onclick = (e) => { e.stopPropagation(); whoRead(r, ev, row); };
    col.append(row);
  }
  wrap.append(col);
  return { node: wrap, bubble, bubbleSig };
}

function note(key, cls, text) {
  const sig = cls + '|' + text;
  let c = nodeCache.get(key);
  if (!c || c.sig !== sig) { c = { sig, node: el('div', cls, text) }; nodeCache.set(key, c); }
  return c.node;
}

// Mỗi người (trừ mình và bot) đã xem tới tin thứ mấy trong các tin đang hiển thị. Trả về Map(người -> vị trí).
function readPositions(r) {
  const out = new Map();
  const evs = r.events;
  for (const [who, s] of r.seen) {
    let at = evs.findIndex((e) => e.event_id === s.id);
    if (at < 0 && s.ts) { for (let i = evs.length - 1; i >= 0; i--) if ((evs[i].origin_server_ts || 0) <= s.ts) { at = i; break; } }
    // người đó tự nhắn thì coi như đã xem tới tin của chính họ
    for (let i = evs.length - 1; i > at; i--) if (evs[i].sender === who) { at = i; break; }
    if (at >= 0) out.set(who, at);
  }
  for (let i = evs.length - 1; i >= 0; i--) { const w = evs[i].sender; if (w !== me && !isBot(w) && !out.has(w)) out.set(w, i); }
  return out;
}

function whoRead(r, ev, anchor) {
  const index = r.events.findIndex((e) => e.event_id === ev.event_id); // tìm theo mã: danh sách tin có thể vừa được tải lại
  const pos = readPositions(r);
  const people = [...r.members.entries()].filter(([u, m]) => u !== me && !isBot(u) && u !== ev.sender && m.membership === 'join').map(([u]) => u);
  for (const u of pos.keys()) if (!people.includes(u) && u !== ev.sender) people.push(u);
  const read = people.filter((u) => pos.has(u) && pos.get(u) >= index), unread = people.filter((u) => !read.includes(u));
  const box = el('div', 'who-read');
  const part = (title, list) => {
    box.append(el('div', 'who-title', `${title} (${list.length})`));
    if (!list.length) box.append(el('div', 'who-none', '—'));
    for (const u of list) { const m = r.members.get(u) || {}; const row = el('div', 'who-row'); row.append(avatarEl(m.avatar || '', memberName(r, u)), el('span', null, memberName(r, u))); box.append(row); }
  };
  part('Đã xem', read);
  part('Chưa xem', unread);
  if (!r.membersLoaded) box.append(el('div', 'who-none', 'Đang tải danh sách thành viên…'));
  openFloat(anchor, box, 'who-float');
}

const byKey = (ev) => { const b = byOf(ev); return b ? b.id : ''; };
const GAP = 20 * 60e3, RUN = 5 * 60e3;
let autoScrollAt = 0;

function renderMessages(mode) {
  const r = rooms.get(current);
  if (!r) return;
  const box = $('messages');
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 140;
  const fromBottom = box.scrollHeight - box.scrollTop;
  const evs = r.events;
  const group = isGroup(r);
  const nodes = [];
  if (r.loadingOlder) nodes.push(note('top', 'top-note', 'Đang tải tin nhắn cũ…'));
  else if (r.hist && r.hist.ready && !r.hist.more && evs.length) nodes.push(note('top', 'top-note', 'Đầu cuộc trò chuyện'));

  // "Đã xem": tin gửi đi mới nhất mà người kia đã đọc tới.
  let seenIdx = -1, seenTs = 0;
  for (const s of r.seen.values()) { seenTs = Math.max(seenTs, s.ts); const i = evs.findIndex((e) => e.event_id === s.id); if (i > seenIdx) seenIdx = i; }
  let lastOut = -1;
  for (let i = evs.length - 1; i >= 0; i--) { if (isGone(evs[i], contentOf(r, evs[i])) || isSystem(r, evs[i])) continue; if (evs[i].sender === me) lastOut = i; break; }
  const seenAt = lastOut >= 0 && !r.mgmt && !group && (seenIdx >= lastOut || (seenTs && seenTs >= evs[lastOut].origin_server_ts)) ? lastOut : -1;
  // Nhóm: ảnh nhỏ của từng người nằm dưới tin cuối cùng mà người đó đã xem.
  const readersAt = new Map();
  if (group) for (const [who, at] of readPositions(r)) {
    if (evs[at].sender === who) continue; // không đặt ảnh của một người dưới chính tin họ gửi
    if (!readersAt.has(at)) readersAt.set(at, []);
    readersAt.get(at).push(who);
  }

  const q = fold(chatQuery.trim());
  chatHits = [];
  const sep = (a, b) => !a || b.origin_server_ts - a.origin_server_ts > GAP || new Date(a.origin_server_ts).toDateString() !== new Date(b.origin_server_ts).toDateString();
  const sameRun = (a, b) => a && b && a.sender === b.sender && byKey(a) === byKey(b) && !isSystem(r, a) && !isSystem(r, b) && Math.abs(b.origin_server_ts - a.origin_server_ts) < RUN && !sep(a, b);
  for (let i = 0; i < evs.length; i++) {
    const ev = evs[i], prev = evs[i - 1], next = evs[i + 1];
    if (sep(prev, ev)) nodes.push(note('sep:' + ev.event_id, 'day', stamp(ev.origin_server_ts)));
    if (isSystem(r, ev)) { nodes.push(note('sys:' + ev.event_id, 'sys', shownBody(r, ev, contentOf(r, ev)))); continue; }
    const out = ev.sender === me;
    const c = contentOf(r, ev);
    const first = !sameRun(prev, ev), last = !sameRun(ev, next);
    let label = '';
    if (first) {
      // Tin gửi đi: chỉ ghi tên khi do người khác trong nhóm gửi (khách không thấy dòng này). Tin của chính mình thì để trống như Messenger.
      if (out && !r.mgmt) { const by = byOf(ev); label = by && by.id !== user.id ? by.name : ''; }
      else if (!out && (group || r.mgmt)) label = memberName(r, ev.sender);
    }
    const rel = c['m.relates_to'] || (ev.content || {})['m.relates_to'];
    const replyId = (rel && rel['m.in_reply_to'] && rel['m.in_reply_to'].event_id) || '';
    const hit = !!q && fold(plainPreview(r, ev)).includes(q);
    if (hit) chatHits.push(ev.event_id);
    const o = { out, first, last, label, replyId, hit, hitNow: false, edited: r.edits.has(ev.event_id) && !ev.gone, seen: i === seenAt, readers: readersAt.get(i) || [], group, index: i };
    const reacts = [...reactionSummary(r, ev)].map(([k, x]) => k + x.n + (x.mine ? '*' : '')).join(',');
    const quoted = replyId ? (r.events.some((e) => e.event_id === replyId) || r.extra.get(replyId) ? 1 : 0) : 0;
    o.sigBase = [out, first, last, label, replyId, quoted, hit, o.edited ? r.edits.get(ev.event_id).ts : 0, ev.gone ? 1 : 0, o.seen, reacts, o.readers.join(',')].join('|');
    nodes.push({ ev, o });
  }
  if (chatHitAt >= chatHits.length) chatHitAt = chatHits.length - 1;
  if (q && chatHits.length && chatHitAt < 0) chatHitAt = chatHits.length - 1;
  const now = q ? chatHits[chatHitAt] : '';
  const list = nodes.map((n) => {
    if (n instanceof Node) return n;
    const { ev, o } = n;
    o.hitNow = ev.event_id === now;
    const sig = o.sigBase + '|' + o.hitNow;
    let c = nodeCache.get(ev.event_id);
    if (!c || c.sig !== sig) { c = Object.assign(buildMsg(r, ev, o), { sig }); nodeCache.set(ev.event_id, c); }
    return c.node;
  });
  if (!evs.length) list.push(note('empty', 'top-note', !(r.hist && r.hist.ready) ? 'Đang tải…' : 'Chưa có tin nhắn nào.'));

  // Chỉ thêm / bớt những dòng thay đổi, để video đang phát và vị trí cuộn không bị ảnh hưởng.
  let cur = box.firstChild;
  for (const node of list) { if (node === cur) cur = cur.nextSibling; else box.insertBefore(node, cur); }
  while (cur) { const next = cur.nextSibling; cur.remove(); cur = next; }

  autoScrollAt = Date.now(); // trang tự chỉnh vị trí cuộn: đừng coi đó là người dùng cuộn (kẻo đóng mất ô đang mở)
  if (mode === 'bottom' || (mode !== 'keep' && nearBottom)) box.scrollTop = box.scrollHeight;
  else if (mode === 'keep') box.scrollTop = box.scrollHeight - fromBottom; // vừa chèn tin cũ lên trên: giữ nguyên chỗ đang xem
  $('chat-search-count').textContent = q ? (chatHits.length ? `${chatHitAt + 1}/${chatHits.length}` : 'Không thấy') : '';
}

function renderTyping() {
  const r = rooms.get(current);
  const t = $('typing');
  const who = r ? r.typing : [];
  t.hidden = !who.length;
  if (!who.length) return;
  t.replaceChildren(el('span', 'dots'), el('span', null, who.map((u) => memberName(r, u)).join(', ') + ' đang nhập…'));
}

async function loadOlder(r) {
  if (r.loadingOlder || !hasMore(r)) return false;
  r.loadingOlder = true;
  if (r.id === current) renderMessages('keep');
  let got = 0;
  try {
    const first = r.events[0];
    const d = await api('GET', `/hub/history?room=${enc(r.id)}&limit=60` + (first ? `&before=${first.origin_server_ts || 0}&beforeId=${enc(first.event_id)}` : ''));
    for (const ev of d.events || []) if (addEvent(r, ev, true)) got++;
    for (const ev of [...(d.edits || []), ...(d.reactions || [])]) addEvent(r, ev, false);
    r.events.sort((a, b) => (a.origin_server_ts || 0) - (b.origin_server_ts || 0) || (a.event_id < b.event_id ? -1 : 1)); // đúng thứ tự thời gian
    r.hist.more = !!d.more && got > 0;
  } catch { /* cuộn lần nữa sẽ thử lại */ }
  r.loadingOlder = false;
  if (r.id === current) renderMessages('keep');
  return got > 0 || hasMore(r);
}

// Sau khi mở: tải thêm tin cũ cho tới khi khung chat đầy (cuộn được).
async function fillViewport(r) {
  const box = $('messages');
  for (let i = 0; i < 6 && r.id === current && hasMore(r) && box.scrollHeight <= box.clientHeight + 200; i++) {
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 140;
    if (!(await loadOlder(r))) break;
    if (atBottom && r.id === current) box.scrollTop = box.scrollHeight;
  }
}

async function jumpTo(id) {
  const r = rooms.get(current);
  if (!r) return;
  for (let i = 0; i < 8 && !r.events.some((e) => e.event_id === id) && hasMore(r); i++) await loadOlder(r);
  const c = nodeCache.get(id);
  if (!c || !c.node.isConnected) return;
  c.node.scrollIntoView({ block: 'center', behavior: 'smooth' });
  c.node.classList.add('flash');
  setTimeout(() => c.node.classList.remove('flash'), 1600);
}

// ---- tìm trong cuộc trò chuyện
function openChatSearch() { $('chat-search').hidden = false; $('chat-search-input').focus(); $('chat-search-input').select(); }
function closeChatSearch() { $('chat-search').hidden = true; chatQuery = ''; chatHitAt = -1; $('chat-search-input').value = ''; renderMessages('keep'); }
function stepHit(d) {
  if (!chatHits.length) return;
  chatHitAt = (chatHitAt + d + chatHits.length) % chatHits.length;
  renderMessages('keep');
  const c = nodeCache.get(chatHits[chatHitAt]);
  if (c) c.node.scrollIntoView({ block: 'center' });
}

const txn = () => 'hub' + Date.now() + Math.random().toString(36).slice(2, 8);

async function sendText(roomId, text, reply) {
  const content = { msgtype: 'm.text', body: text };
  if (reply) content['m.relates_to'] = { 'm.in_reply_to': { event_id: reply.event_id } };
  await api('PUT', `${C}/rooms/${enc(roomId)}/send/m.room.message/${txn()}`, content);
}

async function sendFile(roomId, file) {
  const res = await fetch('/_matrix/media/v3/upload?filename=' + enc(file.name), {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': file.type || 'application/octet-stream' }, body: file,
  });
  if (!res.ok) throw new Error('Không tải tệp lên được (HTTP ' + res.status + ')');
  const { content_uri: url } = await res.json();
  const type = file.type || '';
  const msgtype = type.startsWith('image/') ? 'm.image' : type.startsWith('video/') ? 'm.video' : type.startsWith('audio/') ? 'm.audio' : 'm.file';
  const info = { mimetype: type || 'application/octet-stream', size: file.size };
  if (msgtype === 'm.image') {
    try { const bmp = await createImageBitmap(file); info.w = bmp.width; info.h = bmp.height; } catch {}
  }
  await api('PUT', `${C}/rooms/${enc(roomId)}/send/m.room.message/${txn()}`, { msgtype, body: file.name || 'tep', url, info });
}

async function sendFiles(files) {
  const roomId = current;
  if (!roomId) return;
  for (const f of files) {
    try { await sendFile(roomId, f); } catch (err) { alert(err.message); }
  }
}

// ---- báo "đang nhập" cho người kia
let typingRoom = null, typingAt = 0;
function sendTyping(on) {
  const r = rooms.get(current);
  if (!settings.sendTyping || !r || r.mgmt) return;
  if (on && typingRoom === r.id && Date.now() - typingAt < 5000) return;
  if (!on && typingRoom !== r.id) return;
  typingRoom = on ? r.id : null; typingAt = Date.now();
  api('PUT', `${C}/rooms/${enc(r.id)}/typing/${enc(me)}`, { typing: !!on }).catch(() => {});
}
function stopTyping() { if (typingRoom) { const id = typingRoom; typingRoom = null; api('PUT', `${C}/rooms/${enc(id)}/typing/${enc(me)}`, { typing: false }).catch(() => {}); } }

function updateSendButton() {
  const has = !!$('input').value.trim();
  const b = $('btn-send');
  if ((b.dataset.icon === 'send') !== has) { setIcon(b, has ? 'send' : 'like'); b.title = has ? 'Gửi' : 'Gửi 👍'; }
}

function insertAtCursor(input, text) {
  const s = input.selectionStart == null ? input.value.length : input.selectionStart, e = input.selectionEnd == null ? s : input.selectionEnd;
  input.value = input.value.slice(0, s) + text + input.value.slice(e);
  input.selectionStart = input.selectionEnd = s + text.length;
  input.dispatchEvent(new Event('input'));
  input.focus();
}

// ------------------------------------------------ bảng thông tin bên phải

// Màn hình rộng: bảng thông tin là cột thứ ba, nhớ trạng thái đóng/mở. Màn hình hẹp: bảng đè lên khung chat, chỉ mở khi bấm.
const wide = () => window.innerWidth > 1180;
let infoOverlay = false;
function toggleInfo(force) {
  if (wide()) { settings.infoOpen = force == null ? !settings.infoOpen : force; LS.set('settings', settings); }
  else infoOverlay = force == null ? !infoOverlay : force;
  renderInfo();
}

function toggleMute(r) {
  if (muted.has(r.id)) muted.delete(r.id); else muted.add(r.id);
  LS.set('muted', [...muted]);
  renderInfo(); renderSidebar();
}

async function loadAttachments(r, more) {
  if (!r.att) r.att = { items: [], end: undefined, loading: false };
  const a = r.att;
  if (a.loading || (a.end === null) || (a.end !== undefined && !more)) return;
  a.loading = true;
  try {
    const filter = enc(JSON.stringify({ contains_url: true, types: ['m.room.message', 'm.sticker'], lazy_load_members: true }));
    const data = await api('GET', `${C}/rooms/${enc(r.id)}/messages?dir=b&limit=60&filter=${filter}` + (a.end ? '&from=' + enc(a.end) : ''));
    for (const ev of data.chunk || []) if (ev.content && ev.content.url && !a.items.some((x) => x.event_id === ev.event_id)) a.items.push(ev);
    a.end = data.end && (data.chunk || []).length ? data.end : null;
  } catch { if (a.end === undefined) a.end = null; }
  a.loading = false;
  if (r.id === current) renderInfo();
}

function section(key, title, build) {
  const s = el('div', 'info-section' + (openSections[key] ? ' open' : ''));
  const head = el('button', 'info-head'); head.type = 'button';
  head.append(el('span', null, title), icon(openSections[key] ? 'up' : 'down', 18));
  head.onclick = () => { openSections[key] = !openSections[key]; LS.set('sections', openSections); renderInfo(); };
  s.append(head);
  if (openSections[key]) { const body = el('div', 'info-body'); build(body); s.append(body); }
  return s;
}

let infoTab = 'media';
function renderInfo() {
  const r = rooms.get(current);
  const box = $('info');
  const open = !!r && !r.mgmt && (wide() ? settings.infoOpen : infoOverlay) && !$('chat').hidden;
  box.hidden = !open;
  document.body.classList.toggle('info-open', open);
  if (!open) return;
  const a = accOf(r.acc);
  const name = roomName(r);
  const scroll = box.scrollTop;
  box.replaceChildren();

  const close = iconBtn('x', 'Đóng bảng thông tin', 'small info-close');
  close.onclick = () => toggleInfo(false);
  const top = el('div', 'info-top');
  const url = profileUrl(r);
  const big = avatarEl(roomAvatar(r), name, a && a.color); big.classList.add('big');
  // Tên là một liên kết thật tới trang cá nhân: bấm để mở, hoặc kéo thả sang chỗ khác (ô chat, tab khác) như bên Facebook.
  const title = el(url ? 'a' : 'div', 'info-name', name);
  if (url) { title.href = url; title.target = '_blank'; title.rel = 'noopener noreferrer'; title.title = url; }
  top.append(close, big, title, el('div', 'info-sub', (a ? a.name : '') + (isGroup(r) ? ' · Nhóm' : '')));
  const quick = el('div', 'info-quick');
  const q = (ic, label, fn, href) => {
    const b = el(href ? 'a' : 'button', 'quick'); if (href) { b.href = href; b.target = '_blank'; b.rel = 'noopener noreferrer'; } else b.type = 'button';
    const circle = el('span', 'quick-ic'); circle.append(icon(ic, 18));
    b.append(circle, el('span', null, label));
    if (fn) b.onclick = fn;
    quick.append(b);
  };
  if (url) q('user', 'Trang cá nhân', null, url);
  q(muted.has(r.id) ? 'belloff' : 'bell', muted.has(r.id) ? 'Bật thông báo' : 'Tắt thông báo', () => toggleMute(r));
  q('search', 'Tìm kiếm', () => { if (!wide()) toggleInfo(false); openChatSearch(); });
  top.append(quick);
  box.append(top);

  box.append(section('about', 'Thông tin về đoạn chat', (body) => {
    const line = (label, value, href) => {
      const row = el('div', 'info-line');
      row.append(el('span', 'info-label', label));
      if (href) { const l = el('a', null, value); l.href = href; l.target = '_blank'; l.rel = 'noopener noreferrer'; row.append(l); } else row.append(el('span', null, value));
      body.append(row);
    };
    if (a) line('Tài khoản nhận', a.name);
    const sm = sumOf(r);
    if (sm.n) line('Đã lưu', `${num(sm.n)} tin · cũ nhất ${new Date(sm.o).toLocaleDateString('vi-VN')}` + (sm.done ? '' : ' (đang đếm…)'));
    if (fbId(r)) line('Mã Facebook', fbId(r));
    if (threadUrl(r)) line('Mở trên Facebook', 'Messenger ↗', threadUrl(r));
    if (isGroup(r)) {
      const names = [...r.members.entries()].filter(([u, m]) => u !== me && !isBot(u) && m.membership === 'join').map(([u]) => memberName(r, u));
      line('Thành viên', names.length ? names.join(', ') : 'Chưa tải danh sách');
    }
  }));

  box.append(section('media', 'File phương tiện, file và liên kết', (body) => {
    const tabs = el('div', 'info-tabs');
    for (const [k, label] of [['media', 'File phương tiện'], ['file', 'File'], ['link', 'Liên kết']]) {
      const b = el('button', 'tab' + (infoTab === k ? ' active' : ''), label); b.type = 'button';
      b.onclick = () => { infoTab = k; renderInfo(); };
      tabs.append(b);
    }
    body.append(tabs);
    if (infoTab === 'link') {
      const seen = new Set(); const list = el('div', 'link-list');
      for (let i = r.events.length - 1; i >= 0; i--) {
        const c = contentOf(r, r.events[i]);
        if (c.url) continue;
        for (const u of linksIn(c.body)) { if (seen.has(u)) continue; seen.add(u); const l = el('a', 'link-item'); l.href = u; l.target = '_blank'; l.rel = 'noopener noreferrer'; l.append(icon('link', 16), el('span', null, u)); list.append(l); }
      }
      body.append(seen.size ? list : el('p', 'hint', 'Chưa thấy liên kết nào trong các tin đã tải.'));
      if (hasMore(r)) { const b = el('button', 'ghost-btn small', 'Tải thêm tin cũ để tìm tiếp'); b.onclick = async () => { b.disabled = true; await loadOlder(r); renderInfo(); }; body.append(b); }
      return;
    }
    if (!r.att || r.att.end === undefined) { loadAttachments(r); body.append(el('p', 'hint', 'Đang tải…')); return; }
    const isMedia = (ev) => ['m.image', 'm.video'].includes(ev.content.msgtype) || ev.type === 'm.sticker';
    const items = r.att.items.filter((ev) => (infoTab === 'media' ? isMedia(ev) && ev.type !== 'm.sticker' : !isMedia(ev)));
    if (!items.length) body.append(el('p', 'hint', infoTab === 'media' ? 'Chưa có ảnh hoặc video.' : 'Chưa có tệp nào.'));
    else if (infoTab === 'media') {
      const grid = el('div', 'media-grid');
      for (const ev of items) {
        const c = ev.content, video = c.msgtype === 'm.video';
        const t = el('button', 'media-tile'); t.type = 'button'; t.title = new Date(ev.origin_server_ts).toLocaleString('vi-VN');
        const thumb = video ? (c.info || {}).thumbnail_url : c.url;
        if (thumb) { const img = el('img'); img.alt = ''; img.draggable = false; media(thumb, 160).then((u) => { img.src = u; }, () => {}); t.append(img); }
        if (video) { const p = el('span', 'play'); p.append(icon('play', 16)); t.append(p); }
        t.onclick = () => openLightbox(c.url, c.filename || c.body, video);
        grid.append(t);
      }
      body.append(grid);
    } else {
      const list = el('div', 'file-list');
      for (const ev of items) {
        const c = ev.content;
        const b = el('button', 'file-item'); b.type = 'button';
        const text = el('span', 'file-text'); text.append(el('b', null, c.filename || c.body || 'Tệp'), el('small', null, [fileSize((c.info || {}).size), new Date(ev.origin_server_ts).toLocaleDateString('vi-VN')].filter(Boolean).join(' · ')));
        b.append(icon(c.msgtype === 'm.audio' ? 'play' : 'file', 20), text);
        b.onclick = () => saveFile(c.url, c.filename || c.body);
        list.append(b);
      }
      body.append(list);
    }
    if (r.att.end) { const b = el('button', 'ghost-btn small', r.att.loading ? 'Đang tải…' : 'Xem thêm'); b.disabled = r.att.loading; b.onclick = () => { loadAttachments(r, true); renderInfo(); }; body.append(b); }
  }));

  box.append(section('privacy', 'Quyền riêng tư và hỗ trợ', (body) => {
    const item = (ic, label, sub, fn) => {
      const b = el('button', 'info-item'); b.type = 'button';
      const text = el('span', 'file-text'); text.append(el('b', null, label)); if (sub) text.append(el('small', null, sub));
      b.append(icon(ic, 20), text); b.onclick = fn; body.append(b);
    };
    item(muted.has(r.id) ? 'belloff' : 'bell', muted.has(r.id) ? 'Bật thông báo' : 'Tắt thông báo', muted.has(r.id) ? 'Đang tắt cho cuộc trò chuyện này' : '', () => toggleMute(r));
    item('eye', 'Thông báo đã đọc', settings.sendRead ? 'Bật — người kia thấy “Đã xem” (áp dụng cho mọi cuộc trò chuyện)' : 'Tắt — người kia không thấy bạn đã xem', () => { settings.sendRead = !settings.sendRead; LS.set('settings', settings); renderInfo(); });
    body.append(el('p', 'hint', 'Gọi điện, chặn, hạn chế và báo cáo chưa làm được ở đây — hãy dùng Facebook cho các việc đó.'));
  }));
  box.scrollTop = scroll;
}

// ------------------------------------------------ tài khoản & cầu nối

function mgmtRoom(n) { return [...rooms.values()].find((r) => r.mgmt && r.acc === n) || null; }

async function ensureMgmt(a) {
  let r = mgmtRoom(a.n);
  if (r) return r.id;
  const res = await api('POST', C + '/createRoom', { invite: [a.bot], is_direct: true, preset: 'trusted_private_chat' });
  for (let i = 0; i < 40; i++) { // chờ bot cầu nối vào phòng
    r = rooms.get(res.room_id);
    if (r && r.mgmt && (r.members.get(a.bot) || {}).membership === 'join') return r.id;
    await sleep(500);
  }
  throw new Error('Cầu nối của ' + a.name + ' không phản hồi. Kiểm tra xem nó có đang chạy không (docker compose ps).');
}

// Nhận JSON {"c_user":…,"xs":…,"datr":…} hoặc chuỗi cookie "c_user=…; xs=…; datr=…".
function parseCookies(text) {
  const need = ['c_user', 'xs', 'datr'];
  let obj = null;
  try { const j = JSON.parse(text); if (j && typeof j === 'object') obj = Array.isArray(j) ? Object.fromEntries(j.map((c) => [c.name, c.value])) : j; } catch {}
  if (!obj) {
    obj = {};
    for (const part of text.split(/[;\n]/)) { const i = part.indexOf('='); if (i > 0) obj[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  }
  const missing = need.filter((k) => !obj[k]);
  if (missing.length) throw new Error('Thiếu cookie: ' + missing.join(', '));
  return Object.fromEntries(need.map((k) => [k, String(obj[k])]));
}

async function botCommand(a, ...lines) {
  const id = await ensureMgmt(a);
  for (const line of lines) { await sendText(id, line); await sleep(1500); }
  openChat(id);
}

function renderAccounts() {
  $('panel-title').textContent = 'Tài khoản & cầu nối';
  const body = $('panel-body');
  body.replaceChildren();
  const intro = el('div', 'card');
  intro.append(el('h3', null, 'Cách đăng nhập một tài khoản'));
  const steps = el('ol', 'hint');
  for (const s of [
    'Mở app Hộp Thư Gộp (Hướng 1), đặt đúng proxy của tài khoản rồi đăng nhập Facebook trong app.',
    'Trong ⚙ Cài đặt của app, bấm “Sao chép cookie” ở tài khoản đó.',
    'Dán vào ô của tài khoản tương ứng bên dưới. Nếu muốn có tin nhắn cũ của các cuộc trò chuyện mã hóa đầu cuối, điền thêm mã PIN Messenger. Rồi bấm “Đăng nhập bằng cookie”.',
    'Phòng điều khiển mở ra: bot báo đăng nhập thành công thì các cuộc trò chuyện sẽ lần lượt hiện ở danh sách bên trái.',
  ]) steps.append(el('li', null, s));
  intro.append(steps, el('p', 'hint warn', 'Cookie cho toàn quyền vào tài khoản Facebook. Chỉ dán vào đây, đừng gửi cho ai. Tin nhắn chứa cookie được cầu nối xóa ngay sau khi đọc.'));
  body.append(intro);

  for (const a of cfg.accounts) {
    const card = el('div', 'card');
    const h = el('h3');
    const dot = el('span', 'dot'); dot.style.background = a.color;
    h.append(dot, el('span', null, a.name));
    const status = el('p', 'hint'); status.id = 'acc-status-' + a.n;
    const proxy = el('p', 'hint' + (a.proxy ? '' : ' warn'), a.proxy ? 'Proxy: ' + a.proxy : 'Không dùng proxy — cầu nối kết nối bằng IP của máy chạy Docker.');
    const ta = el('textarea'); ta.placeholder = 'Dán cookie của ' + a.name + ' vào đây: {"c_user":"…","xs":"…","datr":"…"}'; ta.spellcheck = false;
    const msg = el('span', 'hint');
    const btns = el('div', 'row-btns');
    const [pinL, pin] = field('Mã PIN Messenger (6 số) — không bắt buộc', { type: 'password', inputMode: 'numeric', maxLength: 6, autocomplete: 'off', placeholder: 'Để trống nếu không cần tin nhắn mã hóa cũ' });
    pin.classList.add('pin-input');
    const pinHint = el('p', 'hint', 'Mã PIN “lưu trữ bảo mật” bạn đã đặt trong Messenger. Có mã này thì tin nhắn cũ của các cuộc trò chuyện mã hóa đầu cuối mới tải về được. Messenger chỉ cho nhập sai vài lần rồi khóa: nếu không nhớ chắc thì để trống.');
    const doLogin = el('button', 'primary-btn', 'Đăng nhập bằng cookie');
    doLogin.onclick = async () => {
      let cookies;
      try { cookies = parseCookies(ta.value.trim()); } catch (err) { msg.className = 'hint warn'; msg.textContent = err.message; return; }
      const code = pin.value.trim();
      if (code && !/^\d{6}$/.test(code)) { msg.className = 'hint warn'; msg.textContent = 'Mã PIN phải gồm đúng 6 chữ số (hoặc để trống).'; return; }
      doLogin.disabled = true; msg.className = 'hint'; msg.textContent = 'Đang gửi cho cầu nối…';
      historyAuto.set(a.n, { pin: code, choice: false, until: Date.now() + 5 * 60e3 });
      try { ta.value = ''; pin.value = ''; await botCommand(a, '!fb login facebook', '!fb ' + JSON.stringify(cookies)); }
      catch (err) { historyAuto.delete(a.n); msg.className = 'hint warn'; msg.textContent = err.message; }
      doLogin.disabled = false;
    };
    // Tài khoản đang đăng nhập sẵn: nhập mã PIN để cầu nối mở kho tin nhắn mã hóa, không cần đăng nhập lại.
    const restore = el('button', 'ghost-btn', 'Khôi phục tin mã hóa bằng mã PIN');
    restore.onclick = async () => {
      const code = pin.value.trim();
      if (!/^\d{6}$/.test(code)) { msg.className = 'hint warn'; msg.textContent = 'Điền mã PIN Messenger 6 số vào ô phía trên trước.'; return; }
      restore.disabled = true; msg.className = 'hint'; msg.textContent = 'Đang hỏi cầu nối…';
      try {
        const id = await ensureMgmt(a);
        const room2 = rooms.get(id);
        const seen = new Set(room2.ids);
        await sendText(id, '!fb list-logins');
        let loginId = '', none = false;
        for (let i = 0; i < 40 && !loginId && !none; i++) {
          await sleep(500);
          for (const e of room2.events) {
            if (seen.has(e.event_id) || !isBot(e.sender)) continue;
            const text = String((e.content || {}).body || '');
            const m = /^\* `(.+?)` \(/m.exec(text);
            if (m) loginId = m[1]; else if (/not logged in/i.test(text)) none = true;
          }
        }
        if (!loginId) throw new Error(none ? 'Tài khoản này chưa đăng nhập. Hãy đăng nhập bằng cookie trước.' : 'Cầu nối không trả lời. Thử lại sau ít giây.');
        pin.value = '';
        historyAuto.set(a.n, { pin: code, choice: false, until: Date.now() + 5 * 60e3 });
        await sendText(id, `!fb relogin ${loginId} messenger-history-restore`);
        msg.textContent = '';
        openChat(id);
      } catch (err) { historyAuto.delete(a.n); msg.className = 'hint warn'; msg.textContent = err.message; }
      restore.disabled = false;
    };
    const check = el('button', 'ghost-btn', 'Kiểm tra đăng nhập');
    check.onclick = () => botCommand(a, '!fb list-logins').catch((err) => { msg.className = 'hint warn'; msg.textContent = err.message; });
    const open = el('button', 'ghost-btn', 'Mở phòng điều khiển');
    open.onclick = () => ensureMgmt(a).then(openChat, (err) => { msg.className = 'hint warn'; msg.textContent = err.message; });
    btns.append(doLogin, restore, check, open, msg);
    card.append(h, status, proxy, ta, pinL, pinHint, btns);
    body.append(card);
  }
  renderAccountsStatus();
}

function renderAccountsStatus() {
  for (const a of cfg.accounts) {
    const node = $('acc-status-' + a.n);
    if (!node) continue;
    const count = visibleRooms().filter((r) => r.acc === a.n).length;
    node.className = 'hint' + (count ? ' ok' : '');
    node.textContent = (count ? `Đang hoạt động · ${count} cuộc trò chuyện` : 'Chưa có cuộc trò chuyện nào (chưa đăng nhập, hoặc đang chờ tin đầu tiên).')
      + (historyActive(a.n) ? ' · đang tải tin nhắn cũ…' : historyDone(a.n) ? ' · đã tải xong tin nhắn cũ' : '');
  }
}

// ------------------------------------------------ nhân viên (chỉ chủ)

function randomPassword() {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b, i) => (i && i % 4 === 0 ? '-' : '') + abc[b % abc.length]).join('');
}

function field(label, attrs) {
  const l = el('label', 'field');
  const input = Object.assign(el('input'), { spellcheck: false, autocapitalize: 'none' }, attrs);
  l.append(el('span', null, label), input);
  return [l, input];
}

function accountChecks(selected) {
  const wrap = el('div', 'acc-checks');
  const boxes = cfg.accounts.map((a) => {
    const l = el('label', 'check');
    const input = Object.assign(el('input'), { type: 'checkbox', checked: selected.includes(a.n) });
    const dot = el('span', 'dot'); dot.style.background = a.color;
    l.append(input, dot, el('span', null, a.name));
    wrap.append(l);
    return [a.n, input];
  });
  return { wrap, value: () => boxes.filter(([, i]) => i.checked).map(([n]) => n) };
}

async function renderStaff(flash) {
  $('panel-title').textContent = 'Nhân viên';
  const body = $('panel-body');
  let list;
  try { list = (await api('GET', '/hub/users')).users; } catch (err) { body.replaceChildren(el('p', 'hint warn', err.message)); return; }
  if (panelKind !== 'staff') return;
  body.replaceChildren();

  const intro = el('div', 'card');
  intro.append(el('h3', null, 'Phân quyền'));
  intro.append(el('p', 'hint', 'Mỗi nhân viên có tên đăng nhập và mật khẩu riêng, chỉ thấy cuộc trò chuyện của những tài khoản Facebook được đánh dấu. Tin do ai gửi sẽ ghi tên người đó ngay trên tin (khách không thấy). Nhân viên không vào được mục “Tài khoản & cầu nối”, không thấy cookie hay proxy, và chỉ thu hồi được tin do chính mình gửi.'));
  if (flash) intro.append(el('p', 'hint ok', flash));
  body.append(intro);

  const add = el('div', 'card');
  add.append(el('h3', null, 'Thêm nhân viên'));
  const [nameL, name] = field('Tên hiển thị', { placeholder: 'Ví dụ: Lan' });
  const [idL, id] = field('Tên đăng nhập', { placeholder: 'Ví dụ: lan (chữ thường không dấu)' });
  const [pwL, pw] = field('Mật khẩu', { value: randomPassword() });
  const checks = accountChecks([]);
  const msg = el('span', 'hint');
  const btn = el('button', 'primary-btn', 'Thêm');
  btn.onclick = async () => {
    btn.disabled = true;
    try {
      const r = await api('POST', '/hub/users', { id: id.value.trim().toLowerCase(), name: name.value, password: pw.value, accounts: checks.value() });
      renderStaff(`Đã thêm. Gửi cho ${r.user.name} — tên đăng nhập: ${r.user.id} · mật khẩu: ${pw.value}`);
    } catch (err) { msg.className = 'hint warn'; msg.textContent = err.message; btn.disabled = false; }
  };
  const row = el('div', 'row-btns'); row.append(btn, msg);
  add.append(nameL, idL, pwL, el('p', 'hint', 'Được xem các tài khoản:'), checks.wrap, row);
  body.append(add);

  for (const u of list) {
    const card = el('div', 'card');
    const h = el('h3');
    h.append(el('span', null, u.name), el('span', 'tag', u.role === 'owner' ? 'Chủ' : u.disabled ? 'Đã khóa' : 'Nhân viên'));
    const sub = el('p', 'hint', 'Tên đăng nhập: ' + u.id + (u.lastLogin ? ' · đăng nhập gần nhất ' + new Date(u.lastLogin).toLocaleString('vi-VN') : ' · chưa đăng nhập lần nào'));
    const note2 = el('span', 'hint');
    const btns = el('div', 'row-btns');
    const run = (fn) => async () => { try { await fn(); } catch (err) { note2.className = 'hint warn'; note2.textContent = err.message; } };
    card.append(h, sub);
    if (u.role === 'owner') {
      card.append(el('p', 'hint', 'Thấy mọi tài khoản. Đổi mật khẩu của chủ ở mục Cài đặt.'));
    } else {
      const c = accountChecks(Array.isArray(u.accounts) ? u.accounts : []);
      const save = el('button', 'primary-btn', 'Lưu quyền');
      save.onclick = run(async () => { await api('POST', '/hub/users/' + enc(u.id), { accounts: c.value() }); renderStaff(`Đã lưu quyền của ${u.name}. Người này phải đăng nhập lại.`); });
      const reset = el('button', 'ghost-btn', 'Đặt lại mật khẩu');
      reset.onclick = run(async () => {
        const next = randomPassword();
        if (!confirm(`Đặt lại mật khẩu của ${u.name}?`)) return;
        await api('POST', '/hub/users/' + enc(u.id), { password: next });
        renderStaff(`Mật khẩu mới của ${u.name} (${u.id}): ${next}`);
      });
      const lock = el('button', 'ghost-btn', u.disabled ? 'Mở khóa' : 'Khóa');
      lock.onclick = run(async () => { await api('POST', '/hub/users/' + enc(u.id), { disabled: !u.disabled }); renderStaff(); });
      const del = el('button', 'ghost-btn danger', 'Xóa');
      del.onclick = run(async () => { if (!confirm(`Xóa nhân viên ${u.name}?`)) return; await api('DELETE', '/hub/users/' + enc(u.id)); renderStaff(); });
      btns.append(save, reset, lock, del, note2);
      card.append(c.wrap, btns);
    }
    body.append(card);
  }
}

function myAccountCard() {
  const card = el('div', 'card');
  card.append(el('h3', null, 'Tài khoản của tôi'));
  card.append(el('p', 'hint', `${user.name} (${user.id}) · ${isOwner() ? 'Chủ' : 'Nhân viên'}`));
  const [oldL, oldPw] = field('Mật khẩu hiện tại', { type: 'password', autocomplete: 'current-password' });
  const [newL, newPw] = field('Mật khẩu mới (ít nhất 8 ký tự)', { type: 'password', autocomplete: 'new-password' });
  const msg = el('span', 'hint');
  const change = el('button', 'primary-btn', 'Đổi mật khẩu');
  change.onclick = async () => {
    try {
      await api('POST', '/hub/password', { old: oldPw.value, new: newPw.value });
      oldPw.value = newPw.value = '';
      user.mustChange = false;
      msg.className = 'hint ok'; msg.textContent = 'Đã đổi mật khẩu. Các thiết bị khác phải đăng nhập lại.';
    } catch (err) { msg.className = 'hint warn'; msg.textContent = err.message; }
  };
  const out = el('button', 'ghost-btn', 'Đăng xuất');
  out.onclick = async () => { try { await api('POST', '/hub/logout', {}); } catch {} LS.set('session', null); location.reload(); };
  const row = el('div', 'row-btns'); row.append(change, out, msg);
  card.append(oldL, newL, row);
  return card;
}

// ------------------------------------------------ cài đặt giao diện

function applySettings() {
  const root = document.documentElement;
  root.dataset.theme = settings.preset;
  root.dataset.compact = String(!!settings.compact);
  root.style.setProperty('--accent', settings.accent);
  root.style.setProperty('--fs', settings.fontSize + 'px');
  $('user-css').textContent = settings.css || '';
  LS.set('settings', settings);
}

function renderSettings() {
  $('panel-title').textContent = 'Cài đặt';
  const body = $('panel-body');
  body.replaceChildren(myAccountCard());
  const card = el('div', 'card');
  card.append(el('h3', null, 'Giao diện'));
  const grid = el('div', 'form-grid');
  const field2 = (label, input, cls) => { const l = el('label', cls); l.append(cls ? input : el('span', null, label), cls ? el('span', null, label) : input); grid.append(l); return input; };
  const preset = field2('Bộ màu', el('select'));
  for (const [k, v] of Object.entries(PRESETS)) { const o = el('option', null, v); o.value = k; preset.append(o); }
  preset.value = settings.preset;
  preset.onchange = () => { settings.preset = preset.value; applySettings(); };
  const accent = field2('Màu nhấn (màu bong bóng tin gửi đi)', Object.assign(el('input'), { type: 'color', value: settings.accent }));
  accent.oninput = () => { settings.accent = accent.value; applySettings(); };
  const font = field2('Cỡ chữ', Object.assign(el('input'), { type: 'range', min: 12, max: 18, step: 1, value: settings.fontSize }));
  font.oninput = () => { settings.fontSize = Number(font.value); applySettings(); };
  const check = (label, key, after) => {
    const input = field2(label, Object.assign(el('input'), { type: 'checkbox', checked: !!settings[key] }), 'check');
    input.onchange = () => { settings[key] = input.checked; applySettings(); if (after) after(input.checked); };
  };
  check('Danh sách gọn (dòng thấp hơn)', 'compact');
  check('Báo “đã xem” cho người gửi khi tôi mở cuộc trò chuyện', 'sendRead');
  check('Báo “đang nhập…” cho người kia khi tôi gõ', 'sendTyping');
  check('Thông báo khi có tin nhắn mới', 'notify', (on) => { if (on && 'Notification' in window) Notification.requestPermission(); });
  card.append(grid);
  body.append(card);

  const cssCard = el('div', 'card');
  cssCard.append(el('h3', null, 'CSS riêng'), el('p', 'hint', 'Dán CSS để đổi bất cứ thứ gì: màu, phông, hình dạng bong bóng chat, bố cục… Các biến hay dùng: --bg, --panel, --text, --accent, --bubble-in, --bubble-out, --radius, --font, --sidebar-w, --info-w. Cũng có thể sửa trực tiếp file web/custom.css.'));
  const ta = el('textarea'); ta.value = settings.css || ''; ta.style.minHeight = '160px'; ta.spellcheck = false;
  ta.placeholder = ':root { --font: "Be Vietnam Pro", sans-serif; --radius: 4px; }\n.msg.out .bubble { background: linear-gradient(135deg, #f97316, #ec4899); }';
  const apply = el('button', 'primary-btn', 'Áp dụng CSS');
  apply.onclick = () => { settings.css = ta.value; applySettings(); };
  cssCard.append(ta, apply);
  body.append(cssCard);
}

// ------------------------------------------------ tình trạng sao lưu

let backupSort = 'few';
function renderBackup() {
  $('panel-title').textContent = 'Tình trạng sao lưu';
  const body = $('panel-body');
  const scroll = $('panel').scrollTop;
  body.replaceChildren();
  const card = el('div', 'card');
  card.append(el('h3', null, 'Sao lưu nền'));
  card.append(el('p', 'hint', 'Cầu nối tự lấy thêm tin nhắn cũ, khoảng 100 tin mỗi 20 giây, lần lượt cho từng cuộc trò chuyện cho tới khi hết lịch sử. Tài khoản nhiều tin mất vài giờ đến vài ngày, và máy phải bật trong lúc đó. Bảng dưới cho biết mỗi cuộc trò chuyện đã lưu được bao nhiêu tin và lùi về tới ngày nào.'));
  const active = historyState.filter((h) => h.idleMs < HISTORY_QUIET);
  for (const h of historyState) {
    const a = accOf(h.n);
    const on = h.idleMs < HISTORY_QUIET;
    card.append(el('p', 'hint' + (on ? '' : ' ok'), `${a ? a.name : 'FB ' + h.n}: ${on ? 'đang tải' : 'không còn tin cũ nào về trong 5 phút qua'} · ${h.more ? 'hơn ' : ''}${num(h.old)} tin cũ đã về từ lúc khởi động`));
  }
  if (!historyState.length) card.append(el('p', 'hint', 'Từ lúc khởi động chưa có tin cũ nào về. Nếu vừa bật sao lưu nền, tin cũ bắt đầu về sau khoảng một phút.'));
  if (indexing.total && indexing.indexed < indexing.total) card.append(el('p', 'hint', `Đang đếm lại tin đã lưu: ${indexing.indexed}/${indexing.total} cuộc trò chuyện. Số liệu trong bảng còn tăng.`));
  card.append(el('p', 'hint', 'Tin của cuộc trò chuyện mã hóa đầu cuối chỉ về khi đã nhập mã PIN Messenger (mục Tài khoản & cầu nối). Trang không biết bên Facebook có tổng cộng bao nhiêu tin, nên “đủ hay chưa” phải so ngày cũ nhất ở đây với Messenger.'));
  body.append(card);

  const rows = visibleRooms().map((r) => ({ r, s: sumOf(r), name: roomName(r) }));
  const sorters = { few: (x, y) => (x.s.n || 0) - (y.s.n || 0), recent: (x, y) => (y.s.o || 0) - (x.s.o || 0), name: (x, y) => x.name.localeCompare(y.name, 'vi') };
  rows.sort(sorters[backupSort]);
  const total = rows.reduce((n, x) => n + (x.s.n || 0), 0);
  const list = el('div', 'card');
  const head = el('h3');
  head.append(el('span', null, `${num(rows.length)} cuộc trò chuyện · ${num(total)} tin đã lưu`));
  list.append(head);
  const tools = el('div', 'row-btns');
  for (const [k, label] of [['few', 'Ít tin trước'], ['recent', 'Lùi ít nhất trước'], ['name', 'Theo tên']]) {
    const b = el('button', k === backupSort ? 'primary-btn' : 'ghost-btn', label); b.onclick = () => { backupSort = k; renderBackup(); }; tools.append(b);
  }
  list.append(tools);
  const table = el('div', 'backup-table');
  const hrow = el('div', 'backup-row head');
  hrow.append(el('span', null, 'Cuộc trò chuyện'), el('span', null, 'Tài khoản'), el('span', null, 'Số tin'), el('span', null, 'Tin cũ nhất'), el('span', null, 'Tin mới nhất'));
  table.append(hrow);
  const day = (ts) => (ts ? new Date(ts).toLocaleDateString('vi-VN') : '—');
  for (const { r, s: sm, name } of rows) {
    const a = accOf(r.acc);
    const row = el('button', 'backup-row'); row.type = 'button';
    row.append(el('span', 'backup-name', name), el('span', null, a ? a.name : ''), el('span', null, num(sm.n || 0) + (sm.done === false ? '+' : '')), el('span', null, day(sm.o)), el('span', null, day((sm.l || {}).origin_server_ts)));
    row.onclick = () => openChat(r.id);
    table.append(row);
  }
  list.append(table);
  body.append(list);
  $('panel').scrollTop = scroll;
  void active;
}

function openPanel(kind) {
  stopTyping();
  panelKind = kind;
  current = null;
  show('panel');
  panelKind = kind;
  $('panel-body').replaceChildren();
  if (kind === 'accounts') renderAccounts(); else if (kind === 'staff') renderStaff(); else if (kind === 'backup') renderBackup(); else renderSettings();
  renderSidebar();
}

// ------------------------------------------------ khởi động

async function init() {
  applySettings();
  for (const n of document.querySelectorAll('[data-icon]')) n.prepend(icon(n.dataset.icon, n.classList.contains('small') || n.classList.contains('search-icon') ? 16 : 20));
  $('login-form').onsubmit = async (e) => {
    e.preventDefault();
    const msg = $('login-msg'), btn = e.target.querySelector('button');
    msg.hidden = true; btn.disabled = true;
    try {
      const r = await api('POST', '/hub/login', { user: $('login-user').value, password: $('login-pass').value });
      LS.set('session', r.token);
      location.reload();
    } catch (err) { msg.textContent = err.message; msg.hidden = false; btn.disabled = false; }
  };
  token = LS.get('session', null);
  if (!token) { document.body.classList.add('logged-out'); $('login').hidden = false; $('login-user').focus(); return; }
  try {
    await loadMe();
  } catch (err) {
    setConn(false, err.message);
    $('empty-text').textContent = 'Không kết nối được máy chủ. Trang sẽ tự thử lại sau ít giây.';
    setTimeout(() => location.reload(), 5000);
    return;
  }
  for (const id of ['btn-accounts', 'btn-staff', 'empty-accounts']) $(id).hidden = !isOwner();
  $('whoami').textContent = user.name;
  if (user.mustChange) $('empty-text').textContent = 'Bạn đang dùng mật khẩu lần đầu. Hãy đổi mật khẩu trong mục Cài đặt (biểu tượng bánh răng) trước khi làm việc khác.';
  $('btn-staff').onclick = () => openPanel('staff');

  $('search').oninput = (e) => { query = e.target.value; renderSidebar(); };
  for (const t of document.querySelectorAll('#tabs .tab')) t.onclick = () => { tab = t.dataset.tab; renderSidebar(); };
  $('btn-accounts').onclick = () => openPanel('accounts');
  $('empty-accounts').onclick = () => openPanel('accounts');
  $('btn-settings').onclick = () => openPanel('settings');
  $('btn-close-panel').onclick = () => show('empty');
  $('btn-attach').onclick = () => $('file').click();
  $('file').onchange = (e) => { sendFiles([...e.target.files]); e.target.value = ''; };
  $('btn-info').onclick = () => toggleInfo();
  $('btn-search-chat').onclick = () => ($('chat-search').hidden ? openChatSearch() : closeChatSearch());
  $('chat-search-close').onclick = closeChatSearch;
  $('chat-search-prev').onclick = () => stepHit(-1);
  $('chat-search-next').onclick = () => stepHit(1);
  $('chat-search-input').oninput = (e) => { chatQuery = e.target.value; chatHitAt = -1; renderMessages('keep'); const c = nodeCache.get(chatHits[chatHitAt]); if (c) c.node.scrollIntoView({ block: 'center' }); };
  $('chat-search-input').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); stepHit(e.shiftKey ? 1 : -1); } };
  $('chat-search-more').onclick = async () => {
    const r = rooms.get(current); if (!r) return;
    const b = $('chat-search-more'); b.disabled = true; b.textContent = 'Đang tải…';
    for (let i = 0; i < 5 && hasMore(r); i++) await loadOlder(r);
    b.disabled = false; b.textContent = hasMore(r) ? 'Tìm thêm trong tin cũ' : 'Đã tải hết tin cũ';
    renderMessages('keep');
  };
  $('reply-cancel').onclick = () => setReply(null);
  $('lightbox-close').onclick = closeLightbox;
  $('lightbox').onclick = (e) => { if (e.target === $('lightbox')) closeLightbox(); };

  const back = iconBtn('back', 'Quay lại danh sách', 'back-btn');
  back.onclick = closeChat;
  document.querySelector('.chat-head').prepend(back);

  const input = $('input');
  const submit = async () => {
    const text = input.value.trim();
    if (!current) return;
    const reply = replyTo;
    if (!text) { try { await sendText(current, '👍', reply); setReply(null); } catch (err) { alert('Không gửi được: ' + err.message); } return; }
    input.value = ''; input.style.height = 'auto'; updateSendButton();
    stopTyping();
    setReply(null);
    try { await sendText(current, text, reply); } catch (err) { input.value = text; updateSendButton(); if (reply) setReply(reply); alert('Không gửi được: ' + err.message); }
  };
  $('composer').onsubmit = (e) => { e.preventDefault(); submit(); };
  input.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (input.value.trim()) submit(); } };
  input.oninput = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; updateSendButton(); if (input.value.trim()) sendTyping(true); else stopTyping(); };
  input.onblur = () => stopTyping();
  input.onpaste = (e) => { const files = [...(e.clipboardData || {}).files || []]; if (files.length) { e.preventDefault(); sendFiles(files); } };

  // biểu tượng cảm xúc trong ô nhập
  const pop = $('emoji-pop');
  pop.append(emojiGrid((e) => insertAtCursor(input, e)));
  $('btn-emoji').onclick = (e) => { e.stopPropagation(); pop.hidden = !pop.hidden; };

  // kéo thả: tệp / ảnh thì gửi luôn, liên kết hoặc chữ thì đưa vào ô nhập
  const chat = $('chat');
  let dragDepth = 0;
  const wants = (e) => { const t = [...(e.dataTransfer ? e.dataTransfer.types : [])]; return t.includes('Files') || t.includes('text/uri-list') || t.includes('text/plain'); };
  chat.addEventListener('dragenter', (e) => { if (!wants(e)) return; e.preventDefault(); dragDepth++; $('drop-hint').hidden = false; });
  chat.addEventListener('dragover', (e) => { if (wants(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  chat.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('drop-hint').hidden = true; });
  chat.addEventListener('drop', (e) => {
    if (!wants(e)) return;
    e.preventDefault(); dragDepth = 0; $('drop-hint').hidden = true;
    const files = [...e.dataTransfer.files];
    if (files.length) { sendFiles(files); return; }
    const text = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '').split('\n').filter((l) => l && !l.startsWith('#')).join('\n').trim();
    if (text) insertAtCursor(input, (input.value && !/\s$/.test(input.value) ? ' ' : '') + text);
  });

  // cuộn lên đầu thì tự tải tin cũ hơn
  const box = $('messages');
  box.addEventListener('scroll', () => { if (Date.now() - autoScrollAt > 200) closeFloat(); const r = rooms.get(current); if (r && hasMore(r) && !r.loadingOlder && box.scrollTop < 240) loadOlder(r); }, { passive: true });

  window.addEventListener('focus', markRead);
  window.addEventListener('resize', () => { closeFloat(); renderInfo(); });
  document.addEventListener('visibilitychange', markRead);
  document.addEventListener('click', (e) => { if (floatEl && !floatEl.contains(e.target)) closeFloat(); if (!pop.hidden && !pop.contains(e.target)) pop.hidden = true; });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('lightbox').hidden) closeLightbox();
    else if (floatEl) closeFloat();
    else if (!pop.hidden) pop.hidden = true;
    else if (selecting) setSelecting(false);
    else if (replyTo) setReply(null);
    else if (!$('chat-search').hidden) closeChatSearch();
    else if (panelKind) show('empty');
  });
  setInterval(() => { if (!document.hidden) renderSidebar(); }, 60e3); // "1 phút", "2 phút"… tự cập nhật

  await pollHistory(); // tin mới nhất và mốc đã đọc của từng cuộc trò chuyện, trước khi vẽ danh sách
  renderSidebar();
  syncLoop();
  setInterval(() => { if (!document.hidden) pollHistory(); }, 10e3);
  $('btn-backup').onclick = () => openPanel('backup');
}

init();
