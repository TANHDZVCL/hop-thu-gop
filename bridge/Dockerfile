# Cầu nối mautrix-meta (mã nguồn chính thức, https://github.com/mautrix/meta) dựng kèm hai bản vá nhỏ: web-host.patch và history.patch.
#
# Vì sao cần vá: với một số nhà mạng, Facebook chuyển www.facebook.com sang web.facebook.com.
# Bản chính thức đánh rơi cookie khi đi theo lần chuyển đó, nên báo "Got logged out immediately".
# Bản vá giữ cookie khi chuyển hướng trong nội bộ facebook.com và dùng web.facebook.com từ đó về sau,
# giống như trình duyệt vẫn làm. Phần còn lại giống hệt Dockerfile chính thức.
FROM golang:1-alpine3.25 AS builder

RUN apk add --no-cache git ca-certificates build-base su-exec olm-dev

# Phiên bản mã nguồn mà bản vá đã được thử. Muốn cập nhật cầu nối thì đổi mã này (bản vá có thể cần chỉnh theo).
ARG BRIDGE_COMMIT=3fd0a309bb8999230d7d351b83f29037ec34276a
WORKDIR /build
RUN git init -q . \
 && git remote add origin https://github.com/mautrix/meta.git \
 && git fetch -q --depth 1 origin "$BRIDGE_COMMIT" \
 && git checkout -q FETCH_HEAD
# history.patch (tin nhắn cũ):
#  - các cuộc trò chuyện lần lượt xin lịch sử thay vì xin dồn dập cùng lúc ngay sau khi đăng nhập;
#  - chờ Facebook trả lời (bản chính thức bỏ cuộc sau 5 giây), chờ tiếp chừng nào các trang còn đang về,
#    và giữ phần đã tải nếu hết giờ chờ;
#  - cuộc trò chuyện mã hóa đầu cuối chờ bạn nhập mã PIN (tối đa 5 phút) rồi mới tải tin cũ từ kho mã hóa.
COPY web-host.patch history.patch /tmp/
# Sao lưu nền: thư viện của cầu nối (mautrix-go) từ chối khởi động khi bật hàng đợi tải ngược lịch sử mà máy chủ Matrix
# không hỗ trợ chèn lịch sử. Gói này tự xếp tin theo thời gian ở cổng (gateway), nên bỏ đúng một phép kiểm tra đó.
# Lệnh grep bảo đảm dòng cần sửa còn đúng như đã thử; không khớp thì dừng dựng thay vì dựng ra bản sai.
RUN git apply /tmp/web-host.patch /tmp/history.patch \
 && go mod vendor \
 && sed -i 's/br.Config.Backfill.Queue.AnyEnabled() \&\& !br.SpecVersions.Supports(mautrix.BeeperFeatureBatchSending)/false/' vendor/maunium.net/go/mautrix/bridgev2/matrix/connector.go \
 && grep -q '} else if false {' vendor/maunium.net/go/mautrix/bridgev2/matrix/connector.go \
 && go test ./pkg/messagix/endpoints/ \
 && ./build-fb.sh

FROM alpine:3.25

ENV UID=1337 \
    GID=1337

RUN apk add --no-cache ffmpeg su-exec ca-certificates olm bash jq yq-go curl

COPY --from=builder /build/mautrix-meta /usr/bin/mautrix-meta
COPY --from=builder /build/docker-run.sh /docker-run.sh
VOLUME /data

CMD ["/docker-run.sh"]
