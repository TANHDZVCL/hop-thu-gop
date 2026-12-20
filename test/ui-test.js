'use strict';
// Thử giao diện chat trên trình duyệt thật với các cuộc trò chuyện giả.
// Chạy theo thứ tự: python3 test/simulate.py → python3 test/simulate.py extra → node test/gateway-test.js → docker compose restart gateway → node test/ui-test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const URL_ = process.env.HUB_URL || 'http://127.0.0.1:8765';
const OWNER_PASS = process.env.HUB_OWNER_PASS || 'chu-thu-nghiem-2026';
const shots = process.env.SHOT_DIR;
const ROOT = path.dirname(__dirname);
const simulated = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'simulated.json'), 'utf8'));
const made = simulated.made, extra = simulated.extra;
assert.ok(extra, 'chạy "python3 test/simulate.py extra" trước');
const sim = (...a) => execFileSync('python3', [path.join(__dirname, 'simulate.py'), 'say', ...a]).toString();
const shot = (page, name) => (shots ? page.screenshot({ path: path.join(shots, name) }) : null);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const open = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: shots ? 2 : 1 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|status of 40[13]|status of 429/.test(m.text())) errors.push(m.text()); });
    await page.goto(URL_);
    return page;
  };
  const rowOfName = (name, acc) => page.locator(`#list .row:has(.row-acc:text-is("${acc}")):has(.row-name:text-is("${name}"))`);
  const signIn = async (page, user, pass) => {
    await page.fill('#login-user', user);
    await page.fill('#login-pass', pass);
    await page.click('#login-form button');
  };

  // ---- đăng nhập
  const page = await open();
  await page.waitForSelector('#login-form', { state: 'visible' });
  assert.strictEqual(await page.locator('#sidebar').isVisible(), false, 'chưa đăng nhập thì không thấy gì');
  await signIn(page, 'admin', 'sai-mat-khau-roi');
  await page.waitForSelector('#login-msg:has-text("Sai tên đăng nhập hoặc mật khẩu")');
  await shot(page, 'h2-login.png');
  await signIn(page, 'admin', OWNER_PASS);
  await page.waitForFunction(() => document.querySelectorAll('#list .row').length >= 10, null, { timeout: 20000 });
  console.log('✓ trang yêu cầu đăng nhập; sai mật khẩu bị từ chối; chủ đăng nhập được');

  const accs = await page.$$eval('#list .row .row-acc', (n) => [...new Set(n.map((x) => x.textContent))].sort());
  assert.deepStrictEqual(accs, ['FB 1', 'FB 2', 'FB 3', 'FB 4']);
  console.log('✓ chủ thấy', await page.locator('#list .row').count(), 'cuộc trò chuyện của 4 tài khoản (cổng đã tự nhận lời mời, không cần mở trình duyệt)');
  assert.strictEqual(await page.locator('#list .row:has-text("Điều khiển")').count(), 0, 'phòng điều khiển không nằm trong danh sách chat');

  await page.click('#list .row:has(.row-acc:text-is("FB 2")):has(.row-name:text-is("Nguyễn Văn An"))'); // cuộc trò chuyện có ảnh
  await page.waitForSelector('#messages .bubble');
  await page.waitForFunction(() => { const i = document.querySelector('#messages img'); return i && i.naturalWidth > 0; }, null, { timeout: 10000 });
  console.log('✓ mở cuộc trò chuyện, ảnh tải được qua cổng');
  await page.fill('#input', 'Chào bạn, mình trả lời từ giao diện mới');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.msg.out[data-by="admin"] .bubble:has-text("mình trả lời từ giao diện mới")');
  assert.strictEqual(await page.locator('.msg.out .msg-sender').count(), 0, 'tin của chính mình không cần ghi tên');
  console.log('✓ gửi tin nhắn: hiện ở bên phải');
  await page.waitForFunction(() => !document.querySelector('#list .row.active.unread'));

  sim('3', '0', 'Tin mới từ tài khoản 3 nè');
  await page.waitForFunction(() => { const r = document.querySelector('#list .row'); return r && r.classList.contains('unread') && r.querySelector('.row-snippet').textContent.includes('Tin mới từ tài khoản 3') && r.querySelector('.row-acc').textContent === 'FB 3'; }, null, { timeout: 15000 });
  console.log('✓ tin mới ở tài khoản khác nhảy lên đầu danh sách, đánh dấu chưa đọc');

  // ---- bố cục và tính năng kiểu Messenger
  await page.click('#tabs .tab[data-tab="group"]');
  await page.waitForFunction(() => { const r = [...document.querySelectorAll('#list .row .row-name')].map((n) => n.textContent); return r.length === 1 && r[0] === 'Nhóm bán hàng'; });
  await page.click('#tabs .tab[data-tab="unread"]');
  await page.waitForFunction(() => { const r = document.querySelectorAll('#list .row'); return r.length >= 1 && [...r].every((x) => x.classList.contains('unread') || x.classList.contains('active')); });
  await page.click('#tabs .tab[data-tab="all"]');
  console.log('✓ tab Tất cả / Chưa đọc / Nhóm lọc đúng danh sách');

  await page.click('#list .row:has(.row-name:text-is("Mai Anh"))');
  await page.waitForSelector('#info a.info-name[href="https://www.facebook.com/100012345678901"]');
  await page.waitForSelector('#info .quick[href="https://www.facebook.com/100012345678901"]:has-text("Trang cá nhân")');
  await page.waitForSelector('.msg.in .reply-ref:has-text("Mai Anh đã trả lời bạn") .quote:has-text("Phí giao hàng 10 đơn")');
  await page.waitForSelector('.msg.out:has(.bubble:has-text("Phí giao hàng 10 đơn")) .reactions button:has-text("❤️")');
  execFileSync('python3', [path.join(__dirname, 'simulate.py'), 'read', extra.dm, extra.ghost]);
  await page.waitForSelector('#messages .msg.out:not(:has(.bubble.gone)) .msg-meta:has-text("Đã xem")', { timeout: 10000 });
  assert.strictEqual(await page.locator('#messages .msg-meta:has-text("Đã xem")').count(), 1, '"Đã xem" chỉ nằm dưới tin gửi đi mới nhất');
  assert.strictEqual(await page.locator('#messages .bubble:has-text("Tin cũ số 1")').first().isVisible().catch(() => false), false, 'tin rất cũ chưa tải ngay');
  // sao lưu nền: một tin cũ về SAU tin mới không được chen xuống cuối, không đổi dòng xem trước, không thành chưa đọc
  const dmIndex = String(made['1'].findIndex(([id]) => id === extra.dm));
  const lastBefore = await page.locator('#messages .msg .bubble').last().textContent();
  const snippetBefore = await page.locator('#list .row.active .row-snippet').textContent();
  const OLD_TEXT = 'Tin của năm ngoái vừa được sao lưu về';
  execFileSync('python3', [path.join(__dirname, 'simulate.py'), 'old', '1', dmIndex, OLD_TEXT, String(60 * 24 * 400)]);
  await page.waitForTimeout(3000);
  assert.strictEqual(await page.locator(`#messages .bubble:text-is("${OLD_TEXT}")`).count(), 0, 'tin cũ nằm ngoài phần đang xem nên chưa hiện');
  assert.strictEqual(await page.locator('#messages .msg .bubble').last().textContent(), lastBefore, 'tin cũ không chen xuống cuối');
  assert.strictEqual(await page.locator('#list .row.active .row-snippet').textContent(), snippetBefore, 'dòng xem trước ở danh sách vẫn là tin mới nhất');
  assert.strictEqual(await page.locator('#list .row.active.unread').count(), 0, 'tin cũ không làm cuộc trò chuyện thành chưa đọc');
  await page.waitForSelector('#info .info-line:has-text("Đã lưu"):has-text("tin")', { timeout: 15000 });
  await page.evaluate(() => { document.getElementById('messages').scrollTop = 0; });
  for (let i = 0; i < 6 && !(await page.locator('#messages .top-note:has-text("Đầu cuộc trò chuyện")').count()); i++) { await page.waitForTimeout(700); await page.evaluate(() => { document.getElementById('messages').scrollTop = 0; }); }
  await page.waitForSelector('#messages .bubble:text-is("Tin cũ số 1")');
  assert.strictEqual(await page.locator('#messages .msg .bubble').first().textContent(), OLD_TEXT, 'lùi tới cùng thì tin cũ nhất nằm trên đầu');
  await page.evaluate(() => { const b = document.getElementById('messages'); b.scrollTop = b.scrollHeight; });
  console.log('✓ trò chuyện riêng: liên kết trang cá nhân, trích dẫn trả lời, cảm xúc, "Đã xem"; cuộn lên đầu tự tải hết tin cũ');
  console.log('✓ sao lưu nền: tin cũ về sau nằm đúng chỗ theo thời gian; tin mới nhất, dòng xem trước và "chưa đọc" không bị ảnh hưởng');

  // thả rồi bỏ cảm xúc
  const target = page.locator('.msg.in:has(.bubble:text-is("em gửi link ạ"))');
  await target.hover();
  await target.locator('.msg-actions button[title="Bày tỏ cảm xúc"]').click();
  await page.click('.float .react-bar .emoji:text-is("👍")');
  await target.locator('.reactions button.mine:has-text("👍")').waitFor({ timeout: 10000 });
  await target.locator('.reactions button.mine').click();
  await page.waitForFunction(() => ![...document.querySelectorAll('.msg.in')].some((m) => m.querySelector('.bubble') && m.querySelector('.bubble').textContent === 'em gửi link ạ' && m.querySelector('.reactions')));
  // trả lời
  await target.hover();
  await target.locator('.msg-actions button[title="Trả lời"]').click();
  await page.waitForSelector('#reply-bar:has-text("Đang trả lời Mai Anh")');
  const replyText = 'a nhận được link rồi nhé ' + Date.now();
  await page.fill('#input', replyText);
  assert.strictEqual(await page.getAttribute('#btn-send', 'data-icon'), 'send', 'có chữ thì nút gửi là mũi tên');
  await page.keyboard.press('Enter');
  const mineNew = page.locator(`.msg.out:has(.bubble:text-is("${replyText}"))`);
  await mineNew.locator('.reply-ref:has-text("Bạn đã trả lời Mai Anh") .quote:has-text("em gửi link ạ")').waitFor({ timeout: 10000 });
  assert.strictEqual(await page.locator('#reply-bar').isVisible(), false);
  // thu hồi
  await mineNew.hover();
  await mineNew.locator('.msg-actions button[title="Xem thêm"]').click();
  page.once('dialog', (d) => d.accept());
  await page.click('.float .menu-item:has-text("Thu hồi")');
  await page.waitForFunction((t) => ![...document.querySelectorAll('#messages .bubble')].some((b) => b.textContent === t), replyText, { timeout: 10000 });
  await page.waitForSelector('.msg.out .bubble.gone');
  console.log('✓ thả / bỏ cảm xúc, trả lời có trích dẫn, thu hồi tin nhắn');

  // biểu tượng cảm xúc, nút 👍, kéo thả liên kết
  await page.click('#btn-emoji');
  await page.click('#emoji-pop .emoji >> nth=0');
  assert.strictEqual(await page.inputValue('#input'), '😀');
  await page.keyboard.press('Escape');
  await page.fill('#input', '');
  assert.strictEqual(await page.getAttribute('#btn-send', 'data-icon'), 'like');
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/uri-list', 'https://www.facebook.com/100012345678901');
    dt.setData('text/plain', 'https://www.facebook.com/100012345678901');
    document.getElementById('messages').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  assert.strictEqual(await page.inputValue('#input'), 'https://www.facebook.com/100012345678901', 'thả liên kết vào khung chat thì liên kết vào ô nhập');
  await page.fill('#input', '');
  console.log('✓ chọn biểu tượng cảm xúc, nút 👍 / gửi đổi theo ô nhập, kéo thả liên kết vào khung chat');

  // tìm trong cuộc trò chuyện
  await page.click('#btn-search-chat');
  await page.fill('#chat-search-input', 'giao hang');
  await page.waitForSelector('#chat-search-count:text-is("2/2")');
  assert.strictEqual(await page.locator('#messages .msg.hit').count(), 2, 'tìm không dấu vẫn ra');
  await page.click('#chat-search-prev');
  await page.waitForSelector('#chat-search-count:text-is("1/2")');
  await page.click('#chat-search-close');
  assert.strictEqual(await page.locator('#messages .msg.hit').count(), 0);
  // bảng thông tin: file phương tiện, file, liên kết, xem ảnh lớn, tắt thông báo
  await page.waitForSelector('#info .media-grid .media-tile');
  await page.click('#info .media-grid .media-tile >> nth=0');
  await page.waitForSelector('#lightbox', { state: 'visible' });
  await page.keyboard.press('Escape');
  await page.waitForSelector('#lightbox', { state: 'hidden' });
  await page.click('#info .info-tabs .tab:text-is("File")');
  await page.waitForSelector('#info .file-item:has-text("bao-gia-thang-12.pdf")');
  await page.click('#info .info-tabs .tab:text-is("Liên kết")');
  await page.waitForSelector('#info .link-item[href="https://www.facebook.com/share/v/abc123"]');
  await page.click('#info .info-tabs .tab:text-is("File phương tiện")');
  await page.click('#info .quick:has-text("Tắt thông báo")');
  await page.waitForSelector('#list .row.muted:has(.row-name:text-is("Mai Anh"))');
  await page.click('#info .quick:has-text("Bật thông báo")');
  await page.waitForFunction(() => !document.querySelector('#list .row.muted'));
  await shot(page, 'h2-messenger.png');
  await page.click('#btn-info');
  await page.waitForSelector('#info', { state: 'hidden' });
  await page.click('#btn-info');
  await page.waitForSelector('#info', { state: 'visible' });
  console.log('✓ tìm trong cuộc trò chuyện (không dấu), bảng thông tin: ảnh/video, tệp, liên kết, xem lớn, tắt thông báo, đóng mở');

  // người kia đang nhập
  execFileSync('python3', [path.join(__dirname, 'simulate.py'), 'typing', extra.dm, extra.ghost, '1']);
  await page.waitForSelector('#typing:has-text("Mai Anh đang nhập")', { timeout: 10000 });
  execFileSync('python3', [path.join(__dirname, 'simulate.py'), 'typing', extra.dm, extra.ghost, '0']);
  await page.waitForSelector('#typing', { state: 'hidden', timeout: 10000 });
  // nhóm: tên người gửi trên từng cụm tin
  await page.click('#list .row:has(.row-name:text-is("Nhóm bán hàng"))');
  await page.waitForSelector('.msg.in:has(.msg-sender:text-is("Vũ Thu Trang")) .bubble:text-is("ok anh")');
  await page.waitForSelector('#chat-sub:has-text("Nhóm")');
  await page.waitForSelector('#info .info-line:has-text("Thành viên"):has-text("Vũ Thu Trang")');
  assert.strictEqual(await page.locator('#info a.info-name').count(), 0, 'nhóm không có liên kết trang cá nhân');
  await shot(page, 'h2-group.png');
  console.log('✓ hiện "đang nhập…"; nhóm ghi tên từng người gửi và danh sách thành viên');

  // ---- nhóm: ai đã xem
  for (const g of ['@fb1_100000000000101:hop.local', '@fb1_100000000000102:hop.local']) execFileSync('python3', [path.join(__dirname, 'simulate.py'), 'read', extra.group, g]);
  await page.waitForFunction(() => { const m = [...document.querySelectorAll('#messages .msg')].pop(); return m && m.querySelectorAll('.readers .avatar').length === 2; }, null, { timeout: 15000 });
  await page.locator('#messages .msg').last().locator('.readers').click();
  await page.waitForSelector('.who-float .who-title:has-text("Đã xem (2)")');
  await page.waitForSelector('.who-float .who-title:has-text("Chưa xem (1)")');
  assert.deepStrictEqual(await page.$$eval('.who-float .who-row > span', (n) => n.map((x) => x.textContent).sort()), ['Bùi Minh Khôi', 'Vũ Thu Trang', 'Đỗ Quang Huy']);
  await page.keyboard.press('Escape');
  await page.locator('#messages .msg').last().hover();
  await page.locator('#messages .msg').last().locator('.msg-actions button[title="Xem thêm"]').click();
  await page.click('.float .menu-item:has-text("Ai đã xem?")');
  await page.waitForSelector('.who-float .who-title:has-text("Đã xem (2)")');
  await page.keyboard.press('Escape');
  console.log('✓ nhóm: ảnh nhỏ của người đã xem nằm dưới tin, bấm vào ra danh sách Đã xem / Chưa xem');

  // ---- trình đơn ⋯ của đoạn chat: chưa đọc, lưu trữ, chọn nhiều
  const rowOf = (name, acc) => page.locator(`#list .row:has(.row-acc:text-is("${acc}")):has(.row-name:text-is("${name}"))`);
  const menuOf = async (row, label) => { await row.hover(); await row.locator('.row-more').click(); await page.click(`.float .menu-item:has-text("${label}")`); };
  const isUnreadRow = (row) => row.evaluate((n) => n.classList.contains('unread'));
  // chờ tới khi dòng (tên, tài khoản) ở đúng trạng thái chưa đọc / đã đọc — có hai người trùng tên ở hai tài khoản
  const waitUnread = (name, acc, want) => page.waitForFunction(([nm, ac, w]) => {
    const row = [...document.querySelectorAll('#list .row')].find((r) => r.querySelector('.row-name').textContent === nm && r.querySelector('.row-acc').textContent === ac);
    return !!row && row.classList.contains('unread') === w;
  }, [name, acc, want], { timeout: 15000 });
  const lh = rowOf('Lê Hoàng', 'FB 3'), tb = rowOf('Trần Thị Bích', 'FB 4');
  await lh.click();
  await page.waitForFunction(() => !document.querySelector('#list .row.active.unread'));
  await rowOf('Nhóm bán hàng', 'FB 1').click();
  await menuOf(lh, 'Đánh dấu là chưa đọc');
  await waitUnread('Lê Hoàng', 'FB 3', true);
  await page.reload();
  await page.waitForSelector('#list .row');
  await waitUnread('Lê Hoàng', 'FB 3', true);
  await lh.click();
  await page.waitForFunction(() => !document.querySelector('#list .row.active.unread'));
  await page.waitForTimeout(600);
  await page.reload();
  await page.waitForSelector('#list .row');
  await page.waitForTimeout(1500);
  assert.strictEqual(await isUnreadRow(lh), false, 'mở ra thì hết cờ chưa đọc, kể cả sau khi tải lại trang');
  await tb.click();
  await page.waitForFunction(() => !document.querySelector('#list .row.active.unread'));
  await menuOf(tb, 'Lưu trữ đoạn chat');
  await page.waitForFunction(() => ![...document.querySelectorAll('#list .row')].some((r) => r.querySelector('.row-name').textContent === 'Trần Thị Bích' && r.querySelector('.row-acc').textContent === 'FB 4'));
  await page.click('#tabs .tab[data-tab="archived"]');
  await tb.waitFor();
  assert.strictEqual(await page.locator('#list .row').count(), 1, 'tab Lưu trữ chỉ có cuộc vừa lưu trữ');
  await page.click('#tabs .tab[data-tab="all"]');
  sim('4', '1', 'Tin mới sau khi lưu trữ');
  await tb.waitFor({ timeout: 40000 });
  await menuOf(tb, 'Chọn đoạn chat');
  await page.waitForSelector('#select-bar .select-count:has-text("Đã chọn 1")');
  await lh.click();
  await page.waitForSelector('#select-bar .select-count:has-text("Đã chọn 2")');
  await page.click('#select-bar button:text-is("Chưa đọc")');
  await page.waitForSelector('#select-bar', { state: 'hidden' });
  await waitUnread('Lê Hoàng', 'FB 3', true);
  await waitUnread('Trần Thị Bích', 'FB 4', true);
  await menuOf(lh, 'Đánh dấu là đã đọc');
  await waitUnread('Lê Hoàng', 'FB 3', false);
  await menuOf(tb, 'Đánh dấu là đã đọc');
  await waitUnread('Trần Thị Bích', 'FB 4', false);
  await shot(page, 'h2-row-menu.png');
  console.log('✓ trình đơn đoạn chat: đánh dấu chưa đọc / đã đọc (lưu trên máy chủ), lưu trữ và tự quay lại khi có tin mới, chọn nhiều');

  // ---- thanh báo tải tin nhắn cũ
  execFileSync('python3', [path.join(__dirname, 'simulate.py'), 'old', '3', '0', 'Tin cũ đang được tải bù', '900']);
  await page.waitForSelector('#history-status.active:has-text("Đang tải tin nhắn cũ")', { timeout: 40000 });
  await page.waitForSelector('#history-status:has-text("FB 3")');
  await shot(page, 'h2-history-status.png');
  await page.evaluate(() => { HISTORY_QUIET = 300; return pollHistory(); });
  await page.waitForSelector('#history-status.done:has-text("Đã tải xong tin nhắn cũ")');
  await page.click('#history-status button');
  await page.waitForSelector('#history-status', { state: 'hidden' });
  await page.evaluate(() => { HISTORY_QUIET = 5 * 60e3; });
  console.log('✓ thanh báo tải tin nhắn cũ: đang tải → đã xong → ẩn được');

  await page.click('#btn-accounts');
  await page.waitForSelector('#panel-body .card textarea');
  assert.strictEqual(await page.locator('#panel-body .card textarea').count(), 4);
  await page.fill('#panel-body .card textarea >> nth=1', '{"c_user":"1"}');
  await page.click('#panel-body .card:has-text("FB 2") >> text=Đăng nhập bằng cookie');
  await page.waitForSelector('#panel-body .card:has-text("FB 2") .warn:has-text("Thiếu cookie: xs, datr")');
  console.log('✓ kiểm tra cookie thiếu trước khi gửi');
  await page.click('#panel-body .card:has-text("FB 2") >> text=Kiểm tra đăng nhập');
  await page.waitForSelector('#chat-name:has-text("Điều khiển cầu nối · FB 2")', { timeout: 30000 });
  await page.waitForSelector('#messages .msg.in .bubble:has-text("chưa đăng nhập")', { timeout: 15000 });
  console.log('✓ bot cầu nối thật trả lời lệnh list-logins qua cổng, câu trả lời hiện bằng tiếng Việt:', JSON.stringify((await page.locator('#messages .msg:not(.out) .bubble').last().textContent()).slice(0, 70)));

  // ---- mã PIN Messenger: trang tự trả lời câu hỏi khôi phục của bot, mã PIN được che
  const bot = (text) => execFileSync('python3', [path.join(__dirname, 'simulate.py'), 'bot', '2', mgmt, text]);
  const mgmt = await page.evaluate(() => { historyAuto.set(2, { pin: '246810', choice: false, until: Date.now() + 60000 }); return mgmtRoom(2).id; });
  bot("Restore your encrypted Messenger chat history? You'll need your Messenger secure storage PIN.");
  bot('Please enter your Encrypted chat history\nOptions: `restore` (Restore encrypted chat history), `recovery_code` (Restore with recovery code), `skip` (Skip)');
  await page.waitForSelector('#messages .msg.out .bubble:text-is("restore")', { timeout: 10000 });
  await page.waitForSelector('#messages .msg.in .bubble:has-text("restore — khôi phục bằng mã PIN 6 số")');
  const masked = () => page.locator('#messages .msg.out .bubble:text-is("••••••")').count();
  const maskedBefore = await masked(); // các lần chạy thử trước cũng để lại mã PIN đã che
  bot('Enter your Messenger secure storage PIN to restore encrypted chat history. Leave it empty to continue without restoring history.');
  bot('Please enter your Secure storage PIN\nEnter `skip` to skip this field');
  await page.waitForFunction((n) => [...document.querySelectorAll('#messages .msg.out .bubble')].filter((b) => b.textContent === '••••••').length === n + 1, maskedBefore, { timeout: 10000 });
  assert.strictEqual(await page.locator('#messages :text("246810")').count(), 0, 'mã PIN không hiện ra màn hình');
  assert.strictEqual(await page.locator('#list :text("246810")').count(), 0);
  assert.strictEqual(await page.evaluate(() => historyAuto.has(2)), false, 'mã PIN chỉ được gửi một lần rồi bỏ khỏi bộ nhớ');
  bot("Couldn't verify your PIN. Messenger reports 4 attempts remaining.\n\nEnter your Messenger secure storage PIN to restore encrypted chat history. Leave it empty to continue without restoring history.");
  bot('Please enter your Secure storage PIN\nEnter `skip` to skip this field');
  await page.waitForSelector('#messages .msg.in .bubble:has-text("Mã PIN không đúng. Messenger báo còn 4 lần thử")');
  await page.waitForFunction(() => document.getElementById('input').classList.contains('secret'));
  await page.waitForTimeout(1500);
  assert.strictEqual(await masked(), maskedBefore + 1, 'sai mã PIN thì trang không tự gửi lại');
  await page.fill('#input', 'skip');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.getElementById('input').classList.contains('secret'));
  // không điền mã PIN thì trang tự chọn bỏ qua
  const skipsBefore = await page.locator('#messages .msg.out .bubble:text-is("skip")').count();
  await page.evaluate(() => historyAuto.set(2, { pin: '', choice: false, until: Date.now() + 60000 }));
  bot('Please enter your Encrypted chat history\nOptions: `restore` (Restore encrypted chat history), `recovery_code` (Restore with recovery code), `skip` (Skip)');
  await page.waitForFunction((n) => [...document.querySelectorAll('#messages .msg.out .bubble')].filter((b) => b.textContent === 'skip').length === n + 1, skipsBefore, { timeout: 10000 });
  await page.click('#btn-accounts');
  await page.waitForSelector('#panel-body .card:has-text("FB 2") input.pin-input[type="password"]');
  await page.fill('#panel-body .card:has-text("FB 2") textarea', '{"c_user":"1","xs":"2","datr":"3"}');
  await page.fill('#panel-body .card:has-text("FB 2") input.pin-input', '12ab');
  await page.click('#panel-body .card:has-text("FB 2") >> text=Đăng nhập bằng cookie');
  await page.waitForSelector('#panel-body .card:has-text("FB 2") .warn:has-text("Mã PIN phải gồm đúng 6 chữ số")');
  await page.fill('#panel-body .card:has-text("FB 2") textarea', '');
  console.log('✓ mã PIN Messenger: trang tự trả lời bot (restore + mã PIN, hoặc skip), mã PIN được che và chỉ gửi một lần; sai định dạng thì không gửi');

  // ---- khôi phục tin mã hóa cho tài khoản đang đăng nhập: phải có mã PIN; tài khoản chưa đăng nhập thì báo rõ
  await page.click('#panel-body .card:has-text("FB 2") >> text=Khôi phục tin mã hóa bằng mã PIN');
  await page.waitForSelector('#panel-body .card:has-text("FB 2") .warn:has-text("Điền mã PIN Messenger 6 số")');
  await page.fill('#panel-body .card:has-text("FB 2") input.pin-input', '135790');
  await page.click('#panel-body .card:has-text("FB 2") >> text=Khôi phục tin mã hóa bằng mã PIN');
  await page.waitForSelector('#panel-body .card:has-text("FB 2") .warn:has-text("chưa đăng nhập")', { timeout: 30000 });
  assert.strictEqual(await page.evaluate(() => historyAuto.has(2)), false, 'không giữ mã PIN khi không dùng được');
  await page.fill('#panel-body .card:has-text("FB 2") input.pin-input', '');
  // ---- trang Tình trạng sao lưu
  await page.click('#btn-backup');
  await page.waitForSelector('#panel-title:text-is("Tình trạng sao lưu")');
  await page.waitForFunction(() => document.querySelectorAll('#panel-body button.backup-row').length >= 10);
  const maiAnh = page.locator('#panel-body button.backup-row:has(.backup-name:text-is("Mai Anh"))');
  assert.ok(Number((await maiAnh.locator('span >> nth=2').textContent()).replace(/\D/g, '')) >= 80, 'ghi đúng số tin đã lưu');
  await page.click('#panel-body >> text=Theo tên');
  await shot(page, 'h2-backup.png');
  await maiAnh.click();
  await page.waitForSelector('#chat-name:text-is("Mai Anh")');
  console.log('✓ khôi phục tin mã hóa đòi mã PIN và báo rõ khi tài khoản chưa đăng nhập; trang Tình trạng sao lưu liệt kê số tin và ngày cũ nhất');

  // ---- chủ tạo nhân viên
  await page.click('#btn-staff');
  await page.waitForSelector('#panel-body .card:has-text("Thêm nhân viên")');
  const addCard = page.locator('#panel-body .card:has-text("Thêm nhân viên")');
  if (await page.locator('#panel-body .card:has-text("Tên đăng nhập: minh")').count()) {
    page.once('dialog', (d) => d.accept());
    await page.click('#panel-body .card:has-text("Tên đăng nhập: minh") >> text=Xóa');
    await page.waitForFunction(() => ![...document.querySelectorAll('#panel-body .card')].some((c) => c.textContent.includes('Tên đăng nhập: minh')));
  }
  await addCard.locator('.field input >> nth=0').fill('Minh');
  await addCard.locator('.field input >> nth=1').fill('minh');
  const staffPass = await addCard.locator('.field input >> nth=2').inputValue();
  assert.ok(staffPass.length >= 16, 'mật khẩu gợi ý sẵn');
  await addCard.locator('.acc-checks label:has-text("FB 1") input').check();
  await addCard.locator('.acc-checks label:has-text("FB 3") input').check();
  await addCard.locator('text=Thêm >> nth=-1').click();
  await page.waitForSelector('#panel-body .ok:has-text("Đã thêm")');
  await page.waitForSelector('#panel-body .card:has-text("Tên đăng nhập: minh")');
  await shot(page, 'h2-staff.png');
  console.log('✓ chủ tạo nhân viên "Minh" (được xem FB 1 và FB 3) ngay trên trang');

  // ---- nhân viên đăng nhập ở trình duyệt khác
  const staff = await open();
  await signIn(staff, 'minh', staffPass);
  const expected = made['1'].length + made['3'].length;
  await staff.waitForFunction((n) => document.querySelectorAll('#list .row').length === n, expected, { timeout: 20000 });
  await staff.waitForTimeout(1500);
  assert.strictEqual(await staff.locator('#list .row').count(), expected);
  assert.deepStrictEqual(await staff.$$eval('#list .row .row-acc', (n) => [...new Set(n.map((x) => x.textContent))].sort()), ['FB 1', 'FB 3']);
  assert.deepStrictEqual(await staff.$$eval('#chips .chip', (n) => n.map((x) => (x.querySelector('span:not(.dot):not(.count)') || x).textContent)), ['Tất cả', 'FB 1', 'FB 3']);
  assert.strictEqual(await staff.locator('#btn-accounts').isVisible(), false);
  assert.strictEqual(await staff.locator('#btn-staff').isVisible(), false);
  assert.strictEqual(await staff.locator('#whoami').textContent(), 'Minh');
  console.log('✓ nhân viên chỉ thấy', expected, 'cuộc trò chuyện của FB 1, FB 3; không có mục 👤 và 👥');

  const row = staff.locator('#list .row:has(.row-acc:text-is("FB 1"))').first();
  const customer = await row.locator('.row-name').textContent();
  await row.click();
  await staff.fill('#input', 'Dạ em chào anh chị, shop còn hàng ạ');
  await staff.keyboard.press('Enter');
  await staff.waitForSelector('.msg.out[data-by="minh"] .bubble:has-text("shop còn hàng ạ")');
  await staff.fill('#input', '!fb logout');
  staff.once('dialog', (d) => { assert.ok(/không được bắt đầu bằng/.test(d.message()), d.message()); d.accept(); });
  await staff.keyboard.press('Enter');
  await staff.waitForFunction(() => document.querySelector('#input').value === '!fb logout');
  await staff.fill('#input', '');
  const foreign = staff.locator('.msg.out[data-by=""]:not(:has(.bubble.gone))').last(); // tin do chủ gõ từ app Facebook
  const dialogs = [];
  const onDialog = (d) => { dialogs.push(d.message()); d.accept(); };
  staff.on('dialog', onDialog);
  await foreign.hover();
  await foreign.locator('.msg-actions button[title="Xem thêm"]').click();
  await staff.click('.float .menu-item:has-text("Thu hồi")');
  for (let i = 0; i < 30 && dialogs.length < 2; i++) await staff.waitForTimeout(200);
  staff.off('dialog', onDialog);
  await shot(staff, 'h2-chat-staff.png');
  console.log('✓ nhân viên trả lời khách', JSON.stringify(customer), '; lệnh điều khiển cầu nối bị từ chối');
  assert.ok(dialogs.some((m) => /chỉ thu hồi được tin do chính mình gửi/.test(m)), 'nhân viên thu hồi tin người khác phải bị từ chối: ' + JSON.stringify(dialogs));
  console.log('✓ nhân viên không thu hồi được tin của người khác');

  // ---- chủ thấy ai đã trả lời
  await page.waitForSelector(`#list .row:has(.row-acc:text-is("FB 1")):has(.row-name:text-is("${customer}")) .row-snippet:has-text("Minh: Dạ em chào")`, { timeout: 15000 });
  await page.click(`#list .row:has(.row-acc:text-is("FB 1")):has(.row-name:text-is("${customer}"))`);
  await page.waitForSelector('.msg.out:has(.msg-sender:text-is("Minh")) .bubble:has-text("shop còn hàng ạ")');
  await shot(page, 'h2-chat.png');
  console.log('✓ chủ thấy tin đó ghi người gửi là "Minh" (trong danh sách và trong khung chat)');

  // ---- chủ thu quyền: nhân viên bị đưa về trang đăng nhập
  await page.click('#btn-staff');
  const card = page.locator('#panel-body .card:has-text("Tên đăng nhập: minh")');
  await card.locator('.acc-checks label:has-text("FB 1") input').uncheck();
  await card.locator('text=Lưu quyền').click();
  await page.waitForSelector('#panel-body .ok:has-text("Đã lưu quyền")');
  await staff.waitForSelector('#login-form', { state: 'visible', timeout: 45000 });
  await signIn(staff, 'minh', staffPass);
  await staff.waitForFunction((n) => document.querySelectorAll('#list .row').length === n, made['3'].length, { timeout: 20000 });
  assert.deepStrictEqual(await staff.$$eval('#list .row .row-acc', (n) => [...new Set(n.map((x) => x.textContent))]), ['FB 3']);
  console.log('✓ chủ bỏ quyền FB 1: nhân viên bị đăng xuất, đăng nhập lại chỉ còn FB 3');

  // ---- cài đặt
  await page.click('#btn-settings');
  await page.selectOption('#panel-body select', 'sakura');
  await page.fill('#panel-body textarea', '.row-acc { border: 1px solid currentColor; }');
  await page.click('text=Áp dụng CSS');
  assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.theme), 'sakura');
  await shot(page, 'h2-settings.png');
  await page.selectOption('#panel-body select', 'dark');
  await page.click('#panel-body >> text=Đăng xuất');
  await page.waitForSelector('#login-form', { state: 'visible' });
  console.log('✓ đổi bộ màu, CSS riêng, đăng xuất');
  assert.deepStrictEqual(errors, [], 'không có lỗi JavaScript');
  console.log('\nGIAO DIỆN HƯỚNG 2: TẤT CẢ BƯỚC KIỂM TRA ĐỀU ĐẠT');
  await browser.close();
})().catch((err) => { console.error('THẤT BẠI:', err); process.exit(1); });
