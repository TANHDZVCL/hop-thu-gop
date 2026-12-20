# Hộp Thư Gộp — Hướng 2 (trang web chat tự viết, chạy được trên VPS)

Gộp Messenger của nhiều tài khoản Facebook **cá nhân** vào **một trang web chat do mình tự viết**:

- tin nhắn được lưu trên máy chủ của bạn (máy tính hoặc VPS) và chuyển về trang chat ngay khi có;
- mỗi tài khoản Facebook đi qua **một proxy riêng**;
- **chủ** và **nhân viên** đăng nhập bằng tài khoản riêng; nhân viên chỉ thấy những tài khoản Facebook được cấp;
- mỗi tin gửi đi ghi rõ **ai đã gửi** (khách không thấy dòng này).

```
Facebook 1 ── proxy 1 ── cầu nối 1 ┐
Facebook 2 ── proxy 2 ── cầu nối 2 ├── máy chủ lưu tin ── cổng (đăng nhập, phân quyền) ── trang chat
Facebook 3 ── proxy 3 ── cầu nối 3 ┘                                                      (chủ, nhân viên)
```

"Cầu nối" là phần mềm mã nguồn mở [mautrix-meta](https://github.com/mautrix/meta): nó đăng nhập vào Messenger thay bạn.
Gói dựng cầu nối ngay trên máy bạn từ mã nguồn chính thức kèm hai bản vá nhỏ (xem "Bản vá web.facebook.com" và "Tin nhắn cũ và sao lưu nền").

> **Đọc trước khi dùng.** Các phần mềm như Pancake nối với **Trang (Page)** qua cổng chính thức của Facebook.
> Tài khoản cá nhân không có cổng chính thức nào như vậy, nên cầu nối dùng giao thức **không chính thức** của Messenger.
> Facebook có thể bắt xác minh (checkpoint) hoặc khóa tài khoản dùng cách này. Hãy thử với một tài khoản phụ trước.
> Cuối file ghi rõ những gì chưa được thử với tài khoản thật.

## Cần có

- **Docker**: Docker Desktop trên Windows/Mac, hoặc Docker Engine trên VPS Linux.
- Khoảng 1,5 GB RAM trống và vài GB ổ đĩa (ảnh, tệp của khách được lưu lại trên máy chủ).
- App **Hộp Thư Gộp bản 1.2** (Hướng 1) trên máy tính của bạn, để đăng nhập Facebook và lấy cookie cho cầu nối.
- Nếu chạy như trang web trên VPS: một **tên miền** (hoặc tên miền con) trỏ về VPS.

## Ba file bạn sửa

| File | Nội dung |
|---|---|
| `accounts.txt` | Mỗi dòng một tài khoản Facebook: `số \| tên hiển thị \| proxy` |
| `site.txt` | `domain`: tên miền của trang chat khi chạy trên VPS (để trống nếu chỉ dùng trên chính máy này). `history`: số tin nhắn cũ tải về lúc đăng nhập. `backup`: bật/tắt sao lưu nền toàn bộ tin cũ (xem "Tin nhắn cũ và sao lưu nền"). |
| `web/custom.css` | CSS riêng của bạn (xem "Tùy chỉnh giao diện") |

Ví dụ `accounts.txt`:

```
1 | Shop chính | 203.0.113.10:8000:user1:pass1
2 | Cá nhân    | socks5://user2:pass2@203.0.113.20:1080
3 | FB 3       |
```

- Proxy ghi theo kiểu `host:port`, `host:port:user:pass`, `user:pass@host:port`; thêm `socks5://` ở đầu nếu là SOCKS5.
- Để trống proxy thì cầu nối dùng IP của máy chạy Docker. **Trên VPS nên luôn đặt proxy**: IP của VPS là IP trung tâm dữ liệu,
  Facebook dễ nghi ngờ hơn IP nhà.
- **Số** là mã cố định của tài khoản. Đừng đổi số của tài khoản đã đăng nhập (tên và proxy thì đổi được).

Mỗi lần sửa `accounts.txt` hoặc `site.txt` thì chạy lại file khởi động.

## Cách 1 — Chạy trên VPS như một trang web

1. Thuê VPS Ubuntu (22.04 hoặc 24.04, từ 2 GB RAM). Ở nơi quản lý tên miền, tạo bản ghi **A** (ví dụ `chat`) trỏ về IP của VPS.
   Mở cổng **80** và **443** trên tường lửa của VPS.
2. Đăng nhập VPS bằng SSH và cài Docker:

   ```bash
   curl -fsSL https://get.docker.com | sh
   ```

3. Từ máy tính của bạn, chép gói lên VPS (đổi `IP-VPS`):

   ```bash
   scp hop-thu-gop-h2.zip root@IP-VPS:/root/
   ```

4. Trên VPS, giải nén:

   ```bash
   apt install -y unzip && unzip hop-thu-gop-h2.zip && cd hop-thu-gop-h2
   ```

5. Sửa `accounts.txt` (tài khoản + proxy) và `site.txt` (dòng `domain = chat.tenmien.com`), ví dụ bằng `nano accounts.txt`.
6. Khởi động:

   ```bash
   sh start.sh
   ```

   Lần đầu phải tải các thành phần về và dựng cầu nối (5–15 phút). Cuối cùng màn hình in **tên đăng nhập và mật khẩu lần đầu của chủ**.
7. Mở `https://chat.tenmien.com`, đăng nhập bằng tài khoản chủ, vào **⚙** đổi mật khẩu ngay.

Chứng chỉ HTTPS được xin và gia hạn tự động (Let's Encrypt). Nếu trang chưa mở được, kiểm tra tên miền đã trỏ đúng IP
và cổng 80, 443 đã mở, rồi xem `docker compose logs caddy`.

Chưa có tên miền thì để trống `site.txt`: trang chỉ mở trên chính VPS. Khi đó dùng đường hầm SSH từ máy bạn rồi mở
http://localhost:8765:

```bash
ssh -L 8765:127.0.0.1:8765 root@IP-VPS
```

## Cách 2 — Chạy trên máy tính của bạn

1. Cài Docker Desktop, mở lên, chờ báo "Engine running".
2. Giải nén gói vào một chỗ cố định, sửa `accounts.txt`.
3. Windows: bấm đúp `start.bat`. Linux/Mac: `sh start.sh`.
4. Lần đầu mất 5–15 phút vì phải tải về và dựng cầu nối. Cửa sổ lệnh in tài khoản chủ lần đầu; trang chat mở ở http://localhost:8765.

Dừng tất cả bằng `stop.bat` (hoặc `docker compose stop`).

## Đăng nhập từng tài khoản Facebook (chỉ chủ)

Cầu nối không nhận mật khẩu Facebook. Nó cần **cookie** của một phiên đã đăng nhập, và phiên đó phải được tạo qua
**đúng proxy** mà cầu nối sẽ dùng, để Facebook luôn thấy tài khoản ở một IP.

Với mỗi tài khoản:

1. Trên máy tính, mở app Hộp Thư Gộp (Hướng 1, bản 1.2). Vào **⚙ Cài đặt → Tài khoản**, dán **cùng proxy** đã ghi trong
   `accounts.txt`, bấm **Lưu proxy**, rồi **Kiểm tra IP**.
2. Đăng nhập Facebook trong app như bình thường (kể cả mã 2 lớp).
3. Bấm **Sao chép cookie** (cookie nằm trong bộ nhớ tạm 90 giây rồi tự xóa).
4. Mở trang chat, bấm nút **Tài khoản & cầu nối** (hình một người, cạnh chữ "Đoạn chat"), dán vào ô của tài khoản có cùng số.
5. Nếu muốn có **tin nhắn cũ của các cuộc trò chuyện mã hóa đầu cuối**, điền thêm **mã PIN Messenger** (6 số) vào ô ngay dưới
   (xem "Tin nhắn cũ và sao lưu nền"). Không cần thì để trống.
6. Bấm **Đăng nhập bằng cookie**. Trang tự trả lời các câu hỏi của bot; khi bot báo đăng nhập thành công, các cuộc trò chuyện
   lần lượt xuất hiện ở danh sách bên trái.

Sau khi lấy cookie:

- **Đừng bấm "Đăng xuất"** trên Facebook trong app Hướng 1 — cookie sẽ mất hiệu lực. Chỉ cần đóng app.
- Cookie cho toàn quyền vào tài khoản. Chỉ dán vào trang **Tài khoản & cầu nối**, và chỉ khi trang đang mở bằng
  `https://` (hoặc `localhost`). Cầu nối xóa tin nhắn chứa cookie ngay sau khi đọc.

## Bản vá web.facebook.com

Với một số nhà mạng (thường gặp ở Việt Nam), Facebook chuyển `www.facebook.com` sang `web.facebook.com`.
Cầu nối bản chính thức đánh rơi cookie khi đi theo lần chuyển đó, nên Facebook coi như chưa đăng nhập và bot báo
**"Login failed: Got logged out immediately"**. Nhật ký cầu nối khi đó có dòng
`redirected to https://web.facebook.com/login.php…`.

Thư mục `bridge/` chứa bản vá cho việc này (`web-host.patch`, khoảng 70 dòng mã cộng một bài thử): cầu nối giữ cookie
khi Facebook chuyển hướng trong nội bộ `facebook.com`, và từ đó dùng `web.facebook.com` cho mọi yêu cầu, giống trình duyệt.
Cookie không bao giờ được gửi theo một lần chuyển hướng ra ngoài `facebook.com`.

- `bridge/Dockerfile` lấy mã nguồn chính thức ở một phiên bản cố định, áp bản vá, chạy bài thử rồi dựng.
- Các tệp `bridge/*.patch` là thay đổi đối với mã nguồn của mautrix-meta (giấy phép AGPL-3.0) và được phát hành theo cùng giấy phép đó.
- Muốn cập nhật cầu nối: đổi mã phiên bản `BRIDGE_COMMIT` trong `bridge/Dockerfile` rồi chạy lại file khởi động.
  Nếu bản vá không còn khớp với mã mới, bước dựng sẽ báo lỗi và cầu nối cũ vẫn chạy.

## Tin nhắn cũ và sao lưu nền

Có hai lớp, chạy nối tiếp nhau:

**1. Lúc đăng nhập** — mỗi cuộc trò chuyện xuất hiện kèm `history` tin gần nhất (`site.txt`, mặc định 200). Các cuộc trò chuyện
lần lượt xin lịch sử từ Facebook (4 cuộc một lúc); cuộc nào chờ quá 3 phút thì tạm chỉ có vài tin cuối.

**2. Sao lưu nền** (`backup = on` trong `site.txt`, mặc định bật) — sau đó cầu nối tự lấy thêm tin cũ hơn, khoảng 100 tin mỗi
20 giây, lần lượt cho từng cuộc trò chuyện, chạy ngầm cho tới khi hết lịch sử. Áp dụng cho cả các cuộc đã có sẵn từ trước,
không cần cài lại hay dán lại cookie.

- Tốc độ có chủ đích là chậm: khoảng 18.000 tin mỗi giờ cho mỗi tài khoản. Tài khoản nhiều tin mất vài giờ đến vài ngày;
  máy phải bật trong lúc đó. Tắt máy thì lần bật sau chạy tiếp.
- **Kéo toàn bộ lịch sử là hành vi Facebook dễ để ý hơn dùng bình thường**, dù đã giãn chậm. Muốn dừng: đặt `backup = off`
  rồi chạy lại file khởi động.
- Xem tiến độ: thanh báo phía trên danh sách đoạn chat, và trang **Sao lưu** (chữ "Sao lưu" ở góc dưới bên trái) liệt kê mỗi
  cuộc trò chuyện đã lưu bao nhiêu tin, lùi về tới ngày nào. Bảng thông tin của từng cuộc cũng ghi "Đã lưu N tin · cũ nhất …".
- Trang không biết bên Facebook có tổng cộng bao nhiêu tin. "Đủ hay chưa" phải so ngày cũ nhất ở đây với Messenger; khi
  không còn tin cũ nào về trong 5 phút, thanh báo đổi thành "Đã tải xong".

**Cuộc trò chuyện mã hóa đầu cuối** — tin cũ nằm trong kho mã hóa của Messenger, chỉ mở được bằng **mã PIN "lưu trữ bảo mật"**
(6 số) bạn đã đặt trong Messenger.

- Tài khoản mới: điền mã PIN vào ô ngay dưới ô cookie **trước khi** bấm "Đăng nhập bằng cookie".
- Tài khoản đang đăng nhập sẵn: điền mã PIN vào ô đó rồi bấm **Khôi phục tin mã hóa bằng mã PIN**. Không cần đăng nhập lại.
- Trang tự trả lời bot (chọn khôi phục, gửi mã PIN). Mã PIN không được lưu: nó được che trên màn hình, chỉ gửi một lần, và
  cầu nối xóa tin nhắn chứa mã PIN ngay sau khi đọc.
- **Messenger chỉ cho nhập sai mã PIN vài lần rồi khóa việc khôi phục.** Không nhớ chắc thì để trống. Nếu bot báo sai mã PIN,
  trang không tự gửi lại; bạn tự gõ lại trong phòng điều khiển (ô nhập được che), hoặc gõ `skip` để bỏ qua.
- Không có mã PIN thì các cuộc mã hóa chỉ có tin từ lúc đăng nhập trở đi.

**Vì sao cần cổng xếp lại tin** — máy chủ lưu tin (Matrix) chỉ biết nối tin mới vào cuối, không chèn được lịch sử vào giữa.
Khi sao lưu nền chạy, tin cũ vì thế tới SAU tin mới. Cổng (`gateway/server.js`) giữ một chỉ mục theo thời gian cho từng cuộc
trò chuyện và trả lời trang chat theo giờ thật của tin: tin mới nhất, thứ tự hiển thị, "chưa đọc", và việc lùi về quá khứ.
Chỉ mục nằm trong bộ nhớ và được dựng lại mỗi lần cổng khởi động (đọc lại từ máy chủ lưu tin trên chính máy bạn).

**Các thay đổi đối với cầu nối** (`bridge/`): `history.patch` cho các cuộc trò chuyện xếp hàng xin lịch sử, chờ câu trả lời
(bản chính thức bỏ cuộc sau 5 giây), giữ phần đã tải nếu hết giờ, và chờ bước mã PIN. Ngoài ra `bridge/Dockerfile` bỏ một
phép kiểm tra trong thư viện của cầu nối: bản chính thức từ chối bật hàng đợi sao lưu nền trên máy chủ không chèn được lịch
sử — gói này bật được vì đã có cổng xếp lại tin.

## Nhân viên và phân quyền

Chủ bấm nút **Nhân viên** (hình hai người, cạnh chữ "Đoạn chat") để:

- **Thêm nhân viên**: tên hiển thị, tên đăng nhập, mật khẩu (có sẵn mật khẩu ngẫu nhiên), đánh dấu những tài khoản Facebook
  người đó được xem.
- **Lưu quyền / Đặt lại mật khẩu / Khóa / Xóa** từng người. Đổi quyền, đổi mật khẩu hay khóa thì người đó bị đăng xuất ngay.

Nhân viên:

- chỉ thấy và trả lời được cuộc trò chuyện của những tài khoản được cấp — việc chặn nằm ở máy chủ, không phải chỉ ẩn trên giao diện;
- không có nút Tài khoản & cầu nối và nút Nhân viên; không thấy cookie, proxy, phòng điều khiển cầu nối;
- không gửi được tin bắt đầu bằng `!fb` (đó là lệnh điều khiển cầu nối, ví dụ đăng xuất tài khoản Facebook);
- tự đổi mật khẩu của mình trong **⚙**.

**Ai đã nhắn:** phía trên mỗi tin gửi đi có tên người gửi ("Bạn", "Lan", "Minh"…); danh sách bên trái cũng ghi
"Lan: …". Tin gửi thẳng từ Facebook/điện thoại (không qua trang này) ghi "Gửi từ Facebook". Khách chỉ thấy tin đến từ
Facebook của bạn, không thấy tên nhân viên.

Cần biết:

- Dấu "chưa đọc" là chung cho cả nhóm: một người mở cuộc trò chuyện thì với mọi người nó thành đã đọc.
- Nhân viên được cấp tài khoản nào thì đọc được toàn bộ lịch sử của tài khoản đó.
- Sai mật khẩu 5 lần liên tiếp thì bị chặn đăng nhập 15 phút.
- Quên mật khẩu chủ: chạy hai lệnh sau trong thư mục gói, màn hình in mật khẩu mới.

  ```bash
  docker compose exec gateway node /app/server.js reset-owner
  ```

  ```bash
  docker compose restart gateway
  ```

## Dùng trang chat

Bố cục ba cột giống Messenger: danh sách đoạn chat, cuộc trò chuyện, và bảng thông tin (nút ⓘ để đóng/mở).

- **Danh sách:** gộp mọi tài khoản, xếp theo tin mới nhất; chấm màu ở ảnh đại diện và nhãn `FB 1`… cho biết cuộc trò chuyện
  thuộc tài khoản nào. Lọc theo tài khoản, tab **Tất cả / Chưa đọc / Nhóm / Lưu trữ**, ô tìm kiếm (gõ không dấu cũng ra).
- **Trình đơn "⋯" trên từng đoạn chat** (rê chuột vào dòng): Đánh dấu là chưa đọc / đã đọc, Tắt / Bật thông báo, Xem trang cá nhân,
  Mở trên Messenger, Lưu trữ / Bỏ lưu trữ, **Chọn đoạn chat** (chọn nhiều rồi làm một lượt). "Chưa đọc" và "Lưu trữ" được lưu
  trên máy chủ của bạn nên mọi thiết bị và nhân viên thấy giống nhau; chúng **không đổi gì bên Facebook**. Cuộc trò chuyện đang
  lưu trữ tự quay lại danh sách khi có tin mới. "Tắt thông báo" là của riêng từng trình duyệt.
- **Thanh báo tải tin nhắn cũ** (phía trên danh sách): "Đang tải tin nhắn cũ…" kèm số tin và số cuộc trò chuyện đã về theo từng
  tài khoản; đổi thành "Đã tải xong" khi không còn tin cũ nào về trong 5 phút. Đây là suy đoán theo dòng tin đang về: cầu nối
  không báo "đã xong" một cách chắc chắn, nên nếu Facebook ngừng trả lời giữa chừng thì thanh vẫn báo xong. Số liệu tính từ lúc
  cổng khởi động lần gần nhất.
- **Gửi:** chữ, biểu tượng cảm xúc, nút 👍, ảnh / video / tệp (nút ảnh, dán ảnh, hoặc **kéo thả** tệp vào khung chat).
  Kéo thả một liên kết vào khung chat thì liên kết vào ô nhập. Trả lời ở cuộc nào thì tin đi bằng đúng tài khoản của cuộc đó.
- **Trên từng tin (rê chuột vào):** bày tỏ cảm xúc, **trả lời** (có trích dẫn), **thu hồi** tin mình gửi, sao chép, tải tệp về.
- **Trạng thái:** "đang nhập…", "Đã xem", tin đã sửa, tin đã thu hồi. Cuộn lên đầu thì tự tải tin cũ hơn.
- **Nhóm — ai đã xem:** ảnh nhỏ của từng người nằm dưới tin cuối cùng họ đã xem; bấm vào đó (hoặc mục **Ai đã xem?** trong trình
  đơn của tin) để ra hai danh sách Đã xem / Chưa xem. Trang chỉ biết những gì Facebook báo về qua cầu nối.
- **Tìm trong cuộc trò chuyện:** nút kính lúp ở đầu khung chat; nút "Tìm thêm trong tin cũ" tải thêm lịch sử để tìm tiếp.
- **Bảng thông tin:** tên là liên kết tới trang cá nhân Facebook (bấm để mở, hoặc kéo thả sang ô chat / tab khác), nút
  Trang cá nhân, Tắt thông báo, Tìm kiếm; mục **File phương tiện / File / Liên kết** của cuộc trò chuyện; công tắc Thông báo đã đọc.
- **Cài đặt (bánh răng):** tài khoản của tôi (đổi mật khẩu, đăng xuất), bộ màu, màu nhấn (màu bong bóng tin gửi đi), cỡ chữ,
  ô **CSS riêng**, công tắc báo đã xem, báo đang nhập, thông báo. Các cài đặt giao diện lưu riêng trên từng trình duyệt.
- Trong phòng điều khiển, câu trả lời của bot cầu nối được dịch sang tiếng Việt.
- **Chưa có:** gọi thoại/video, trạng thái "đang hoạt động", ghi âm tin thoại, kho nhãn dán và GIF, sửa tin đã gửi,
  chặn / hạn chế / báo cáo. Các việc đó vẫn làm trên Facebook.

## Tùy chỉnh giao diện

Cả giao diện nằm trong thư mục `web/`, sửa xong chỉ cần tải lại trang (F5):

| File | Nội dung |
|---|---|
| `web/custom.css` | CSS riêng của bạn, áp dụng cho mọi người dùng. |
| `web/style.css` | Toàn bộ kiểu dáng gốc; các màu là biến `--…` ở đầu file. |
| `web/index.html`, `web/app.js` | Bố cục và chức năng. |

## Bảo mật — cách gói này được dựng

- Trình duyệt chỉ nói chuyện với **cổng** (`gateway/server.js`). Máy chủ lưu tin và các cầu nối không mở cổng nào ra ngoài.
- Cổng chỉ chuyển tiếp một danh sách lệnh cố định (đồng bộ, đọc tin, danh sách thành viên, gửi tin, thả cảm xúc, thu hồi, báo đã xem,
  báo đang nhập, tải tệp); mọi lệnh khác bị từ chối. Nhân viên chỉ thu hồi được tin do chính mình gửi, và chỉ đặt được cờ
  chưa đọc / lưu trữ cho cuộc trò chuyện của tài khoản mình được cấp.
- Mật khẩu người dùng được băm (scrypt) trước khi lưu. Mật khẩu chủ lần đầu nằm trong `data/gateway/mat-khau-chu.txt`
  và tự xóa khi chủ đổi mật khẩu.
- Chạy với tên miền thì mọi kết nối là HTTPS. Không có tên miền thì cổng 8765 chỉ mở cho chính máy đó.
- **Đừng tự mở cổng 8765 ra internet** (không có HTTPS: mật khẩu và cookie sẽ đi dạng chữ thường).
- Mật khẩu proxy nằm dạng chữ thường trong `accounts.txt` và `data/`. Ai vào được VPS (SSH) là đọc được mọi thứ:
  hãy dùng mật khẩu SSH mạnh hoặc khóa SSH.

## Dữ liệu nằm ở đâu

- `data/` (tự sinh): cấu hình, khóa nội bộ, danh sách người dùng (`data/gateway/users.json`).
- Tin nhắn, ảnh, tệp và phiên đăng nhập của cầu nối nằm trong các volume của Docker (`hop-thu-gop-h2_…`). Mỗi lần cài mới
  có volume riêng, tên kết thúc bằng mã cài ghi trong `data/state.json`.
- **Cập nhật bằng một lần bấm:** bấm đúp `cap-nhat.bat` (Linux/VPS: `./cap-nhat.sh`). Nó tải bản mới nhất từ kho ghi trong
  `setup/kho.txt` (qua HTTPS từ github.com), chép đè lên chính thư mục này rồi khởi động lại. `data/`, `accounts.txt`, `site.txt`,
  `web/custom.css` không bị đụng tới, nên mật khẩu, nhân viên, tin nhắn và đăng nhập Facebook giữ nguyên. Số phiên bản nằm trong
  `PHIEN-BAN.txt`. Bộ cập nhật chỉ chạy khi bạn bấm; gói không tự cập nhật ngầm.
- **Cập nhật bằng file zip (không phải dán lại cookie):** giải nén bản mới ra một thư mục **cạnh thư mục bản cũ** (ví dụ cùng nằm trong
  `Downloads`) rồi chạy `start.bat` / `./start.sh`. Lần chạy đầu, bản mới tự tìm bản cài cũ được dùng gần đây nhất ở gần đó
  (thư mục có tên chứa `hop-thu-gop`), chép `data/`, `accounts.txt`, `site.txt`, `web/custom.css` sang, và dùng tiếp đúng dữ liệu
  cũ: mật khẩu, nhân viên, tin nhắn, phiên đăng nhập Facebook đều giữ nguyên. Cửa sổ khởi động in dòng
  "Lấy dữ liệu và cài đặt từ bản cài cũ: …" khi việc này xảy ra. Sau đó chỉ dùng thư mục mới.
- **Cài mới hoàn toàn** (để tải lại tin nhắn cũ theo cài đặt mới, hoặc làm lại từ đầu): chạy `cai-moi.bat` / `./cai-moi.sh`.
  Phải đăng nhập bằng mật khẩu chủ mới và dán lại cookie. Dữ liệu cũ không bị xóa: `data/` được đổi tên thành `data-cu-…`,
  tin nhắn cũ vẫn nằm trong volume cũ.
- Chuyển từ máy tính sang VPS: cách chắc nhất là cài mới trên VPS rồi đăng nhập lại từng tài khoản bằng cookie.
- Xóa sạch để làm lại: `docker compose down -v` rồi xóa `data/`.
- Cập nhật cầu nối khi Facebook đổi giao thức: xem mục "Bản vá web.facebook.com".

## Khi gặp trục trặc

| Hiện tượng | Cách xem |
|---|---|
| Trang báo "Mất kết nối máy chủ" | `docker compose ps` — mọi thành phần phải ở trạng thái running |
| Trang `https://…` không mở | Tên miền chưa trỏ đúng / chưa mở cổng 80, 443. Xem `docker compose logs caddy` |
| Dán cookie xong bot không trả lời | `docker compose logs --tail 50 bridge1` (đổi số theo tài khoản) |
| Trang chat báo "Máy chủ nội bộ chưa sẵn sàng" mãi không hết, hoặc `start` dừng với "dữ liệu Docker đang có thuộc về một lần cài khác" | Thư mục này là bản cài mới nhưng Docker còn giữ dữ liệu của bản cài cũ (mật khẩu nội bộ không khớp). Giữ dữ liệu cũ: chép thư mục `data` của thư mục cài cũ đè vào đây rồi chạy lại `start`. Cài lại từ đầu (mất tin nhắn và đăng nhập Facebook đã lưu): `docker compose -p hop-thu-gop-h2 down -v` rồi chạy lại `start`. Xem nguyên nhân: `docker logs --tail 20 hop-thu-gop-h2-gateway-1` |
| Bot báo "Got logged out immediately" | Xem nhật ký: `docker logs --tail 60 hop-thu-gop-h2-bridge1-1`. Có `web.facebook.com/login.php` thì gói này đã vá (mục "Bản vá web.facebook.com"); nếu vẫn bị, cookie đã hết hiệu lực — lấy cookie mới |
| Bot báo lỗi kết nối / "Bad Gateway" | Proxy của tài khoản đó hỏng hoặc sai mật khẩu. Sửa `accounts.txt`, chạy lại file khởi động |
| Ai đăng nhập, lúc nào | `docker compose logs gateway` |

## Đã kiểm tra gì, chưa kiểm tra gì

Đã chạy thử trong môi trường thử nghiệm, **không có tài khoản Facebook thật** (các bài thử nằm trong `test/`):

- File khởi động dựng cả cụm từ đầu và in tài khoản chủ lần đầu; cài mới ở thư mục khác trong khi bản cũ còn chạy không dùng
  nhầm dữ liệu của bản cũ; chép đè lên bản cũ thì giữ nguyên dữ liệu.
- Chỉ mục theo thời gian của cổng: tin cũ về sau tin mới (kể cả 230 tin dồn về một lúc) vẫn được xếp đúng, không sót, không
  trùng; tin mới nhất, dòng xem trước và "chưa đọc" không bị tin cũ làm sai; khởi động lại cổng thì chỉ mục dựng lại đủ.
- Cổng (`test/gateway-test.js`): chưa đăng nhập thì không đọc được gì; nhân viên chỉ thấy cuộc trò chuyện của tài khoản được cấp;
  bị chặn ở mọi lệnh khác, kể cả khi gọi thẳng vào máy chủ bằng đường dẫn lắt léo; tin và cảm xúc được ghi đúng tên người gửi,
  không giả mạo được; lệnh `!fb` bị chặn; nhân viên chỉ thu hồi được tin của mình; đổi quyền/khóa/đổi mật khẩu thu hồi phiên cũ;
  khóa tạm sau 5 lần sai mật khẩu.
- Trang chat trên trình duyệt (`test/ui-test.js`) với cuộc trò chuyện giả lập: đăng nhập, danh sách gộp, các tab, gửi/nhận, ảnh,
  trả lời có trích dẫn, thả/bỏ cảm xúc, thu hồi, "Đã xem", "đang nhập…", tự tải tin cũ khi cuộn, tìm trong cuộc trò chuyện,
  kéo thả liên kết, bảng thông tin (trang cá nhân, ảnh/video, tệp, liên kết, tắt thông báo), nhóm và "ai đã xem", trình đơn của
  đoạn chat (chưa đọc, lưu trữ, chọn nhiều), thanh báo tải tin nhắn cũ, luồng mã PIN Messenger
  (trang tự trả lời bot, mã PIN được che và chỉ gửi một lần), chủ tạo nhân viên,
  nhân viên trả lời, chủ thấy tên người gửi, thu quyền.
- Chế độ tên miền: HTTPS, tự chuyển từ http sang https, đăng nhập và đồng bộ qua HTTPS — thử bằng **chứng chỉ tự cấp tại chỗ**.
- Cầu nối có proxy thì kết nối tới facebook.com đi qua proxy; proxy lỗi thì không đi thẳng. Bot cầu nối nhận lệnh qua cổng.
- Bản vá web.facebook.com: bài thử dùng một máy chủ giả lập đúng kiểu chuyển hướng của Facebook — không vá thì rơi về trang
  đăng nhập, có vá thì giữ được phiên; cookie không rò ra trang khác.
- Hai bản vá áp được lên mã nguồn gốc ở phiên bản đã ghim, mã đã vá dựng được, và cầu nối đã vá chạy được với cả cụm.

Đã thấy chạy trên máy thật của người dùng (Windows, Docker Desktop, bản v3):

- Bước dựng cầu nối bằng `bridge/Dockerfile` trong Docker.
- Đăng nhập một tài khoản Facebook thật bằng cookie với bản vá web.facebook.com: các cuộc trò chuyện thật hiện ra trong trang chat.

Chưa kiểm tra được:

- Các tính năng mới **với Messenger thật**: thả cảm xúc, trả lời, thu hồi, báo đang nhập, "Đã xem", ai đã xem trong nhóm
  (mới thử với cuộc trò chuyện giả lập; phía cầu nối các tính năng này là của bản chính thức).
- Cơ chế tự lấy dữ liệu của bản cài cũ khi cập nhật **trên Windows** (`start.bat`): mới thử phần tương ứng trên Linux.
- **Việc tải tin nhắn cũ với Facebook thật**: phần xếp hàng / chờ câu trả lời (`bridge/history.patch`), khôi phục kho mã hóa bằng
  mã PIN, và **sao lưu nền** (hàng đợi tải ngược của cầu nối trên máy chủ thường — cách dùng mà bản chính thức không hỗ trợ).
  Mã dựng được, cầu nối khởi động được với hàng đợi bật, và phần cổng xếp lại tin đã thử kỹ với tin cũ giả lập; nhưng chưa có
  lần tải lịch sử thật nào từ Facebook chạy qua.
- Phản ứng của Facebook về lâu dài với cách dùng này.
- Chạy trên một VPS thật với tên miền thật (việc xin chứng chỉ Let's Encrypt chưa được thử).
- Proxy thật của bạn.
- Nhiều nhân viên dùng cùng lúc với lượng tin lớn.
