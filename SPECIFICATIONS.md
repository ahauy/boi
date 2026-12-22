---
spec_version: 1.2.0
updated_at: 2026-12-22
---
# PalmSight — Đặc tả yêu cầu

Đặc tả này được dựng ngược từ code [reverse-engineered from code] tại commit `ffebd10` cùng thay đổi chưa commit ở `mobile-2/src/ads/revenue.ts`; bản 1.1.0 cập nhật theo các bản sửa CR-001 đến CR-004, lỗi `aspects` (R-72) và khoá nút (R-135) trên working tree chưa commit (số dòng trỏ theo working tree); bản 1.2.0 cập nhật theo quyết định phát hành bản đầu không quảng cáo và không Adjust. Nó mô tả code đang làm gì, không phải ý định sản phẩm. Mục `[cần xác nhận]` là chỗ đáng ngờ hoặc chưa được kiểm chứng.

Phạm vi: `backend/`, `shared/`, `palm-service/`, `mobile-2/`, cấu hình triển khai.

## Module: Nền tảng chung (xác thực, lỗi, giới hạn tần suất)

### R-01 — Định dạng lỗi thống nhất
- Hành vi: Lỗi kiểm tra dữ liệu của yup trả 400 `VALIDATION_ERROR` kèm `details.fields[{field,message}]`. `HttpException` có `code` được giữ nguyên status, `code`, `message`, `details`; mọi trường khác ở cấp ngoài cùng (ví dụ `retryAfter`) bị bỏ. Exception không có `code` nhận mã mặc định theo status (400 `BAD_REQUEST`, 401 `UNAUTHORIZED`, 403 `FORBIDDEN`, 404 `NOT_FOUND`, 409 `CONFLICT`, 429 `RATE_LIMITED`, 500 `INTERNAL_SERVER_ERROR`, còn lại `ERROR`). Lỗi không lường trước trả 500 `INTERNAL_SERVER_ERROR`. Response đã có `error` là object, hoặc có `status: "error"`, được trả nguyên. Lỗi không phải `HttpException` được ghi log bằng `console.error`.
- Nguồn: `backend/src/common/filters/api-exception.filter.ts:18`, `backend/src/common/filters/api-exception.filter.ts:34`, `backend/src/common/filters/api-exception.filter.ts:57`, `backend/src/common/filters/api-exception.filter.ts:76`, `backend/src/main.ts:54`
- [reverse-engineered from code]

### R-02 — Xác thực bằng access token
- Hành vi: Route được bảo vệ yêu cầu `Authorization: Bearer <token>`. Token hết hạn trả 401 `TOKEN_EXPIRED`. Thiếu token, sai chữ ký, `sub` không phải ObjectId, thiếu `sid`, người dùng không tồn tại hoặc đã xoá đều trả 401 `UNAUTHENTICATED`. Access token sống `JWT_ACCESS_TTL_SECONDS` (mặc định 900 giây), payload gồm `sub`, `sid`, `email`, `username`.
- [cần xác nhận]: Guard không kiểm tra phiên `sid` còn tồn tại, nên access token vẫn dùng được tới khi hết hạn dù mọi phiên đã bị thu hồi do phát hiện dùng lại refresh token.
- `JWT_ACCESS_SECRET`: khi `NODE_ENV=production` mà biến thiếu hoặc chỉ toàn khoảng trắng, backend ném `JWT_ACCESS_SECRET must be set in production` và không khởi động. Ngoài production mới dùng giá trị mặc định viết cứng.
- [cần xác nhận]: Kiểm tra chỉ xét rỗng, nên production vẫn chấp nhận giá trị giữ chỗ `change-me` trong `.env.example` (không có độ dài tối thiểu).
- Nguồn: `backend/src/auth/guards/jwt-auth.guard.ts:32`, `backend/src/auth/guards/jwt-auth.guard.ts:41`, `backend/src/auth/guards/jwt-auth.guard.ts:50`, `backend/src/auth/auth.module.ts:46`, `backend/src/auth/auth.service.ts:367`, `backend/src/main.ts:14`, `backend/src/auth/auth.module.ts:24`
- [reverse-engineered from code]

### R-03 — Giới hạn tần suất theo người dùng
- Hành vi: Route có khai báo `UserRateLimit` đếm theo cặp (handler, userId) trong cửa sổ trượt. Vượt giới hạn trả 429 `RATE_LIMITED` và header `Retry-After` (giây, tối thiểu 1). Bộ đếm nằm trong bộ nhớ của từng process nên mất khi khởi động lại và không chia sẻ giữa các instance.
- Nguồn: `backend/src/auth/guards/user-rate-limit.guard.ts:26`, `backend/src/auth/guards/user-rate-limit.guard.ts:30`, `backend/src/auth/guards/user-rate-limit.guard.ts:42`
- [reverse-engineered from code]

## Module: Auth

### R-04 — POST /auth/device: mở phiên khách theo thiết bị
- Hành vi: Input `{ deviceId }`, được trim, 16 đến 128 ký tự, chỉ gồm `A-Za-z0-9_-`; sai trả 400 `VALIDATION_ERROR`. Server chỉ lưu `deviceIdHash` = HMAC-SHA256(`IDENTITY_HASH_SECRET`, `device:` + id). Nếu đã có tài khoản chưa xoá cho hash này thì mở phiên mới (`isNewUser=false`), ngược lại tạo tài khoản khách (`displayName="Khách"`, `isAnonymous=true`, mã giới thiệu mới, `isNewUser=true`). Trả 200 `{ accessToken, refreshToken, expiresIn, isNewUser, user{id, displayName, username, avatarUrl, creditBalance, referralCode} }`. Route không cần token và không có rate limit. Hai request đồng thời cùng thiết bị chỉ tạo một tài khoản (transaction và unique index, bắt lỗi 11000 rồi trả tài khoản đã tạo).
- [cần xác nhận]: `deviceId` là thông tin đăng nhập duy nhất; ai biết giá trị này đều vào được tài khoản.
- Nguồn: `backend/src/auth/auth.controller.ts:36`, `backend/src/auth/auth.service.ts:53`, `backend/src/auth/auth.service.ts:95`, `backend/src/auth/auth.service.ts:142`, `shared/src/schemas/index.ts:80`, `backend/src/common/device-id-hash.util.ts:6`
- [reverse-engineered from code]

### R-05 — Trần tạo tài khoản khách theo IP
- Hành vi: Trước khi tạo tài khoản mới, đếm tài khoản ẩn danh có cùng `signupIpHash` tạo trong 24 giờ trượt. Nếu ≥ `ANONYMOUS_SIGNUP_DAILY_CAP` (mặc định 20) trả 429 `DEVICE_SESSION_LIMIT_REACHED`. Mở lại tài khoản đã có không bị chặn. `signupIpHash` = HMAC(secret, `ip:` + IP). IP lấy bằng `resolveClientIpOrSocket`: header cấu hình trong `CLIENT_IP_HEADER` (phần tử đầu, phải là IP công khai), nếu không xác định được thì gộp theo địa chỉ socket; không đọc header nào khác, `X-Forwarded-For` do client gửi không còn được tin khi cấu hình trỏ sang header khác (xem R-44).
- [cần xác nhận]: Nếu header đã cấu hình không tới server, mọi client sau cùng một proxy dùng chung trần này và không có log cảnh báo. Client IPv6 vẫn đổi được địa chỉ trong dải /64.
- [cần xác nhận]: Đếm nằm ngoài transaction nên nhiều request đồng thời có thể vượt trần. Xoá tài khoản đặt `signupIpHash=null` nên lượt đó được trả lại cho trần.
- Nguồn: `backend/src/auth/auth.service.ts:63`, `backend/src/auth/auth.service.ts:70`, `backend/src/auth/auth.service.ts:75`, `backend/src/users/account-deletion.ts:321`, `backend/src/auth/auth.controller.ts:48`, `backend/src/common/client-ip.util.ts:55`
- [reverse-engineered from code]

### R-06 — Quà khởi đầu
- Hành vi: Tài khoản khách mới nhận `STARTER_GRANT` GEM (mặc định 5; dự phòng biến cũ `SIGNUP_BONUS_CREDITS`), ghi sổ cái `SIGNUP_BONUS` lý do `starter`. Không cấp nếu (a) thiết bị từng có tài khoản đã xoá, (b) `devices.starterGrantedAt` đã có, hoặc (c) số tài khoản cùng `signupIpHash` được cấp quà trong 24 giờ trượt ≥ `STARTER_NETWORK_DAILY_CAP` (mặc định 5). Khi cấp thì ghi dấu lên `devices`. Mỗi tài khoản tối đa một `SIGNUP_BONUS` (unique index).
- [cần xác nhận]: Đặt `STARTER_GRANT=0` để tắt quà sẽ khiến `credit()` ném 400 và không tạo được tài khoản mới đủ điều kiện nhận quà.
- Xoá tài khoản đặt `signupIpHash=null` nên cũng trả lại một lượt trong trần quà theo mạng.
- Nguồn: `backend/src/auth/auth.service.ts:227`, `backend/src/auth/auth.service.ts:238`, `backend/src/auth/auth.service.ts:247`, `backend/src/auth/auth.service.ts:280`, `backend/src/credits/credit-ledger.service.ts:109`, `backend/src/credits/credit-ledger.service.ts:258`, `backend/src/credits/credit-ledger.service.ts:157`, `backend/src/users/account-deletion.ts:321`
- [reverse-engineered from code]

### R-07 — Mở app lại trên thiết bị có tài khoản đã xoá
- Hành vi: Hash thiết bị của tài khoản đã xoá được chuyển sang `deletedDeviceIdHash`, rồi tạo tài khoản mới với 0 GEM, không quà khởi đầu, `referralBlocked=true`. Nếu tài khoản cũ từng nhập mã giới thiệu mà thiết bị chưa có dấu thì ghi `referralRedeemedAt`. Dấu điểm danh, vòng quay, quà VIP trên `devices` giữ nguyên.
- Nguồn: `backend/src/auth/auth.service.ts:110`, `backend/src/auth/auth.service.ts:117`, `backend/src/auth/auth.service.ts:131`, `backend/src/auth/auth.service.ts:273`
- [reverse-engineered from code]

### R-08 — Mã giới thiệu cá nhân
- Hành vi: Mỗi tài khoản có mã 8 ký tự ngẫu nhiên từ bộ `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, thử tối đa 20 lần để không trùng, hết lượt thì lỗi 500. Unique index trên `referralCode`.
- Nguồn: `backend/src/auth/auth.service.ts:27`, `backend/src/auth/auth.service.ts:167`, `backend/src/schemas/user.schema.ts:151`
- [reverse-engineered from code]

### R-09 — POST /auth/refresh: xoay vòng refresh token
- Hành vi: Input header `x-refresh-token`. Phiên hợp lệ (chưa thu hồi, chưa hết hạn) bị đánh dấu `revokedAt` một cách nguyên tử, tạo phiên mới, trả 200 `{ accessToken, expiresIn, refreshToken }`. Refresh token là 32 byte ngẫu nhiên base64url, DB chỉ lưu SHA-256, sống `REFRESH_TOKEN_TTL_DAYS` (mặc định 30 ngày). Thiếu, sai hoặc hết hạn trả 401 `UNAUTHENTICATED`. Dùng lại token đã xoay sẽ xoá mọi phiên của người dùng. Người dùng đã xoá thì xoá phiên đó và trả 401.
- [cần xác nhận]: Client mất response rồi gửi lại token cũ (hoặc hai lần refresh đồng thời) sẽ bị xem là tấn công và mất mọi phiên. Vì không có màn đăng nhập, app phải gọi lại `/auth/device`. Test `backend/test/auth-refresh.spec.ts` cho thấy việc thu hồi mọi phiên khi dùng lại token là chủ đích.
- Nguồn: `backend/src/auth/auth.controller.ts:54`, `backend/src/auth/auth.service.ts:181`, `backend/src/auth/auth.service.ts:188`, `backend/src/auth/auth.service.ts:198`, `backend/src/auth/auth.service.ts:349`
- [reverse-engineered from code]

### R-10 — Giới hạn tần suất /auth/refresh
- Hành vi: Tối đa 10 request mỗi 60 giây mỗi IP; vượt trả 429 `RATE_LIMITED`, `Retry-After: 60`. Bộ đếm trong bộ nhớ. IP lấy bằng `resolveClientIpOrSocket` (header `CLIENT_IP_HEADER`, sau đó địa chỉ socket), nên đổi `X-Forwarded-For` không né được giới hạn khi cấu hình trỏ sang header khác.
- [cần xác nhận]: Nếu header đã cấu hình không tới server, mọi client sau cùng một proxy dùng chung 10 request mỗi 60 giây.
- Nguồn: `backend/src/auth/guards/auth-rate-limit.guard.ts:16`, `backend/src/auth/guards/auth-rate-limit.guard.ts:44`, `backend/src/auth/guards/auth-rate-limit.guard.ts:52`, `backend/src/common/client-ip.util.ts:55`
- [reverse-engineered from code]

## Module: Users

### R-11 — GET /me: hồ sơ và số dư
- Hành vi: Trả `id, displayName, username, email, avatarUrl, hasCustomAvatar, creditBalance` (và `balance` cùng giá trị), `vip{active, productId, expiresAt, willRenew}`, `billingRef`, `grantedNow`, `vipDailyGranted?`, `referralCode`, `referralLink` = `PUBLIC_BASE_URL` + `/r/<mã>` (mặc định `http://localhost:5173`), `isAnonymous`, `referral{canEnterCode, enteredCode}`. VIP active khi `vipExpiresAt` lớn hơn hiện tại. `canEnterCode` = chưa nhập mã và không `referralBlocked`. `billingRef` nếu chưa có được sinh bằng HMAC(secret, `billing:<userId>`) và lưu lại.
- Nguồn: `backend/src/users/users.controller.ts:53`, `backend/src/users/users.service.ts:51`, `backend/src/users/users.service.ts:92`, `backend/src/users/users.service.ts:197`
- [reverse-engineered from code]

### R-12 — Quà VIP hằng ngày khi gọi GET /me
- Hành vi: Nếu VIP còn hạn (kiểm lại `vipExpiresAt > now` ngay trong transaction), `vipDailyDay` khác ngày thưởng hiện tại (`REWARD_TZ`, mặc định `Asia/Ho_Chi_Minh`) và `VIP_DAILY` > 0 (mặc định 50), cộng GEM một lần trong transaction, ghi `vip_daily`. Không cấp nếu thiết bị của tài khoản đã nhận trong ngày cho tài khoản khác (`devices.vipDailyDay/vipDailyUserId`). Mỗi gói cũng chỉ cấp một lần mỗi ngày thưởng: gói đang cấp VIP cho tài khoản (chưa bị thay, hạn xa nhất) được đánh dấu `play_subscriptions.vipDailyDay`, giữ nguyên khi gói chuyển sang tài khoản khác. Nếu gói đã được dùng hôm nay, transaction bị huỷ, không ghi `vipDailyDay` của tài khoản và không cấp quà. VIP không đến từ gói nào, hoặc tài khoản không có `deviceIdHash`, thì không chịu giới hạn tương ứng. Lỗi trong khối cấp quà (kể cả xung đột ghi, vì transaction không retry) bị nuốt; request vẫn thành công nhưng lần gọi đó không có quà.
- [cần xác nhận]: `catch` rỗng không ghi log, lỗi cấp quà sẽ khó phát hiện.
- [cần xác nhận]: Bản ghi gói có từ trước khi triển khai chưa có `vipDailyDay`, nên trong đúng ngày triển khai một token đã cấp quà vẫn có thể cấp thêm một lần sau khi chuyển tài khoản.
- Nguồn: `backend/src/users/users.service.ts:114`, `backend/src/users/users.service.ts:123`, `backend/src/users/users.service.ts:142`, `backend/src/users/users.service.ts:190`, `backend/src/common/vip-daily-device.ts:9`, `backend/src/common/vip-daily-device.ts:30`, `backend/src/users/users.service.ts:133`, `backend/src/users/users.service.ts:155`, `backend/src/common/vip-daily-subscription.ts:10`, `backend/src/schemas/play-subscription.schema.ts:52`
- [reverse-engineered from code]

### R-13 — PATCH /me: đổi tên hiển thị
- Hành vi: Input `{ displayName }`: gộp các loại khoảng trắng và cắt hai đầu, dài 1 đến 50 ký tự, cấm ký tự điều khiển, zero-width, bidi; không nhận trường khác; sai trả 400 `VALIDATION_ERROR`. Giới hạn 10 lần/phút. Trả hồ sơ như GET /me nhưng không cấp quà VIP. Tài khoản không còn trả 401 `UNAUTHENTICATED`.
- Nguồn: `backend/src/users/users.controller.ts:59`, `backend/src/users/users.service.ts:59`, `shared/src/schemas/index.ts:98`
- [reverse-engineered from code]

### R-14 — POST /me/avatar: tải ảnh đại diện
- Hành vi: Multipart một file ở trường `avatar`, tối đa 5 MB, không nhận trường text. Giới hạn 5 lần/phút. Định dạng xác định từ nội dung, chỉ JPEG, PNG, WebP, tối đa 40 triệu pixel. Ảnh được xoay theo EXIF, cắt vuông giữa với cạnh ≤ 512 và không phóng to, nền trắng, JPEG chất lượng 82, bỏ metadata. publicId ngẫu nhiên 32 ký tự hex. Trả 200 hồ sơ. Lỗi: 413 `AVATAR_TOO_LARGE`; 400 `VALIDATION_ERROR` (thiếu file, sai trường, multipart hỏng); 415 `AVATAR_INVALID_TYPE`; 503 `AVATAR_UNAVAILABLE` (chưa cấu hình Cloudinary); 502 `AVATAR_UPLOAD_FAILED` (upload hoặc lưu DB lỗi, ảnh mới được dọn); 502 `AVATAR_UPDATE_FAILED` (không xoá được ảnh cũ thì khôi phục ảnh cũ và xoá ảnh mới); 401 nếu tài khoản không còn.
- Nguồn: `backend/src/users/users.controller.ts:70`, `backend/src/users/avatar-upload.interceptor.ts:13`, `backend/src/users/avatar-upload.interceptor.ts:34`, `backend/src/users/avatar.service.ts:11`, `backend/src/users/avatar.service.ts:29`, `backend/src/users/avatar.service.ts:77`, `backend/src/users/avatar.service.ts:132`
- [reverse-engineered from code]

### R-15 — DELETE /me/avatar: gỡ ảnh đại diện
- Hành vi: Giới hạn 5 lần/phút. Không có ảnh tự tải lên (kể cả ảnh Google/Facebook cũ) thì trả 200 và giữ nguyên. Có thì xoá trên Cloudinary trước, lỗi trả 502 `AVATAR_DELETE_FAILED`, xong mới đặt `avatarUrl`, `avatarPublicId` về null (chỉ khi publicId chưa bị request khác thay). Gọi lại là idempotent.
- [cần xác nhận]: Nếu `deleteImage` ném exception thay vì trả false thì kết quả là 500.
- Nguồn: `backend/src/users/users.controller.ts:82`, `backend/src/users/avatar.service.ts:99`
- [reverse-engineered from code]

### R-16 — DELETE /me: xoá tài khoản
- Hành vi: Chỉ xoá tài khoản của token; 204 khi thành công; giới hạn 5 lần/giờ. Bước 1 xoá ảnh đọc bàn tay, ảnh chú thích và avatar trên Cloudinary (bỏ qua id `local:`); có ảnh không xoá được trả 502 `IMAGE_DELETE_FAILED` và chưa đụng DB. Tài khoản không tồn tại hoặc đã xoá trả 404 `NOT_FOUND` (qua HTTP thì guard thường trả 401 trước). Bước 2, trong một transaction, xử lý như R-17. Ảnh phát sinh giữa hai bước được xoá trong transaction; nếu lỗi thì huỷ toàn bộ.
- Nguồn: `backend/src/users/users.controller.ts:90`, `backend/src/users/account-deletion.service.ts:20`, `backend/src/users/account-deletion.service.ts:40`, `backend/src/users/account-deletion.ts:62`, `backend/src/users/account-deletion.ts:78`, `backend/src/users/account-deletion.ts:197`
- [reverse-engineered from code]

### R-17 — Dữ liệu bị xoá và được giữ khi xoá tài khoản
- Hành vi: Ghi HMAC email và định danh liên kết (nếu có) vào `deleted_identities`. Xoá mọi `sessions`. `readings`: xoá kết quả, lý do từ chối, ảnh, palmLines, `topics=[]`, đặt `deletedAt`. `play_subscriptions`: xoá `gaid`, `adjustAdid`, `rawResponse`. `billing_events` theo purchaseToken: `payload=null`. `credit_transactions`: bỏ `note`. `devices`: chỉ xoá `starterIpHash`. `users`: tên thành "Người dùng đã xoá"; xoá email, username, mật khẩu, identities, avatar, `signupIpHash`, `billingRef`, VIP, trạng thái điểm danh/vòng quay/quà VIP; đặt `deletedAt`. Giữ `creditBalance`, `referralCode`, `deviceIdHash`, `referralBlocked`; không đụng `referrals`, `ad_rewards`, bộ đếm mạng. Gói Google Play không bị huỷ.
- [cần xác nhận]: `deleted_identities` chỉ được ghi, không nơi nào trong `backend/src` đọc lại. Việc chặn quà thực tế dựa trên `deviceIdHash` của tài khoản đã xoá.
- Trong `backend/src` không thấy nơi nào ghi `gaid`, `adjustAdid`.
- Nguồn: `backend/src/users/account-deletion.ts:122`, `backend/src/users/account-deletion.ts:168`, `backend/src/users/account-deletion.ts:192`, `backend/src/users/account-deletion.ts:232`, `backend/src/users/account-deletion.ts:260`, `backend/src/users/account-deletion.ts:285`, `backend/src/users/account-deletion.ts:293`, `backend/src/users/account-deletion.ts:301`
- [reverse-engineered from code]

## Module: Credits

### R-18 — Sổ cái GEM
- Hành vi: Mọi thay đổi số dư kèm một bản ghi `credit_transactions` (`amount` có dấu, khác 0; `balanceAfter`; `type`; `reason`; liên kết `readingId`/`referralId`/`adClaimId`). `credit`/`debit` yêu cầu số nguyên dương, sai trả 400 `VALIDATION_ERROR`. Cộng cho tài khoản không tồn tại hoặc đã xoá trả 404 `USER_NOT_FOUND`. Trừ là cập nhật có điều kiện số dư đủ; không đủ trả 402 `INSUFFICIENT_CREDITS` với `details{required, balance}`; trừ trên tài khoản không tồn tại cũng trả 402 với `balance=0`, không phải 404. Số dư không âm. Unique chống ghi trùng theo (`readingId`,`type`), (`referralId`,`type`), (`adClaimId`,`type`), và (`userId`,`SIGNUP_BONUS`).
- [cần xác nhận]: Hàm cho phép gọi không có session; khi đó cập nhật số dư và ghi sổ không nguyên tử. Thông báo 402 luôn là "để xem bói" kể cả khi khôi phục điểm danh.
- Nguồn: `backend/src/credits/credit-ledger.service.ts:153`, `backend/src/credits/credit-ledger.service.ts:202`, `backend/src/credits/credit-ledger.service.ts:229`, `backend/src/schemas/credit-transaction.schema.ts:19`, `backend/src/schemas/credit-transaction.schema.ts:79`, `backend/src/schemas/credit-transaction.schema.ts:100`
- [reverse-engineered from code]

### R-19 — Trừ và hoàn GEM cho lần xem
- Hành vi: Giá mỗi hành động `PRICE_PER_ACTION` (mặc định 5; dự phòng `READING_COST_CREDITS`). `actionCount` là số nguyên 1 đến `MAX_ACTIONS_PER_TAP` (mặc định 5), sai thì tầng sổ cái trả 400 `MAX_ACTIONS_EXCEEDED` (qua HTTP, xem R-56). Tổng trừ = số lượng × giá, loại `READING_SPEND`. Hoàn tiền một lần cho mỗi `readingId`, bằng đúng số đã trừ, loại `READING_REFUND`; hoàn lần hai trả 409 `ALREADY_REFUNDED`.
- [cần xác nhận]: Nếu không tìm thấy giao dịch trừ, hệ thống vẫn cộng `PRICE_PER_ACTION` GEM.
- Nguồn: `backend/src/credits/credit-ledger.service.ts:116`, `backend/src/credits/credit-ledger.service.ts:276`, `backend/src/credits/credit-ledger.service.ts:306`, `backend/src/credits/credit-ledger.service.ts:343`
- [reverse-engineered from code]

### R-20 — GET /me/credit-transactions: lịch sử GEM
- Hành vi: `?cursor=&limit=`; `limit` mặc định 20, kẹp 1 đến 50 (giá trị không đọc được hoặc 0 thành 20); sắp xếp mới nhất trước theo `_id`. Trả `{ items[{id,type,reason,amount,balanceAfter,readingId?,referralId?,note?,createdAt}], nextCursor }`. Cursor không phải ObjectId trả 400 `VALIDATION_ERROR`.
- App mobile có hàm `fetchCreditTransactions` nhưng không màn nào gọi.
- Nguồn: `backend/src/users/users.controller.ts:98`, `backend/src/credits/credit-ledger.service.ts:377`, `backend/src/credits/credit-ledger.service.ts:398`, `mobile-2/src/lib/users.ts:25`
- [reverse-engineered from code]

## Module: Referrals

### R-21 — POST /me/referral: điều kiện nhập mã
- Hành vi: Input `{ code }` là chuỗi không rỗng, không có trường lạ (400 `VALIDATION_ERROR`); được trim và viết hoa. Giới hạn 5 lần/giờ. Kiểm theo thứ tự: tài khoản `referralBlocked` → 403 `REFERRAL_NOT_ALLOWED`; mã sai định dạng, không tồn tại hoặc chủ mã đã xoá → 404 `REFERRAL_CODE_NOT_FOUND`; mã của chính mình → 422 `REFERRAL_SELF`; đã nhập → 409 `REFERRAL_ALREADY_USED`; vòng trực tiếp A↔B → 422 `REFERRAL_CYCLE`; thiết bị đã nhập mã → 409 `REFERRAL_DEVICE_USED`. Định danh thiết bị ưu tiên `deviceIdHash` của tài khoản, sau đó mới tới header `x-device-id`; không có thì chỉ giới hạn theo tài khoản.
- Nguồn: `backend/src/users/users.controller.ts:122`, `backend/src/referrals/schemas/index.ts:5`, `backend/src/referrals/referrals.service.ts:65`, `backend/src/referrals/referrals.service.ts:98`, `backend/src/referrals/referrals.service.ts:121`, `backend/src/referrals/referrals.service.ts:256`, `backend/src/referrals/referrals.service.ts:268`, `shared/src/constants/index.ts:203`
- [reverse-engineered from code]

### R-22 — Thưởng giới thiệu và trần theo chủ mã
- Hành vi: Trong một transaction: người nhập +5 GEM, chủ mã +3 GEM. Chủ mã đã có ≥ `REFERRAL_DAILY_CAP` (mặc định 5) lượt `REWARDED` trong ngày thì lượt mới có trạng thái `CAPPED`, chủ mã +0 nhưng người nhập vẫn +5. Ngày tính từ 00:00 UTC+7 cố định. Ghi dấu thiết bị. Trả 201 `{ accepted:true, referrer{displayName}, creditsEarned:5, creditBalance }`. Mỗi tài khoản chỉ nhập một lần (unique `refereeId`); đua trùng trả 409.
- [cần xác nhận]: Ngày giới thiệu không theo `REWARD_TZ`. Tên chủ mã trả về đầy đủ, không che, trong khi danh sách người được mời thì che.
- Nguồn: `backend/src/referrals/referrals.service.ts:126`, `backend/src/referrals/referrals.service.ts:148`, `backend/src/referrals/referrals.service.ts:236`, `backend/src/referrals/referrals.service.ts:243`, `backend/src/referrals/referral-day.util.ts:4`, `shared/src/constants/index.ts:161`, `backend/src/schemas/referral.schema.ts:33`
- [reverse-engineered from code]

### R-23 — Trần giới thiệu theo mạng
- Hành vi: Mỗi `ipHash` tối đa `REFERRAL_NETWORK_DAILY_CAP` (mặc định 5) lượt mỗi ngày UTC+7; vượt trả 429 `REFERRAL_NETWORK_LIMIT`, rollback toàn bộ. IP lấy từ header `CLIENT_IP_HEADER` (phần tử đầu) hoặc địa chỉ socket. IP nội bộ hoặc không xác định thì bỏ qua giới hạn và ghi cảnh báo. Bộ đếm tự xoá sau 2 ngày.
- `render.yaml` đặt `CLIENT_IP_HEADER=cf-connecting-ip` (header do Cloudflare của Render đặt cho request công khai). [cần xác nhận]: giá trị trên dịch vụ đang chạy phải được kiểm tra khi triển khai.
- Nguồn: `backend/src/referrals/referral-network-quota.service.ts:12`, `backend/src/referrals/referral-network-quota.service.ts:34`, `backend/src/referrals/referral-network-quota.service.ts:61`, `backend/src/referrals/referrals.service.ts:215`, `backend/src/common/client-ip.util.ts:31`, `backend/src/schemas/referral-network-counter.schema.ts:28`
- [reverse-engineered from code]

### R-24 — GET /me/referrals: danh sách đã mời
- Hành vi: Phân trang như R-20 (mặc định 20, tối đa 50, cursor sai 400). Trả `{ totalRewarded, totalCreditsEarned, items[{displayName,status,creditsEarned,createdAt}], nextCursor }`. Tên được che: một từ thì giữ ký tự đầu cộng `***`; nhiều từ thì giữ các từ trước và ký tự đầu của từ cuối; rỗng là `***`. Người đã xoá hiện "Người dùng đã xoá". Lượt `CAPPED` hiện 0 GEM; bản ghi cũ không có `referrerReward` tính 2 GEM.
- Nguồn: `backend/src/users/users.controller.ts:110`, `backend/src/referrals/referrals.service.ts:37`, `backend/src/referrals/referrals.service.ts:320`, `backend/src/referrals/referrals.service.ts:385`, `backend/src/referrals/mask-display-name.util.ts:1`
- [reverse-engineered from code]

## Module: Currency

### R-25 — Ngày thưởng, khoá và thiết bị
- Hành vi: Mọi route `/currency/*` cần token. Ngày thưởng là `YYYY-MM-DD` theo `REWARD_TZ` (mặc định `Asia/Ho_Chi_Minh`), đổi lúc 00:00. Thao tác ghi khoá document user rồi device trong transaction. Định danh thiết bị ưu tiên `deviceIdHash` của tài khoản; header `x-device-id` chỉ được dùng khi tài khoản chưa gắn thiết bị, nên đổi header không né được quy tắc một thiết bị (điểm danh, vòng quay, trần quảng cáo) của tài khoản đã gắn thiết bị. Người dùng không còn trả 404 `USER_NOT_FOUND`. Khi khởi động module xoá index cũ `deviceId_1`.
- [cần xác nhận]: Tài khoản có `deviceIdHash` rỗng vẫn đổi được header `x-device-id` để né trần theo thiết bị.
- [cần xác nhận]: Transaction dùng `startTransaction` không retry; hai thao tác đồng thời có thể trả 500 thay vì lỗi nghiệp vụ.
- [cần xác nhận]: `nextResetAt` giả định ngày dài 24 giờ, sai ở múi giờ có DST.
- Nguồn: `backend/src/currency/currency.controller.ts:29`, `backend/src/currency/currency.service.ts:75`, `backend/src/currency/currency.service.ts:227`, `backend/src/currency/currency.service.ts:239`, `backend/src/currency/reward-day.util.ts:6`, `backend/src/currency/reward-day.util.ts:47`, `backend/src/currency/currency.service.ts:232`
- [reverse-engineered from code]

### R-26 — GET /currency/earn: trạng thái kiếm GEM
- Hành vi: Trả số dư, `rewardDay`, `nextResetAt`, `secondsUntilReset`, giá quay; khối điểm danh (đã điểm danh, thiết bị đã dùng, chuỗi, ngày kế, tuần, thang thưởng, mốc, mốc kế, đề nghị khôi phục, nhân đôi bằng quảng cáo); khối vòng quay (giải, còn lượt miễn phí, lượt quảng cáo đã dùng/còn); khối quảng cáo (bật/tắt, 15 giây tối thiểu, số đã dùng/trần). Số đã dùng = giá trị lớn hơn giữa đếm theo tài khoản và theo thiết bị, chỉ tính vé `rewarded`. Sau mốc 365, mốc kế quay về 30.
- [cần xác nhận]: `doubleAd.available` có thể là true khi chưa điểm danh, nhưng tạo vé lúc đó trả `ad_reward_locked`.
- Nguồn: `backend/src/currency/currency.controller.ts:34`, `backend/src/currency/currency.service.ts:279`, `backend/src/currency/currency.service.ts:408`, `backend/src/currency/currency.service.ts:440`, `backend/src/currency/currency.service.ts:526`
- [reverse-engineered from code]

### R-27 — POST /currency/checkin: điểm danh
- Hành vi: Thang 7 ngày `[3,3,5,3,3,8,10]` lặp lại; liên tiếp thì chuỗi +1, đứt thì về 1, qua 365 quay về 1. Mốc thưởng thêm: 30:+20, 60:+30, 100:+50, 180:+80, 270:+100, 365:+200. Trả 200 `{amount, streakDays, milestoneBonus, balance, rewardDay, alreadyClaimed}`. Gọi lại trong ngày trả `alreadyClaimed=true`, `milestoneBonus=0`, không cộng thêm. Thiết bị đã điểm danh bằng tài khoản khác trong ngày trả 409 `device_used`.
- Nguồn: `backend/src/currency/currency.controller.ts:42`, `backend/src/currency/currency.service.ts:570`, `backend/src/currency/currency.service.ts:591`, `backend/src/currency/currency.service.ts:609`, `backend/src/currency/currency.service.ts:621`, `shared/src/constants/index.ts:181`
- [reverse-engineered from code]

### R-28 — POST /currency/checkin/restore: khôi phục chuỗi (VIP)
- Hành vi: Chỉ VIP còn hạn, nếu không trả 403 `vip_required`. Điều kiện: bỏ lỡ 1 đến `RESTORE_MAX_MISSED` (3) ngày, chuỗi < 365, chưa điểm danh hôm nay; sai trả 400 `streak_not_restorable`. Thiết bị đã dùng trả 409 `device_used`. Phí số ngày lỡ × `RESTORE_COST_PER_DAY` (10); thiếu GEM trả 402 `INSUFFICIENT_CREDITS`. Trừ phí và điểm danh luôn trong một transaction: chuỗi mới = S + m + 1 (vòng theo 365), cộng thưởng ngày và thưởng mốc của đúng ngày đó. Đặt `RESTORE_COST_PER_DAY=0` sẽ làm `debit()` trả 400 `VALIDATION_ERROR`. Trả `{costPaid, amount, streakDays, milestoneBonus, balance, rewardDay, checkedInToday:true}`.
- [cần xác nhận]: Mốc nằm trong các ngày bị bỏ qua không được trả (ví dụ chuỗi 29, lỡ 1 ngày thành 31, mất thưởng ngày 30).
- Nguồn: `backend/src/currency/currency.controller.ts:51`, `backend/src/currency/currency.service.ts:381`, `backend/src/currency/currency.service.ts:714`, `backend/src/currency/currency.service.ts:724`, `backend/src/currency/currency.service.ts:742`, `backend/src/currency/currency.service.ts:753`
- [reverse-engineered from code]

### R-29 — POST /currency/spin: vòng quay miễn phí
- Hành vi: Mỗi tài khoản và mỗi thiết bị một lượt mỗi ngày. Đã dùng theo tài khoản trả 409 `free_spin_used`; theo thiết bị trả 409 `device_used`. Giải `[2,3,5,10,20,50]`, trọng số `[450,320,150,55,20,5]`/1000 (kỳ vọng 3,81 GEM), chọn bằng `crypto.randomInt`. Trả `{prizeIndex, amount, balance, rewardDay}`.
- [cần xác nhận]: `FREE_SPINS` chỉ ảnh hưởng hiển thị ở `/currency/earn`; đặt 0 hoặc lớn hơn 1 không đổi hành vi route này.
- Nguồn: `backend/src/currency/currency.controller.ts:60`, `backend/src/currency/currency.service.ts:47`, `backend/src/currency/currency.service.ts:100`, `backend/src/currency/currency.service.ts:822`, `backend/src/currency/currency.service.ts:840`, `backend/src/currency/currency.service.ts:495`
- [reverse-engineered from code]

### R-30 — POST /currency/paid-spin: quay trả GEM
- Hành vi: Chỉ khi lượt miễn phí đã dùng (theo tài khoản hoặc thiết bị), nếu không trả 409 `free_spin_available`. Giá `CURRENCY_SPIN_COST` (3); thiếu trả 402 `gems_insufficient` kèm `details{required,balance}`. Trừ rồi cộng giải trong một transaction; trọng số `[700,200,70,22,6,2]`/1000 (kỳ vọng 2,79 GEM). Không giới hạn số lượt. Đặt `CURRENCY_SPIN_COST=0` sẽ làm `debit()` trả 400 `VALIDATION_ERROR`. Trả `{prizeIndex, amount, cost, balance, rewardDay}`.
- [cần xác nhận]: Không có idempotency key, client gửi lại sẽ bị trừ thêm lần nữa.
- Nguồn: `backend/src/currency/currency.controller.ts:69`, `backend/src/currency/currency.service.ts:55`, `backend/src/currency/currency.service.ts:896`, `backend/src/currency/currency.service.ts:920`, `backend/src/currency/currency.service.ts:927`
- [reverse-engineered from code]

### R-31 — POST /currency/ad-rewards: tạo vé thưởng quảng cáo
- Hành vi: Input `{kind: checkin|spin|bonus}`; sai trả 400 `VALIDATION_ERROR`. `REWARDED_ADS_ENABLED=false` trả 503 `ads_unavailable`. `checkin` cần đã điểm danh, `spin` cần đã dùng lượt miễn phí; nếu không trả 409 `ad_reward_locked`. Trần mỗi ngày: checkin 1, spin 3, bonus 5; đạt trần trả 429 `ad_limit_reached` kèm `details{kind,cap,usedToday}`. Mọi vé `pending` cũ của tài khoản bị chuyển `released`. Phần thưởng chốt lúc tạo: checkin = số GEM điểm danh hôm nay (không gồm mốc); spin = quay theo bảng miễn phí; bonus = 3. Trả 201 `{id, ticketId, kind, status, rewardDay, minWatchSeconds, createdAt}`, không lộ số thưởng. Vé tự xoá sau 48 giờ.
- Nguồn: `backend/src/currency/currency.controller.ts:78`, `backend/src/currency/currency.service.ts:980`, `backend/src/currency/currency.service.ts:1018`, `backend/src/currency/currency.service.ts:1045`, `backend/src/currency/currency.service.ts:1057`, `backend/src/currency/currency.service.ts:1076`, `backend/src/currency/currency.service.ts:1101`
- [reverse-engineered from code]

### R-32 — POST /currency/ad-rewards/:id/claim: nhận thưởng
- Hành vi: Vé không tồn tại, không thuộc tài khoản hoặc id sai trả 404 `ticket_not_found`; vé `released` trả 409 `ticket_released`; chưa đủ `MIN_AD_WATCH_SECONDS` (15) trả 400 `ad_not_finished` với `details.retryAfter`. Đạt trần của ngày ghi trên vé thì vé thành `capped`, trả 200 `amount=0`. Ngược lại thành `rewarded`, cộng GEM loại `ad_reward` gắn `adClaimId`. Gọi lại vé `rewarded`/`capped` là idempotent. Trả `{id, kind, status, amount, prizeIndex, balance, rewardDay}`. Vé của hôm trước vẫn nhận được tới khi bị TTL xoá.
- [cần xác nhận]: Không có xác minh phía server (SSV) rằng quảng cáo đã được xem; client chỉ cần chờ 15 giây.
- Nguồn: `backend/src/currency/currency.controller.ts:92`, `backend/src/currency/currency.service.ts:1125`, `backend/src/currency/currency.service.ts:1159`, `backend/src/currency/currency.service.ts:1185`, `backend/src/currency/currency.service.ts:1213`, `backend/src/currency/currency.service.ts:1237`
- [reverse-engineered from code]

### R-33 — DELETE /currency/ad-rewards/:id: nhả vé
- Hành vi: Vé `pending` thành `released`; trạng thái khác giữ nguyên; trả 200 `{id,status}`. Không tìm thấy trả 404 `ticket_not_found`. Idempotent.
- [cần xác nhận]: Đọc rồi `save()` ngoài transaction. Nếu đua với claim, vé đã cộng GEM có thể bị ghi đè thành `released`, không còn được đếm vào trần, cho phép nhận thêm.
- Nguồn: `backend/src/currency/currency.controller.ts:102`, `backend/src/currency/currency.service.ts:1266`, `backend/src/currency/currency.service.ts:1292`
- [reverse-engineered from code]

## Module: Billing

### R-34 — Xác minh giao dịch Google Play
- Hành vi: Product hợp lệ: `weeklyid`, `yearlyid`, `monthlyid` cùng giá trị `SUB_*_ID`; sai trả 400 `invalid_product`; token rỗng trả 400 `invalid_purchase`. Gói `GOOGLE_PLAY_PACKAGE_NAME` (mặc định `com.palmsight.mobile2`), gọi subscriptionsv2. Google trả 400/404/410 → 400 `invalid_purchase`; status lỗi khác hoặc thiếu service account → 503 `billing_unavailable`; JSON cấu hình hỏng → 500 `BILLING_CONFIG_ERROR`; không lấy được OAuth token → 500 `BILLING_AUTH_ERROR`. Product của Google khác product gửi lên → 400 `invalid_product`. Chỉ `ACTIVE`, `IN_GRACE_PERIOD`, `CANCELED` được hưởng quyền; trạng thái khác coi như hết hạn ngay. `isTrial` khi không có `basePrice`/`introductoryPrice`, khi đó giá = 0. Gói chưa acknowledge và đang được hưởng được acknowledge, lỗi chỉ ghi log. `NODE_ENV=test` dùng bộ xác minh giả.
- [cần xác nhận]: Lỗi mạng khi gọi `fetch` không được bắt nên thành 500. Khi Google không trả `recurringPrice`, giá lấy từ dữ liệu client gửi.
- Nguồn: `backend/src/billing/play-purchase.verifier.ts:11`, `backend/src/billing/play-purchase.verifier.ts:115`, `backend/src/billing/play-purchase.verifier.ts:139`, `backend/src/billing/play-purchase.verifier.ts:300`, `backend/src/billing/play-purchase.verifier.ts:322`, `backend/src/billing/play-purchase.verifier.ts:357`, `backend/src/billing/play-purchase.verifier.ts:403`
- [reverse-engineered from code]

### R-35 — POST /billing/verify: cấp và khôi phục VIP
- Hành vi: Cần token. Body `{productId, purchaseToken, packageName?, orderId?, priceAmountMicros?, priceCurrencyCode?, isTrial?, obfuscatedAccountId?}`. Lưu hoặc cập nhật `play_subscriptions` theo `purchaseToken` và gán cho tài khoản gọi; chủ cũ (nếu khác) bị tính lại VIP. Gọi lại cùng token không tạo bản ghi mới. Token đang hiệu lực thay thế các token khác của tài khoản có hạn không dài hơn (`supersededBy`, `willRenew=false`); token đã bị thay vẫn bị thay nếu gói thay còn hạn ít nhất bằng nó. Nếu Google trả `linkedPurchaseToken` trỏ tới gói đang thuộc tài khoản khác và token mới còn hạn, gói cũ bị đánh dấu thay thế (`supersededBy`, `willRenew=false`) và VIP của chủ cũ được tính lại. VIP của tài khoản = gói chưa bị thay có hạn xa nhất. Trả `{vip, firstPurchase, restored, supersededPurchaseToken, balance, grantedNow, vipDailyGranted?, billingRef}`; giao dịch hết hạn vẫn trả 200; `vip` phản ánh gói còn hạn xa nhất của tài khoản nên `active=false` chỉ khi không còn gói nào hiệu lực. Transaction không retry, hai lần xác minh đồng thời có thể trả 500.
- [cần xác nhận]: Không đối chiếu `obfuscatedAccountId` với `billingRef`, nên bất kỳ tài khoản nào có purchaseToken đều chiếm được VIP (chủ đích hỗ trợ khôi phục, nhưng cho phép chia sẻ token). Test `backend/test/economy-billing.spec.ts` khẳng định việc chuyển gói giữa các tài khoản.
- [cần xác nhận]: Body không được validate lúc chạy (DTO là interface); giá trị sai kiểu có thể gây 500.
- [cần xác nhận]: Luồng RTDN không đi theo `linkedPurchaseToken`. Hành vi `linkedPurchaseToken` thật của Google mới được giả lập trong test.
- Nguồn: `backend/src/billing/billing.controller.ts:27`, `backend/src/billing/billing.service.ts:115`, `backend/src/billing/billing.service.ts:155`, `backend/src/billing/billing.service.ts:190`, `backend/src/billing/billing.service.ts:212`, `backend/src/billing/billing.service.ts:283`, `backend/src/billing/billing.service.ts:380`, `backend/src/billing/play-purchase.verifier.ts:335`, `backend/src/billing/billing.service.ts:201`, `backend/src/billing/billing.service.ts:269`, `backend/src/billing/play-purchase.verifier.ts:413`
- [reverse-engineered from code]

### R-36 — firstPurchase
- Hành vi: `firstPurchase=true` chỉ khi không phải trial, giá > 0, còn hạn, và cả tài khoản lẫn token chưa từng được tính. Cờ `firstPurchaseCounted` được lưu trên bản ghi gói. `restored=true` khi token đã có trong DB.
- [cần xác nhận]: `restored` là true cả khi cùng tài khoản xác minh lại, không riêng trường hợp khôi phục.
- Nguồn: `backend/src/billing/billing.service.ts:165`, `backend/src/billing/billing.service.ts:169`, `backend/src/billing/billing.service.ts:181`
- [reverse-engineered from code]

### R-37 — Quà VIP hằng ngày khi xác minh
- Hành vi: Sau khi cập nhật, nếu VIP active, tài khoản chưa nhận hôm nay, thiết bị chưa nhận cho tài khoản khác, gói đang cấp VIP chưa cấp quà hôm nay (`play_subscriptions.vipDailyDay`) và `VIP_DAILY` > 0 thì +50 GEM trong cùng transaction, `grantedNow=true`. Dấu theo gói đi theo purchaseToken khi chuyển tài khoản, và token mới thừa hưởng ngày đã cấp của token nó thay (kể cả qua `linkedPurchaseToken`), nên chuyển hoặc đổi gói không mở lại lượt quà.
- [cần xác nhận]: Gói có từ trước khi triển khai chưa có `vipDailyDay` nên có thể cấp thêm một lần trong ngày triển khai.
- [cần xác nhận]: Thừa hưởng chỉ đi một mắt xích: T1 (đã cấp) sang T2 (chưa từng xác minh) sang T3 xác minh ở tài khoản khác thì T3 cấp lại được trong cùng ngày.
- Nguồn: `backend/src/billing/billing.service.ts:299`, `backend/src/billing/billing.service.ts:318`, `backend/src/billing/billing.service.ts:332`, `backend/src/billing/billing.service.ts:207`, `backend/src/billing/billing.service.ts:311`, `backend/src/common/vip-daily-subscription.ts:10`
- [reverse-engineered from code]

### R-38 — POST /billing/rtdn: xác thực và idempotency
- Hành vi: Không dùng Bearer; `?token=` phải khớp `RTDN_PUSH_TOKEN` (so sánh an toàn thời gian). Chưa cấu hình trả 503 `rtdn_not_configured`; sai trả 401 `invalid_rtdn_token`. Nhận body Pub/Sub (`message.data` base64 JSON) hoặc trường trực tiếp. Base64/JSON hỏng hoặc thiếu cả eventId lẫn purchaseToken trả 400 `invalid_rtdn_payload`. `eventId` = eventId hoặc messageId, thiếu thì SHA-256 của body. Sự kiện trùng trả 200 `{received:true, duplicate:true, eventId, updatedSubscription:false}`.
- [cần xác nhận]: Token nằm trong query string nên có thể lọt vào log truy cập.
- Nguồn: `backend/src/billing/billing.controller.ts:37`, `backend/src/billing/billing.service.ts:436`, `backend/src/billing/billing.service.ts:490`, `backend/src/billing/billing.service.ts:540`, `backend/src/billing/billing.service.ts:555`, `backend/src/schemas/billing-event.schema.ts:33`
- [reverse-engineered from code]

### R-39 — RTDN cập nhật gói
- Hành vi: Với token đã biết, hỏi lại Google ngoài transaction; Google không khả dụng thì trả lỗi và không lưu sự kiện để Pub/Sub gửi lại; lỗi 400 từ xác minh thì vẫn ghi sự kiện. Hạn và `willRenew` lấy từ Google; loại 12 (revoked) và 13 (expired) buộc hết hạn ngay. Tính lại VIP của chủ gói. Token lạ chỉ được ghi (`purchaseToken='unknown'` nếu trống). Chủ gói đã xoá thì không lưu payload. Không cấp quà VIP từ RTDN.
- [cần xác nhận]: Token chưa biết được ghi và khử trùng, nên nếu RTDN tới trước `/billing/verify` thì sự kiện đó không được xử lý lại.
- Nguồn: `backend/src/billing/billing.service.ts:463`, `backend/src/billing/billing.service.ts:570`, `backend/src/billing/billing.service.ts:600`, `backend/src/billing/billing.service.ts:608`, `backend/src/billing/billing.service.ts:634`, `backend/src/billing/billing.service.ts:638`
- [reverse-engineered from code]

## Module: Schemas và chỉ mục

### R-40 — Unique và TTL index
- Hành vi: Unique: `users.referralCode`; `users.(identities.provider, identities.providerUserId)` sparse; `users.deviceIdHash`, `users.email`, `users.username` (chỉ khi là chuỗi); `sessions.refreshTokenHash`; `devices.deviceIdHash`; `referrals.refereeId`; `referral_network_counters.(ipHash, day)`; `deleted_identities.valueHmac`; `play_subscriptions.purchaseToken`; `billing_events.eventId`; `readings.(userId, idempotencyKey)` partial; bốn index unique của sổ cái (R-18). TTL: `sessions.expiresAt` (0 giây), `ad_rewards.purgeAt` (0 giây, đặt +48 giờ), `referral_network_counters.expiresAt` (0 giây, đặt đầu ngày +2 ngày).
- Nguồn: `backend/src/schemas/user.schema.ts:151`, `backend/src/schemas/user.schema.ts:154`, `backend/src/schemas/user.schema.ts:160`, `backend/src/schemas/user.schema.ts:172`, `backend/src/schemas/session.schema.ts:31`, `backend/src/schemas/session.schema.ts:37`, `backend/src/schemas/device.schema.ts:52`, `backend/src/schemas/referral.schema.ts:33`, `backend/src/schemas/referral-network-counter.schema.ts:28`, `backend/src/schemas/deleted-identity.schema.ts:28`, `backend/src/schemas/play-subscription.schema.ts:65`, `backend/src/schemas/billing-event.schema.ts:33`, `backend/src/schemas/reading.schema.ts:89`, `backend/src/schemas/ad-reward.schema.ts:72`, `backend/src/schemas/credit-transaction.schema.ts:82`
- [reverse-engineered from code]

### R-41 — Index thường và cách tạo index
- Hành vi: Index thường: `users.(isAnonymous, signupIpHash, createdAt)`; `sessions.userId`; `devices.(starterIpHash, starterGrantedAt)`; `referrals.(referrerId, createdAt)`; `readings.(userId, createdAt)` và `(status, createdAt)`; `credit_transactions.(userId, _id)`; `ad_rewards` theo (userId|deviceIdHash, rewardDay, kind, status); `play_subscriptions.(userId, expiresAt)` và `expiresAt`; `billing_events.(purchaseToken, processedAt)`. `autoIndex` tắt; index chỉ được tạo bằng `db:sync-indexes` (kèm validator `users.creditBalance >= 0`), Render chạy lệnh này trước khi khởi động.
- [cần xác nhận]: Mọi ràng buộc chống trùng phụ thuộc vào việc đã chạy lệnh đồng bộ index trên môi trường đó.
- Nguồn: `backend/src/app.module.ts:21`, `backend/scripts/sync-indexes.ts:43`, `backend/scripts/sync-indexes.ts:86`, `backend/scripts/sync-indexes.ts:110`, `render.yaml:8`, `backend/src/schemas/user.schema.ts:169`, `backend/src/schemas/credit-transaction.schema.ts:79`, `backend/src/schemas/ad-reward.schema.ts:67`
- [reverse-engineered from code]

## Module: Khởi động ứng dụng và xử lý lỗi chung

### R-42 — Khởi động backend
- Hành vi: nạp biến môi trường toàn cục. `MONGODB_URI` là bắt buộc (`getOrThrow`), Mongoose đặt `autoIndex: false`. Khi `NODE_ENV=production` mà thiếu `IDENTITY_HASH_SECRET` thì ném lỗi và không khởi động. Cổng lấy theo thứ tự `PORT`, rồi `API_PORT`, mặc định 4000. Mọi route có tiền tố `/api/v1`. Bật shutdown hooks. Không bật CORS. Không chạy bootstrap khi có biến `VITEST`.
- Các module được nạp: Health, Credits, Auth, Users, Readings, AppConfig, Currency, Billing.
- Nguồn: `backend/src/main.ts:8`, `backend/src/main.ts:14`, `backend/src/main.ts:17`, `backend/src/main.ts:55`, `backend/src/main.ts:62`, `backend/src/app.module.ts:13`
- [reverse-engineered from code]

### R-43 — Header bảo mật và kiểm tra đầu vào toàn cục
- Hành vi: `helmet` với CSP `default-src 'self'`, `img-src 'self' data: https:`, `script-src 'self'`, `style-src 'self' https: 'unsafe-inline'`, `object-src 'none'`, `frame-ancestors 'self'`, `upgrade-insecure-requests`; `X-Frame-Options: SAMEORIGIN`; COOP `same-origin-allow-popups`. `ValidationPipe` bật `transform` và `whitelist`, không cấm trường thừa. Body của `POST /readings` khai kiểu `any` nên do schema Yup kiểm tra.
- Nguồn: `backend/src/main.ts:22`, `backend/src/main.ts:47`, `backend/src/readings/readings.controller.ts:76`
- [reverse-engineered from code]

### R-44 — Xác định và băm IP, thiết bị
- Hành vi: nếu có `CLIENT_IP_HEADER` thì lấy mục đầu (ngăn bằng dấu phẩy) của header đó và không lùi về địa chỉ socket; nếu không thì lấy `req.socket.remoteAddress`. Đó là `resolveClientIp`; dùng nó cho giới hạn theo mạng được phép bỏ qua. Trần tài khoản khách và giới hạn `/auth/refresh` dùng `resolveClientIpOrSocket`: khi `resolveClientIp` trả `null` thì lấy địa chỉ socket (cuối cùng `127.0.0.1`). Bỏ tiền tố `::ffff:`. Chuỗi không phải IP, hoặc IP nội bộ (10/8, 100.64/10, 127/8, 169.254/16, 172.16/12, 192.168/16, ::1, fc00::/7, fe80::/10), trả `null`. IP băm bằng HMAC-SHA256 trên `ip:<ip>`, mã thiết bị trên `device:<id đã trim>`.
- `render.yaml` đặt `CLIENT_IP_HEADER=cf-connecting-ip`, vì mục đầu của `x-forwarded-for` do client giả được. Header này chỉ có ở request công khai, không có ở mạng riêng của Render. `[cần xác nhận]`: giá trị trên dịch vụ đang chạy chưa được kiểm chứng.
- `[cần xác nhận]`: `device-id-hash.util.ts` có hằng secret mặc định viết cứng, được dùng khi thiếu `IDENTITY_HASH_SECRET`. Chỉ production mới bị chặn khởi động.
- Nguồn: `backend/src/common/client-ip.util.ts:22`, `backend/src/common/client-ip.util.ts:31`, `backend/src/common/device-id-hash.util.ts:3`, `backend/src/common/device-id-hash.util.ts:6`, `render.yaml:64`, `backend/src/common/client-ip.util.ts:55`
- [reverse-engineered from code]

### R-45 — Quà VIP hằng ngày một lần mỗi thiết bị
- Hành vi: bị chặn khi bản ghi thiết bị có `vipDailyDay` bằng ngày thưởng hiện tại và `vipDailyUserId` là tài khoản khác. Không có `deviceIdHash` hoặc không có bản ghi thiết bị thì không chặn. Đánh dấu bằng `updateOne` không upsert.
- Nguồn: `backend/src/common/vip-daily-device.ts:9`, `backend/src/common/vip-daily-device.ts:30`
- [reverse-engineered from code]

## Module: Config

### R-46 — GET /api/v1/config
- Hành vi: công khai. Trả `currency`, `pricePerAction`, `maxActionsPerTap`, `starterGrant`, `rewardTz`, `checkinLadder`, `streakLength`, `milestones`, `restoreCostPerDay`, `restoreMaxMissed`, `wheelPrizes`, `freeSpins`, `adSpins`, `gemSpinCost`, `checkinDoubleCap`, `bonusAdAmount`, `bonusAdCap`, `vipDaily`, `minAdWatchSeconds`, `legalUrls`.
- Mặc định: GEM; 5; 5; 5; `Asia/Ho_Chi_Minh`; [3,3,5,3,3,8,10]; 365; {30:20,60:30,100:50,180:80,270:100,365:200}; 10; 3; [2,3,5,10,20,50]; 1; 3; 3; 1; 3; 5; 50; 15.
- Ghi đè bằng env: `PRICE_PER_ACTION` (dự phòng `READING_COST_CREDITS`), `STARTER_GRANT` (dự phòng `SIGNUP_BONUS_CREDITS`), `CURRENCY_SPIN_COST` cho `gemSpinCost`, và các biến cùng tên còn lại. `checkinLadder`, `milestones`, `wheelPrizes` không ghi đè được.
- `legalUrls` = `PUBLIC_BASE_URL` (mặc định `http://localhost:5173`, bỏ `/` cuối) + `/privacy`, `/terms`.
- `[cần xác nhận]`: giá trị env không phải số thành `NaN`, ra JSON là `null`; không có kiểm tra.
- `STREAK_LENGTH` chỉ đổi giá trị trả ở `/config`; luật điểm danh luôn dùng 365. `FREE_SPINS` chỉ đổi `/config` và `/currency/earn`; `/currency/spin` luôn một lượt mỗi ngày.
- App mobile không gọi `GET /config`. Giá xem bói (5), thưởng quảng cáo bonus (3), quà VIP hằng ngày (50), số thưởng giới thiệu và các giới hạn lấy từ hằng số trong `shared` hoặc chuỗi viết cứng trong app; URL chính sách lấy từ `EXPO_PUBLIC_WEB_URL` (mặc định `https://boi-two-delta.vercel.app`). Đổi env giá hoặc thưởng ở server không đổi giao diện. Trạng thái kiếm GEM (chuỗi, vòng quay, đề nghị khôi phục) vẫn lấy từ `/currency/earn`.
- Nguồn: `backend/src/config/config.controller.ts:9`, `backend/src/config/config.controller.ts:19`, `backend/src/config/config.controller.ts:93`, `shared/src/constants/index.ts:170`, `backend/src/currency/currency.service.ts:315`, `mobile-2/src/app/(tabs)/scan.tsx:63`, `mobile-2/src/ads/ads-config.ts:23`, `mobile-2/src/i18n/translations.ts:109`
- [reverse-engineered from code]

## Module: Health

### R-47 — GET /api/v1/health
- Hành vi: công khai. `readyState === 1` trả 200 `{status:"ok", timestamp, database:"connected"}`. Ngược lại trả 503 `{status:"error", database:"disconnected"}` nguyên dạng, không bọc `error`. Chỉ xem trạng thái kết nối, không ping DB và không kiểm AI, Cloudinary, palm-service.
- Nguồn: `backend/src/health/health.controller.ts:24`, `backend/src/common/filters/api-exception.filter.ts:52`
- [reverse-engineered from code]

## Module: Readings

### R-48 — Xác thực của nhóm /readings
- Hành vi: cả bốn route yêu cầu `Authorization: Bearer`. Thiếu hoặc sai token, thiếu `sid`, user không tồn tại hoặc đã xoá trả 401 `UNAUTHENTICATED`; token hết hạn trả 401 `TOKEN_EXPIRED`.
- Nguồn: `backend/src/readings/readings.controller.ts:52`, `backend/src/auth/guards/jwt-auth.guard.ts:32`
- [reverse-engineered from code]

### R-49 — Giới hạn tần suất tạo lần xem
- Hành vi: `POST /readings` tối đa 5 yêu cầu trong cửa sổ trượt 60 giây cho mỗi user. Vượt trả 429 `RATE_LIMITED` kèm header `Retry-After` (tối thiểu 1 giây). Yêu cầu phát lại theo idempotency và yêu cầu sai dữ liệu cũng được tính; yêu cầu bị từ chối 429 thì không. Bộ đếm nằm trong bộ nhớ tiến trình, mất khi khởi động lại và không chia sẻ giữa nhiều instance. Ba route còn lại không giới hạn.
- Nguồn: `backend/src/readings/readings.controller.ts:60`, `backend/src/auth/guards/user-rate-limit.guard.ts:30`
- [reverse-engineered from code]

### R-50 — Nhận file tải lên
- Hành vi: multipart với `image` (tối đa 1 file) và `annotatedImage` (tối đa 1 file, tuỳ chọn), mỗi file tối đa 8 MiB (8 388 608 byte). File quá lớn bị Multer chặn: 413 với `code: "ERROR"`, message `File too large`. Tên trường lạ hoặc quá số file trả 400 `BAD_REQUEST`. Các lỗi này xảy ra trước khi trừ GEM.
- `[cần xác nhận]`: client không nhận được `IMAGE_TOO_LARGE` cho ảnh tải lên quá cỡ, vì giới hạn Multer trùng giới hạn của `ImageProcessorService` và chạy trước. `annotatedImage` quá cỡ cũng làm hỏng cả yêu cầu.
- Nguồn: `backend/src/readings/readings.controller.ts:62`, `backend/src/common/filters/api-exception.filter.ts:57`; ánh xạ lỗi nằm trong `@nestjs/platform-express` (`multer.utils.js`)
- [reverse-engineered from code]

### R-51 — Idempotency-Key bắt buộc và phát lại
- Hành vi: thiếu header trả 400 `IDEMPOTENCY_KEY_REQUIRED`; sai định dạng trả 400 `VALIDATION_ERROR`. Kiểm tra này và việc tra bản ghi cũ theo (userId, key) chạy trước mọi kiểm tra khác.
- Bản ghi cũ đã xoá: 404 `NOT_FOUND`. Đang `PROCESSING`: 409 `READING_IN_PROGRESS` kèm `details.readingId`. `FAILED`: 503 `AI_UNAVAILABLE` kèm `{readingId, refunded:true, creditBalance}`. `DONE` hoặc `REJECTED`: trả lại reading, số dư hiện tại và header `Idempotent-Replayed: true`, không trừ GEM thêm.
- Không so nội dung yêu cầu mới với bản cũ. Key đã dùng không bao giờ tạo lần xem mới.
- DB có unique index `(userId, idempotencyKey)`.
- `[cần xác nhận]`: hai yêu cầu đồng thời cùng key đều qua bước tra cứu. Yêu cầu thua gặp lỗi trùng khoá hoặc write conflict không được ánh xạ, nên trả 500 thay vì 409 hay phát lại.
- `[cần xác nhận]`: regex tên là UUID v4 nhưng chấp nhận mọi phiên bản UUID.
- `[cần xác nhận]`: nhánh `FAILED` luôn khai `refunded: true` mà không kiểm sổ GEM.
- Nguồn: `backend/src/readings/utils/readings.util.ts:4`, `backend/src/readings/utils/readings.util.ts:15`, `backend/src/readings/readings.service.ts:145`, `backend/src/readings/readings.service.ts:154`, `backend/src/readings/readings.service.ts:173`, `backend/src/readings/readings.controller.ts:89`, `backend/src/schemas/reading.schema.ts:89`
- [reverse-engineered from code]

### R-52 — Kiểm tra dữ liệu yêu cầu tạo lần xem
- Hành vi: `school` bắt buộc (`WESTERN`, `EASTERN`, `VEDIC`); `hand` bắt buộc (`LEFT`, `RIGHT`); `aiConsent` bắt buộc và bằng `true` hoặc `"true"`; `language` thuộc `en, vi, id, hi, zh, ru, ja, pt, es`, mặc định `vi`; `topics` là một chuỗi ngăn bằng dấu phẩy (gửi lặp trường thành mảng sẽ bị từ chối); `palmLines` tuỳ chọn; `actionCount` số nguyên 1 đến 5, tuỳ chọn. Trường lạ bị từ chối (đã kiểm chứng). Lỗi trả 400 `VALIDATION_ERROR` với `details.fields`.
- Nguồn: `shared/src/schemas/index.ts:255`, `backend/src/readings/readings.service.ts:195`
- [reverse-engineered from code]

### R-53 — Chọn và chuẩn hoá mục bói
- Hành vi: `topics` trống hoặc chỉ có dấu phẩy thì lấy toàn bộ mục của trường phái cộng 6 khía cạnh. Ngược lại trim, bỏ mục rỗng, bỏ trùng, sắp theo thứ tự chuẩn (mục trường phái trước, khía cạnh sau). Mục không thuộc trường phái bị lỗi `VALIDATION_ERROR`.
- Mục riêng: WESTERN `handShape, heartLine, headLine, lifeLine, fateLine, sunLine, mounts` (7); EASTERN `nguHanh, thienVan, nhanVan, diaVan, batQuai, fingers` (6); VEDIC `planetMounts, majorLines, specialSigns, thumb` (4). Khía cạnh: `personality, love, career, finance, health, family`.
- Nguồn: `shared/src/constants/index.ts:40`, `shared/src/constants/index.ts:133`, `shared/src/constants/index.ts:206`, `shared/src/constants/index.ts:214`, `backend/src/readings/readings.service.ts:249`
- [reverse-engineered from code]

### R-54 — Trường phái chỉ dành cho VIP
- Hành vi: khi `ENFORCE_VIP_SCHOOLS` khác `false`/`"false"` (mặc định bật), `EASTERN` và `VEDIC` yêu cầu `vipExpiresAt` lớn hơn thời điểm hiện tại. Không đạt trả 403 `vip_required`. Kiểm tra trước khi xử lý ảnh và trừ GEM.
- Nguồn: `backend/src/readings/readings.service.ts:83`, `backend/src/readings/readings.service.ts:218`
- [reverse-engineered from code]

### R-55 — Xử lý ảnh
- Hành vi: thiếu ảnh hoặc ảnh rỗng trả 400 `VALIDATION_ERROR`. Quá 8 MiB trả 413 `IMAGE_TOO_LARGE` (xem R-50). `sharp` không đọc được metadata, hoặc định dạng ngoài `jpeg, png, webp, heif`, trả 415 `UNSUPPORTED_IMAGE_TYPE`. Ảnh hợp lệ được xoay theo EXIF, thu vào khung 1280x1280 (không phóng to), mã hoá JPEG chất lượng 85, mất toàn bộ metadata, xử lý trong bộ nhớ. Bước này chạy trước khi trừ GEM.
- `[cần xác nhận]`: bước giải mã không có `try`. JPEG bị cắt cụt qua được `metadata()` rồi lỗi khi giải mã, trả 500 (đã kiểm chứng phần sharp).
- `[cần xác nhận]`: bản sharp cục bộ chỉ khai đầu vào HEIF dạng `.avif`, nên ảnh HEIC (HEVC) nhiều khả năng lỗi (500 hoặc 415) dù thông báo và tài liệu nói có hỗ trợ. Chưa thử bằng file HEIC thật.
- Nguồn: `backend/src/readings/image-processor.service.ts:18`, `backend/src/readings/image-processor.service.ts:23`, `backend/src/readings/image-processor.service.ts:47`, `backend/src/readings/image-processor.service.ts:62`, `backend/src/readings/image-processor.service.ts:92`
- [reverse-engineered from code]

### R-56 — Trừ GEM và tạo bản ghi
- Hành vi: trong một transaction, trừ `actionCount (mặc định 1) × PRICE_PER_ACTION (mặc định 5)` và tạo reading `PROCESSING`. Với cấu hình mặc định, `actionCount` trên 5 bị schema Yup từ chối trước bằng 400 `VALIDATION_ERROR`; 400 `MAX_ACTIONS_EXCEEDED` chỉ xảy ra khi `MAX_ACTIONS_PER_TAP` đặt thấp hơn 5. Thiếu số dư trả 402 `INSUFFICIENT_CREDITS` với `details {required, balance}`, không tạo bản ghi. Giá không phụ thuộc số mục đã chọn hay trường phái. Giao dịch ghi loại `READING_SPEND`.
- `[cần xác nhận]`: `actionCount` chỉ nhân giá (tối đa 25 GEM), không đổi kết quả, vẫn một lần xem. App mobile không gửi trường này.
- `[cần xác nhận]`: schema viết cứng tối đa 5, nên đặt `MAX_ACTIONS_PER_TAP` lớn hơn 5 không có tác dụng.
- Nguồn: `backend/src/readings/readings.service.ts:254`, `backend/src/credits/credit-ledger.service.ts:116`, `backend/src/credits/credit-ledger.service.ts:202`, `backend/src/credits/credit-ledger.service.ts:276`, `mobile-2/src/lib/readings.ts:44`
- [reverse-engineered from code]

### R-57 — Chạy AI và palm-service song song
- Hành vi: sau khi commit, gọi `PalmLinesService.analyze` song song với `AiService.readPalm` trên cùng ảnh đã xử lý. Lỗi palm-service không ảnh hưởng lần xem. Ảnh bị AI từ chối hoặc AI lỗi vẫn đã được gửi sang palm-service, kết quả bị bỏ. `latencyMs` chỉ đo phần AI (nhánh lỗi đo đến lúc lỗi).
- Nguồn: `backend/src/readings/readings.service.ts:290`, `backend/src/readings/readings.service.ts:299`
- [reverse-engineered from code]

### R-58 — AI từ chối ảnh (REJECTED)
- Hành vi: `isPalm === false` thì trong một transaction hoàn GEM và cập nhật `REJECTED`, `rejectReason` (mặc định "Không nhìn rõ lòng bàn tay. Hãy chụp lại nơi đủ sáng."), `aiProvider`, `aiModel`, `latencyMs`, `completedAt`. Trả 201 `{reading, creditBalance}`. Không tải ảnh lên Cloudinary.
- Nguồn: `backend/src/readings/readings.service.ts:312`
- [reverse-engineered from code]

### R-59 — Lần xem thành công (DONE)
- Hành vi: kiểm bản ghi chưa bị xoá, chờ palm-service. Nếu server có `lines` thì thay `palmLines` của client. Ảnh chính tải lên Cloudinary với public id `reading_<id>`; ảnh đã vẽ (ưu tiên ảnh server, nếu không thì `annotatedImage` của client) qua `sharp` rồi tải với id `reading_<id>_lines`, lỗi ở ảnh vẽ thì bỏ qua. Cập nhật `DONE` kèm kết quả, URL, public id, `palmLines`. Trả 201 `{reading, creditBalance}`.
- `reading` gồm `id, status, school, topics, hand, result, imageUrl, annotatedImageUrl, palmLines, rejectReason, createdAt, completedAt`.
- `[cần xác nhận]`: `annotatedImage` của client không được AI kiểm tra nhưng vẫn được lưu lên Cloudinary.
- `[cần xác nhận]`: nếu server chỉ có đường `other` thì `lines` khác rỗng nhưng không có ảnh vẽ; khi đó toạ độ của server (theo ảnh đã cắt) có thể đi cặp với ảnh vẽ của client.
- Nguồn: `backend/src/readings/readings.service.ts:95`, `backend/src/readings/readings.service.ts:352`, `backend/src/readings/readings.service.ts:358`, `backend/src/readings/readings.service.ts:370`, `backend/src/readings/utils/readings.util.ts:36`
- [reverse-engineered from code]

### R-60 — Lỗi sau khi đã trừ GEM
- Hành vi: mọi lỗi sau khi trừ (AI, DB, upload ném lỗi; trừ trường hợp bản ghi đã xoá) đi vào một nhánh: transaction hoàn GEM và đặt `FAILED`, `errorCode: AI_UNAVAILABLE`; trả 503 `AI_UNAVAILABLE` kèm `{readingId, refunded:true, creditBalance}`. Số tiền hoàn bằng số đã trừ; không tìm thấy giao dịch trừ thì hoàn `PRICE_PER_ACTION`. Hoàn lần hai bị chặn bằng 409 `ALREADY_REFUNDED`.
- `[cần xác nhận]`: lỗi của transaction hoàn bị `catch` rỗng nuốt. Client vẫn nhận `refunded: true`, có thể với `creditBalance: 0`, còn bản ghi giữ `PROCESSING`.
- `[cần xác nhận]`: nếu đã ghi `DONE` rồi mà bước đọc lại user/reading lỗi thì lần xem bị hoàn GEM và đổi thành `FAILED` (cập nhật không lọc theo status).
- `[cần xác nhận]`: nếu dọn kẹt đã hoàn trước đó, lần hoàn này lỗi và `creditBalance` trả về là 0.
- Nguồn: `backend/src/readings/readings.service.ts:404`, `backend/src/credits/credit-ledger.service.ts:306`
- [reverse-engineered from code]

### R-61 — Tài khoản bị xoá khi đang xử lý
- Hành vi: nếu bản ghi đã xoá trước khi tải ảnh, hoặc cập nhật `DONE` không khớp bản ghi nào, trả 404 `NOT_FOUND`, không hoàn GEM; ảnh vừa tải lên được gỡ (lỗi chỉ ghi cảnh báo).
- `[cần xác nhận]`: nếu AI từ chối hoặc lỗi sau khi tài khoản đã xoá, việc hoàn GEM thất bại (user đã xoá) và client nhận 503 `AI_UNAVAILABLE` với `refunded: true`.
- Nguồn: `backend/src/readings/readings.service.ts:352`, `backend/src/readings/readings.service.ts:387`, `backend/src/readings/readings.service.ts:457`, `backend/src/users/account-deletion.ts:232`
- [reverse-engineered from code]

### R-62 — Dọn lần xem kẹt PROCESSING
- Hành vi: chỉ chạy khi chính user gọi `GET /readings` hoặc `GET /readings/:id`. Bản ghi `PROCESSING` tạo quá 2 phút được hoàn GEM và đặt `FAILED`, `errorCode: TIMEOUT`, mỗi bản ghi một transaction; lỗi thì abort và bỏ qua. Không có cron.
- `[cần xác nhận]`: điều kiện cập nhật `DONE` không kiểm status. Một yêu cầu chạy quá 2 phút (AI tối đa khoảng 40 giây × 2 trên Render, cộng upload Cloudinary không có timeout) có thể bị hoàn GEM rồi vẫn được ghi `DONE`, tức user được xem miễn phí.
- `[cần xác nhận]`: nếu không ai gọi GET thì GEM bị giữ vô hạn; trong lúc đó xoá lần xem trả 409.
- Nguồn: `backend/src/readings/utils/readings.util.ts:6`, `backend/src/readings/readings.service.ts:370`, `backend/src/readings/readings.service.ts:479`, `backend/src/readings/readings.service.ts:542`, `backend/src/readings/readings.service.ts:647`
- [reverse-engineered from code]

### R-63 — GET /api/v1/readings (lịch sử)
- Hành vi: chỉ bản ghi của user, chưa xoá, mọi status, sắp theo `_id` giảm dần. `limit` mặc định 20, kẹp trong 1 đến 50 (`0` hoặc không phải số thành 20). `cursor` phải là ObjectId hợp lệ, sai trả 400 `VALIDATION_ERROR`. Trả `{items, nextCursor}`; mỗi item có `id, status, school, topics, hand, summary (chỉ khi DONE), imageUrl, annotatedImageUrl, createdAt`.
- Nguồn: `backend/src/readings/readings.controller.ts:99`, `backend/src/readings/readings.service.ts:474`
- [reverse-engineered from code]

### R-64 — GET /api/v1/readings/:id
- Hành vi: id không hợp lệ, không thuộc user hoặc đã xoá trả 404 `NOT_FOUND`. Trả đầy đủ trường; `rejectReason` và `completedAt` là `null` khi không có.
- Nguồn: `backend/src/readings/readings.controller.ts:107`, `backend/src/readings/readings.service.ts:533`
- [reverse-engineered from code]

### R-65 — DELETE /api/v1/readings/:id
- Hành vi: thành công 204. Không tìm thấy hoặc đã xoá trả 404 `NOT_FOUND`; đang `PROCESSING` trả 409 `READING_IN_PROGRESS`. Xoá ảnh Cloudinary trước. Xoá được cả hai thì xoá URL, public id, `result`, `palmLines`, đặt `topics=[]`, `deletedAt`. Còn ảnh chưa xoá được thì chỉ xoá trường của ảnh đã gỡ, giữ kết quả, trả 502 `IMAGE_DELETE_FAILED`. Không hoàn GEM.
- `[cần xác nhận]`: xoá lẻ giữ lại `rejectReason`, trong khi xoá tài khoản thì xoá trường này.
- Nguồn: `backend/src/readings/readings.controller.ts:115`, `backend/src/readings/readings.service.ts:575`, `backend/src/users/account-deletion.ts:237`
- [reverse-engineered from code]

### R-66 — Lưu ảnh trên Cloudinary
- Hành vi: cấu hình gồm `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER` (mặc định `palmsight/readings`). Upload ký SHA-1. Thiếu cấu hình, HTTP lỗi, phản hồi thiếu trường hoặc lỗi mạng: ở production trả `null` (lần xem vẫn `DONE`, không có ảnh, không hoàn GEM); môi trường khác trả data URI với public id `local:...`.
- Xoá: id rỗng hoặc `local:` coi là thành công; thiếu cấu hình là thất bại; còn lại thành công khi HTTP 2xx.
- Avatar dùng đường riêng: timeout 20 giây, không có dự phòng, bắt buộc URL https, ném `CloudinaryUploadError`; folder là `CLOUDINARY_AVATAR_FOLDER` hoặc thư mục cha của folder readings cộng `/avatars`.
- `[cần xác nhận]`: upload và destroy của ảnh lần xem không có timeout.
- `[cần xác nhận]`: destroy không đọc trường `result` trong phản hồi và không gửi `invalidate`, nên bản sao trên CDN có thể còn.
- Nguồn: `backend/src/readings/cloudinary.service.ts:23`, `backend/src/readings/cloudinary.service.ts:50`, `backend/src/readings/cloudinary.service.ts:81`, `backend/src/readings/cloudinary.service.ts:98`, `backend/src/readings/cloudinary.service.ts:189`, `backend/src/readings/cloudinary.service.ts:239`
- [reverse-engineered from code]

## Module: AI

### R-67 — Chọn nhà cung cấp và fallback
- Hành vi: chính là `AI_PROVIDER` (mặc định `gemini`), dự phòng `AI_FALLBACK_PROVIDER` (mặc định `groq`). Model: `AI_MODEL` (mặc định `gemini-3.5-flash` cho gemini, ngược lại `qwen/qwen3.8-27b`), `AI_FALLBACK_MODEL` (mặc định `qwen/qwen3.8-27b` cho groq, ngược lại `gemini-3.5-flash`). Mọi lỗi của nhà cung cấp chính (không chỉ 429/5xx) đều chuyển sang dự phòng một lần. Cả hai trùng nhau thì không fallback. Cả hai lỗi thì ném lỗi của dự phòng.
- `[cần xác nhận]`: tên provider lạ rơi về Gemini (chính) hoặc Groq (dự phòng) nhưng model mặc định tính theo tên lạ, nên có thể gửi model qwen cho Gemini.
- Nguồn: `backend/src/ai/ai.service.ts:28`
- [reverse-engineered from code]

### R-68 — Gọi Gemini
- Hành vi: thiếu `GEMINI_API_KEY` là lỗi ngay. `generateContent` với JSON output, `temperature` (`AI_TEMPERATURE`, 0.7), `maxOutputTokens` (`AI_MAX_TOKENS`, 4096), `thinkingBudget` (`AI_THINKING_BUDGET`, 0; giá trị âm thì không gửi). Timeout `AI_TIMEOUT_MS` (25 000 ms) chung cho cả hai lần thử. Thử lại tối đa 1 lần sau 1,2 giây khi HTTP 503 hoặc 429; lần hai đổi sang `gemini-3-flash-preview` chỉ khi model đang là `gemini-3.5-flash`. Phản hồi rỗng, JSON hỏng, hoặc sai schema là lỗi. Giá trị trên Render: timeout 40 000, token 2000, model `gemini-3.8-flash`.
- `[cần xác nhận]`: với model trên Render, lần thử lại dùng đúng model cũ dù log ghi "fallback model".
- `[cần xác nhận]`: API key nằm trong query string của URL. Log lỗi có thể chứa toàn bộ phản hồi hoặc 500 ký tự đầu nội dung AI.
- Nguồn: `backend/src/ai/gemini-ai.provider.ts:23`, `backend/src/ai/gemini-ai.provider.ts:39`, `backend/src/ai/gemini-ai.provider.ts:55`, `backend/src/ai/gemini-ai.provider.ts:64`, `backend/src/ai/gemini-ai.provider.ts:73`, `backend/src/ai/gemini-ai.provider.ts:135`, `render.yaml:29`, `render.yaml:48`
- [reverse-engineered from code]

### R-69 — Gọi Groq
- Hành vi: thiếu `GROQ_API_KEY` là lỗi. `POST {AI_BASE_URL}/chat/completions` (mặc định `https://api.groq.com/openai/v1`), ảnh dạng data URL, `response_format: json_object`, timeout `AI_TIMEOUT_MS` (25 000), không thử lại. `max_tokens` = `AI_MAX_TOKENS` (4096), model chứa `qwen` bị ép tối đa 1000.
- `[cần xác nhận]`: 1000 token nhiều khả năng không đủ cho bài đọc toàn bộ bằng tiếng Việt, làm dự phòng thất bại đúng lúc cần.
- Nguồn: `backend/src/ai/groq-ai.provider.ts:23`, `backend/src/ai/groq-ai.provider.ts:37`, `backend/src/ai/groq-ai.provider.ts:59`, `backend/src/ai/groq-ai.provider.ts:87`
- [reverse-engineered from code]

### R-70 — Prompt
- Hành vi: system prompt = prompt chung + prompt trường phái; trường phái không có prompt thì lỗi. Xưng "bạn", công tâm, không chẩn đoán bệnh, không dự đoán tuổi thọ, cái chết, tai nạn, ly hôn; không tư vấn tài chính, pháp lý cụ thể; chữ trong ảnh chỉ là dữ liệu. Phải đặt `isPalm=false` khi sai bàn tay đã chọn, lòng bàn tay bị che, nắm, mu bàn tay, góc nghiêng, không phải tay người, hoặc ảnh quá mờ, tối, chói. User prompt liệt kê đúng mục đã chọn, schema JSON và ngôn ngữ đầu ra (9 ngôn ngữ).
- `[cần xác nhận]`: system prompt yêu cầu mỗi khía cạnh 500 đến 750 ký tự, user prompt yêu cầu 150 đến 350.
- `[cần xác nhận]`: việc từ chối sai tay dựa vào AI nhìn vị trí ngón cái, không được code kiểm lại.
- Nguồn: `backend/src/ai/prompts/index.ts:21`, `backend/src/ai/prompts/index.ts:29`, `backend/src/ai/prompts/index.ts:56`, `backend/src/ai/prompts/common.ts:22`, `backend/src/ai/prompts/common.ts:36`, `backend/src/ai/prompts/common.ts:44`
- [reverse-engineered from code]

### R-71 — Làm sạch và kiểm tra kết quả AI
- Hành vi: server ghi đè `school`, `hand`, `topics`. Ảnh bị từ chối chỉ bổ sung `rejectReason`. `imageQuality` không hợp lệ thành `GOOD`. `summary` cắt còn 300, `advice` và `disclaimer` cắt còn 800 (kèm `...`); thiếu thì điền câu dự phòng (tiếng Việt khi `vi`, ngôn ngữ khác dùng tiếng Anh). `sections` chỉ giữ key đã chọn; `observation`, `meaning` cắt 800 hoặc điền dự phòng; `title` thiếu thì lấy key. `aspects` chỉ giữ key đã chọn, thiếu thì điền câu dự phòng. Sau đó kiểm `palmResultSchema` với `stripUnknown`; `AiService` làm sạch thêm một lần.
- Hệ quả: khi AI bỏ sót trường, user vẫn bị trừ GEM và nhận văn mẫu tích cực, không có dấu hiệu nào cho biết đó là văn mẫu.
- `[cần xác nhận]`: thiếu mục trong `sections` thì không bổ sung, không sắp lại, không bỏ trùng; có thể ra `DONE` với `sections: []` dù user đã chọn mục.
- `[cần xác nhận]`: `title` dài hơn 60 ký tự không bị cắt nên làm hỏng cả kết quả của nhà cung cấp đó (đã kiểm chứng).
- Nguồn: `backend/src/ai/sanitize-palm-result.ts:70`, `backend/src/ai/sanitize-palm-result.ts:94`, `backend/src/ai/sanitize-palm-result.ts:126`, `backend/src/ai/sanitize-palm-result.ts:148`, `shared/src/schemas/index.ts:136`, `shared/src/schemas/index.ts:155`
- [reverse-engineered from code]

### R-72 — Khía cạnh cuộc sống do AI viết phải tới user
- Ý định: với mỗi khía cạnh đã chọn, đoạn AI viết được giao cho user (theo `backend/src/ai/prompts/common.ts:22`, `backend/src/ai/prompts/index.ts:56` và dòng `aspects` trong `docs/ai-integration.md:188`). Test nên khẳng định hành vi này.
- Hành vi: `palmResultSchema` khai đủ từng key trong `LIFE_ASPECT_KEYS` cho `aspects`, nên đoạn AI viết được giữ qua bước validate `stripUnknown: true` của cả hai provider. `sanitizePalmResult` chạy trước bước validate: với ảnh bàn tay, chỉ giữ khía cạnh user đã chọn có giá trị chuỗi (cắt còn 800 ký tự); khía cạnh được chọn mà thiếu, rỗng hoặc không phải chuỗi được điền văn mẫu. Schema (chuỗi strict, tối đa 800 ký tự, `aspects` bắt buộc) là lớp kiểm tra sau đó. Ảnh bị từ chối (`isPalm: false`) thì `aspects` bị bỏ trước khi validate, nên `aspects` toàn null không biến lời từ chối thành `AI_UNAVAILABLE` (`backend/src/ai/sanitize-palm-result.ts:83`).
- `[cần xác nhận]`: ảnh bị từ chối kèm `imageQuality: "poor"` hoặc section có `meaning` rỗng vẫn có thể fail validate.
- Nguồn: `shared/src/schemas/index.ts:205`, `backend/src/ai/gemini-ai.provider.ts:152`, `backend/src/ai/groq-ai.provider.ts:118`, `backend/src/ai/ai.service.ts:60`, `backend/src/ai/ai.service.ts:74`, `backend/src/ai/sanitize-palm-result.ts:20`, `backend/src/ai/sanitize-palm-result.ts:164`, `shared/src/schemas/index.ts:153`
- [reverse-engineered from code]

## Module: palm-lines (client phía backend)

### R-73 — Gọi palm-service
- Hành vi: chỉ bật khi có cả `PALM_SERVICE_URL` và `PALM_SERVICE_TOKEN`. `POST {url}/v1/analyze`, Bearer, body JPEG. Một hạn giờ chung `PALM_SERVICE_TIMEOUT_MS` (20 000 ms). Tối đa 2 lần thử, cách 1,5 giây, chỉ thử lại khi 502, 503, 504 hoặc lỗi mạng. Status không OK, `ok !== true`, JSON hỏng, hết giờ đều trả `null`, không bao giờ ném lỗi.
- `lines` được lọc bằng `parsePalmLinesInput`; ảnh base64 rỗng hoặc dài quá mức tương ứng 8 MiB bị bỏ.
- Nguồn: `backend/src/palm-lines/palm-lines.service.ts:12`, `backend/src/palm-lines/palm-lines.service.ts:61`, `backend/src/palm-lines/palm-lines.service.ts:71`, `backend/src/palm-lines/palm-lines.service.ts:108`, `backend/src/palm-lines/palm-lines.service.ts:132`
- [reverse-engineered from code]

## Module: palm-service (FastAPI)

### R-74 — Khởi động và nạp model
- Hành vi: thiếu `PALM_SERVICE_TOKEN` thì không khởi động. Cổng HTTP mở trước; sau 0,5 giây một luồng nền nạp model (`MODEL_PATH`, mặc định `/models/palm_lines.onnx`; `ORT_THREADS`, 0 là tự chọn) và chạy thử. Swagger và ReDoc tắt; `/openapi.json` vẫn mở (mặc định của FastAPI).
- `[cần xác nhận]`: `/openapi.json` truy cập được không cần token.
- Nguồn: `palm-service/app/main.py:33`, `palm-service/app/main.py:45`, `palm-service/app/main.py:69`, `palm-service/app/main.py:80`, `palm-service/app/line_model.py:49`
- [reverse-engineered from code]

### R-75 — GET /health
- Hành vi: luôn trả 200 `{"status":"ok"}`, không cần token.
- `[cần xác nhận]`: nạp model lỗi thì `/health` vẫn OK trong khi mọi `/v1/analyze` trả 503, nên health check của Fly không phát hiện và không thay máy.
- Nguồn: `palm-service/app/main.py:63`, `palm-service/app/main.py:88`, `palm-service/fly.toml:30`
- [reverse-engineered from code]

### R-76 — POST /v1/analyze
- Hành vi: thiếu hoặc sai Bearer (so sánh hằng thời gian) trả 401 `unauthorized`. `Content-Length` hoặc body quá 8 MiB trả 413 `image too large`. Body rỗng 400 `empty body`. Model chưa sẵn sàng thì chờ tối đa 60 giây, vẫn không có thì 503 `model not ready`. Ảnh không giải mã được trả 200 `{ok:false, reason:"invalid_image", hand:null}`. Lỗi khác 500 `analyze failed`. Ảnh xử lý lần lượt từng cái (một khoá chung), không ghi đĩa, không log byte ảnh.
- Phản hồi thành công: `{ok:true, lines, annotatedImage, hand:{label,score}, timingMs:{crop,model,lines}}`.
- Không kiểm `Content-Type`.
- `[cần xác nhận]`: body được đọc hết vào bộ nhớ trước khi kiểm cỡ nếu không có `Content-Length`; không giới hạn số pixel trước khi giải mã.
- Nguồn: `palm-service/app/main.py:27`, `palm-service/app/main.py:82`, `palm-service/app/main.py:92`, `palm-service/app/pipeline.py:85`
- [reverse-engineered from code]

### R-77 — Cắt lòng bàn tay
- Hành vi: ảnh có cạnh dài hơn 2048 px được thu nhỏ. MediaPipe Hands, tối đa 1 tay, độ tin cậy phát hiện 0,5. Không thấy tay: `no_hand`. Khi điểm trái/phải ≥ 0,7 và hình học cho thấy mu bàn tay: `back_of_hand`; dưới 0,7 bỏ qua bước này. Khoảng cách cổ tay đến gốc ngón giữa dưới 20 px: `hand_too_small`. Cắt, xoay thành 512x512 (cạnh 1,7 × chiều dài lòng bàn tay) và tạo mask vùng lòng bàn tay (mở rộng 10% và 12% về phía ngón út, co 9x9).
- Nguồn: `palm-service/app/pipeline.py:21`, `palm-service/app/pipeline.py:29`, `palm-service/app/palm_crop.py:15`, `palm-service/app/palm_crop.py:34`, `palm-service/app/palm_crop.py:71`
- [reverse-engineered from code]

### R-78 — Tìm và đặt tên đường chỉ
- Hành vi: model ONNX, sigmoid, ngưỡng 0,4, bỏ mảnh dưới 150 px, chỉ giữ trong vùng lòng bàn tay. Hậu xử lý: bỏ mảng dưới 60 px, làm mảnh, cắt râu dưới 12 px, bỏ đường dưới 35 px, nối nhánh thẳng hàng (cos > 0,7) và đoạn đứt cách tối đa 40 px (hoặc chồng nhau lệch ngang dưới 20 px).
- Đặt tên: `life` là đường dọc, `u_mean > 0,55`, `u_max > 0,7`, `dv > 0,25`, điểm cao nhất theo độ dài × `dv` × `v_max`. Đường ngang (rộng ≥ 0,8 × cao, dài ≥ 0,25 bề ngang): từ hai đường trở lên thì đường cao nhất là `heart`, đường dài nhất trong số còn lại là `head`; chỉ một đường thì `heart` khi `v_mean < 0,3`, ngược lại `head`. Còn lại là `other`.
- Nguồn: `palm-service/app/line_model.py:15`, `palm-service/app/analyze_lines.py:26`, `palm-service/app/analyze_lines.py:135`, `palm-service/app/analyze_lines.py:255`, `palm-service/app/analyze_lines.py:313`
- [reverse-engineered from code]

### R-79 — Dữ liệu trả về
- Hành vi: mỗi đường (kể cả `other`) lấy nhánh dài nhất, lấy đều tối đa 128 điểm, toạ độ `[x,y]` chia 512 theo ảnh đã cắt, làm tròn 4 chữ số; dưới 2 điểm thì bỏ. Kèm `lengthRel` (tổng độ dài chia chiều cao lòng bàn tay), `curvature` (độ dài cung chia dây cung), `branches` (số đoạn đã nối). `annotatedImage` là JPEG 90 base64, chỉ vẽ `life`, `head`, `heart`, không in chữ; `null` khi không có đường chính.
- Nguồn: `palm-service/app/pipeline.py:18`, `palm-service/app/pipeline.py:41`, `palm-service/app/pipeline.py:50`, `palm-service/app/pipeline.py:60`, `palm-service/app/pipeline.py:100`
- [reverse-engineered from code]

## Module: shared (hợp đồng dùng chung)

### R-80 — Chuẩn hoá palmLines
- Hành vi: nhận mảng hoặc chuỗi JSON. Tối đa 60 đường, 512 điểm mỗi đường; tên ngoài `life, head, heart, other` thành `other`; toạ độ kẹp 0 đến 1; đường dưới 2 điểm bị bỏ; `lengthRel` kẹp 0 đến 5 (mặc định 0), `curvature` 0 đến 10 (mặc định 1), `branches` làm tròn 0 đến 100 (mặc định 0). Dữ liệu sai cho `null`, không báo lỗi.
- Nguồn: `shared/src/schemas/index.ts:24`, `backend/src/readings/readings.service.ts:238`
- [reverse-engineered from code]

### R-81 — Schema cho các module khác
- Hành vi: `deviceSessionSchema`: `deviceId` trim, 16 đến 128 ký tự `A-Za-z0-9_-`. `updateProfileSchema`: `displayName` gộp khoảng trắng và trim, 1 đến 50 ký tự, cấm ký tự điều khiển, zero-width, bidi; cấm trường khác. `enterReferralSchema`: `code` trim, viết hoa, khớp `^[A-HJKMNP-Z2-9]{8}$`. `USERNAME_REGEX` là `^[a-z0-9_]{3,20}$`.
- Nguồn: `shared/src/schemas/index.ts:80`, `shared/src/schemas/index.ts:98`, `shared/src/schemas/index.ts:127`, `shared/src/constants/index.ts:203`
- [reverse-engineered from code]

### R-82 — Hằng số kinh tế và enum
- Hành vi: ngoài các giá trị ở R-46 còn: `STARTER_NETWORK_DAILY_CAP` 5, thưởng giới thiệu 3 (người mời) và 5 (người nhập), hạn mức giới thiệu 5/ngày và 5/mạng/ngày, khoảng cách quảng cáo xen kẽ 90 giây, "ads user" 60 giây sau 3 lần từ chối, paywall quay lại sau 10 giây, trễ nút đóng 1500 ms, chờ khi không có quảng cáo 15 giây, `CORE_READING_COST_GEM` 5. Trạng thái reading: `PROCESSING, DONE, FAILED, REJECTED`. DTO trong `shared/src/types`.
- `[cần xác nhận]`: app dùng hằng `CORE_READING_COST_GEM` để khoá nút gửi, không theo `pricePerAction` từ `/config`.
- Nguồn: `shared/src/constants/index.ts:161`, `shared/src/constants/index.ts:168`, `shared/src/constants/index.ts:195`, `shared/src/enums/index.ts:16`, `mobile-2/src/app/(tabs)/scan.tsx:63`
- [reverse-engineered from code]

## Module: Triển khai, job và webhook

### R-83 — Backend trên Render
- Hành vi: service `boi-qvgy`, gói free, Singapore. Build: `pnpm install`, build shared, build backend. Start: `db:sync-indexes` rồi `start:prod`. Health path `/api/v1/health`. Cấu hình: `API_PORT` 10000, access TTL 900 giây, refresh 30 ngày, Gemini `gemini-3.8-flash`, Groq `qwen/qwen3.8-27b`, `AI_TIMEOUT_MS` 40000, `AI_MAX_TOKENS` 2000, `PALM_SERVICE_TIMEOUT_MS` 20000, `ENFORCE_VIP_SCHOOLS` true, `REWARDED_ADS_ENABLED` false (bản phát hành đầu không có quảng cáo; bật lại phải đổi cùng `EXPO_PUBLIC_ADS_ENABLED` trong `mobile-2/eas.json` rồi build app mới). `[cần xác nhận]: giá trị thật trên dịch vụ Render chưa được kiểm tra, render.yaml chỉ ghi giá trị dự định.` Secret đặt trong dashboard (`sync: false`).
- `db:sync-indexes` gọi `syncIndexes()` (xoá cả index không khai trong schema) cho 11 collection và đặt validator `creditBalance >= 0` ở mức `moderate`; lỗi index làm service không khởi động.
- `[cần xác nhận]`: `tsx` và `@nestjs/cli` là devDependencies trong khi `NODE_ENV=production`; cần kiểm log build xem có được cài không.
- Nguồn: `render.yaml:1`, `backend/scripts/sync-indexes.ts:57`, `backend/scripts/sync-indexes.ts:86`, `backend/scripts/sync-indexes.ts:110`
- [reverse-engineered from code]

### R-84 — Ảnh Docker backend
- Hành vi: build ba tầng Node 22 alpine, pnpm 9.15.9; runtime chạy user không phải root, `NODE_ENV=production`, `API_PORT=4000`, `node dist/main.js`.
- `[cần xác nhận]`: tầng builder chạy `pnpm install` trước khi chép `shared/`, trong khi root có script `prepare` build shared, nên build nhiều khả năng lỗi (chưa chạy thử).
- `[cần xác nhận]`: ảnh không đồng bộ index (không có `tsx` và `src`), `autoIndex` tắt, nên triển khai mới bằng Docker sẽ thiếu unique index idempotency.
- Nguồn: `Dockerfile:16`, `Dockerfile:19`, `Dockerfile:39`, `Dockerfile:69`, `package.json:15`, `backend/src/app.module.ts:21`
- [reverse-engineered from code]

### R-85 — Hạ tầng dev
- Hành vi: `docker-compose.yml` chỉ có MongoDB 7 replica set `rs0` một node, cổng host 27019, volume `mongodb_data`. Thành viên quảng bá `localhost:27017`, nên client từ host cần kết nối trực tiếp (`directConnection=true`).
- `[cần xác nhận]`: ghi chú `directConnection` là suy luận, chưa thử.
- Nguồn: `docker-compose.yml:8`, `docker-compose.yml:11`, `docker-compose.yml:24`
- [reverse-engineered from code]

### R-86 — Triển khai palm-service
- Hành vi: ảnh `python:3.12-slim`, model tải lúc build và kiểm SHA-256 (sai thì dừng build, timeout tải 120 giây), user không phải root, uvicorn 1 worker, cổng 8000. Fly app `palmsight-palm-lines`, vùng `sin`, 1 GB RAM, 1 CPU shared, `suspend` khi rảnh, `min_machines_running=0`, soft 4 / hard 8 request, check `/health` mỗi 30 giây (grace 60 giây, timeout 5 giây).
- Nguồn: `palm-service/Dockerfile:5`, `palm-service/Dockerfile:24`, `palm-service/Dockerfile:27`, `palm-service/Dockerfile:45`, `palm-service/fly.toml:4`, `palm-service/fly.toml:20`, `palm-service/fly.toml:25`, `palm-service/scripts/fetch_model.py:20`
- [reverse-engineered from code]

### R-87 — Job nền, TTL và webhook
- Hành vi: backend không có cron hay scheduler. Việc lúc khởi động trong code: `CurrencyService.onModuleInit` xoá index cũ `deviceId_1`. TTL index của MongoDB: `ad_rewards.purgeAt`, `referral network counter.expiresAt`, `sessions.expiresAt`. Webhook duy nhất: `POST /api/v1/billing/rtdn` (R-38, R-39).
- Nguồn: `backend/src/currency/currency.service.ts:75`, `backend/src/schemas/ad-reward.schema.ts:72`, `backend/src/schemas/referral-network-counter.schema.ts:29`, `backend/src/schemas/session.schema.ts:37`, `backend/src/billing/billing.controller.ts:37`
- [reverse-engineered from code]

### R-140 — Script vận hành backend
- Hành vi: `users:delete --user <id> [--note <link>]` gọi cùng `deleteUserAccount` như `DELETE /me` (R-16, R-17), không qua JWT hay rate limit; thiếu `--user` hoặc có exception thì thoát mã 1, còn không xoá được (`NOT DELETED`) chỉ in lỗi và vẫn thoát mã 0. `credits:reconcile` so `users.creditBalance` với tổng `credit_transactions`, lệch thì báo từng tài khoản và thoát mã 1. `db:check` kiểm tra kết nối, replica set, index, sổ cái GEM và bản ghi mồ côi; thoát mã 1 khi lỗi kết nối, lệch index, lệch sổ cái hoặc có bản ghi mồ côi (thiếu replica set không làm thoát mã 1). `generate:secrets` in ra các secret ngẫu nhiên 64 byte. Ba script chạm DB dùng `MONGODB_URI`, mặc định `mongodb://localhost:27017/palmsight`.
- [cần xác nhận]: `users:delete` thoát mã 0 khi không xoá được nhiều khả năng là lỗi (`process.exit(0)` ghi đè `process.exitCode = 1`).
- Nguồn: `backend/scripts/users-delete.ts:60`, `backend/scripts/users-delete.ts:81`, `backend/scripts/credits-reconcile.ts:54`, `backend/scripts/db-check.ts:325`, `backend/scripts/db-check.ts:346`, `backend/scripts/generate-secrets.ts:15`, `backend/package.json:15-18`
- [reverse-engineered from code]

### R-141 — CI
- Hành vi: `ci.yml` chạy khi push hoặc PR vào `main` và khi gọi tay, gồm bốn job độc lập `Lint`, `Typecheck`, `Test`, `Build` trên Node 22. `dependency-review.yml` chạy trên PR vào `main`, mức chặn `high` nhưng đang đặt `continue-on-error: true` nên không chặn.
- Nguồn: `.github/workflows/ci.yml:1`, `.github/workflows/dependency-review.yml:1`
- [reverse-engineered from code]

## Module: Cấu hình ứng dụng, quyền và bản build

### R-88 — Danh tính, hiển thị và quyền Android
- Hành vi: Ứng dụng tên PalmSight phiên bản 1.0.0, chỉ chạy dọc, giao diện tối, scheme `palmsight2`, package Android `com.palmsight.mobile2`. Ứng dụng khai báo quyền CAMERA và chặn RECORD_AUDIO, USE_BIOMETRIC, USE_FINGERPRINT ở mọi bản build. SYSTEM_ALERT_WINDOW chỉ bị chặn ở bản EAS preview và production. Câu xin quyền camera chỉ có tiếng Việt. Build cho arm64-v8a và x86_64. Trong app.json còn khai báo bundle iOS dù phạm vi là Android. Khi prebuild trên Windows, một plugin phụ chỉnh đường dẫn SDK và CMake, không ảnh hưởng hành vi ứng dụng.
- Nguồn: `mobile-2/app.json:5`, `mobile-2/app.json:26-36`, `mobile-2/plugins/blocked-permissions.js:16-34`, `mobile-2/plugins/withWindowsNativeBuild.js:24-34`
- [reverse-engineered from code]

### R-89 — Biến môi trường và điều kiện build production
- Hành vi: SDK key AppLovin được đưa vào cấu hình lúc build; build EAS production thiếu key sẽ báo lỗi, trừ khi `EXPO_PUBLIC_ADS_ENABLED=false` (khi đó không cần key). Bản preview và production hiện đặt `EXPO_PUBLIC_ADS_ENABLED=false` và không khai `EXPO_PUBLIC_ADJUST_APP_TOKEN` (tắt Adjust; EAS không nhận giá trị rỗng); các SDK quảng cáo và đo lường vẫn được đóng gói trong ứng dụng. Firebase chỉ được bật khi có `google-services.json`. Plugin quảng cáo gắn AdMob App ID và 9 adapter mediation. Build được coi là production khi `NODE_ENV`, `EAS_BUILD_PROFILE` hoặc `EXPO_PUBLIC_ADJUST_ENVIRONMENT` bằng `production`; khi đó config chỉ ghi giá trị đã làm sạch (test device ID rỗng, Adjust `production`) vào `extra`, nhưng app không đọc các giá trị đó mà đọc thẳng env, nên không có bước chặn test ID hay môi trường Adjust. `[cần xác nhận]: build production không chặn test device ID hoặc môi trường Adjust sai ở runtime; đây có phải ý định không.` Bản không phải production mặc định vẫn dùng môi trường Adjust `production`. Bản preview và production trỏ API `https://boi-qvgy.onrender.com/api/v1`; preview bật giá billing giả. Nếu thiếu biến API, ứng dụng dùng `http://localhost:4000/api/v1` (có viết lại sang địa chỉ LAN khi phát triển). `[cần xác nhận]: khi bật lại Adjust cần app token thật (giá trị cũ "Aj_Purchase" trông giống tên sự kiện mua hàng).` `[cần xác nhận]: khi bật lại quảng cáo, bản preview dùng ad unit thật, không có test device ID nên có nguy cơ tạo lượt hiển thị không hợp lệ.`
- Biến môi trường phía mobile:

| Biến | Mặc định | Tác dụng |
| --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | `http://localhost:4000/api/v1` | Địa chỉ API |
| `EXPO_PUBLIC_WEB_URL` | `https://boi-two-delta.vercel.app` | Gốc URL chính sách, điều khoản, xoá dữ liệu |
| `EXPO_PUBLIC_ADS_ENABLED` | bật | `false` thì tắt quảng cáo; quảng cáo cũng tắt khi thiếu SDK key hoặc không phải Android |
| `EXPO_PUBLIC_ADS_MOCK` | bật ở bản dev | `false` thì tắt quảng cáo mô phỏng |
| `EXPO_PUBLIC_BILLING_MOCK_PRICES` | tắt ngoài bản dev | `true` thì dùng giá giả |
| `EXPO_PUBLIC_SUB_WEEKLY_ID` / `YEARLY_ID` / `MONTHLY_ID` | `weeklyid` / `yearlyid` / rỗng | ID gói thuê bao |
| `EXPO_PUBLIC_MAX_ANDROID_{BANNER,INTERSTITIAL,REWARDED,NATIVE,MREC}_ID` | rỗng | Ad unit |
| `EXPO_PUBLIC_MAX_TEST_DEVICE_IDS` | rỗng | Danh sách thiết bị test, phân tách bằng dấu phẩy |
| `EXPO_PUBLIC_ADJUST_APP_TOKEN` / `PURCHASE_EVENT_TOKEN` | rỗng | Token Adjust |
| `EXPO_PUBLIC_ADJUST_ENVIRONMENT` | `production` | Môi trường Adjust |
| `EXPO_PUBLIC_ALLOW_EMULATOR` | tắt | `true` thì cho chạy trên emulator ở production |
| `APPLOVIN_SDK_KEY` | rỗng | SDK key, đưa vào `extra` lúc build |
- Nguồn: `mobile-2/app.config.js:28-36`, `mobile-2/app.config.js:35-43`, `mobile-2/plugins/withMonetization.js:203-223`, `mobile-2/eas.json:34`, `mobile-2/eas.json:41`, `mobile-2/eas.json:45`, `mobile-2/eas.json:58`, `mobile-2/eas.json:65`, `mobile-2/src/lib/api.ts:9`, `mobile-2/src/ads/ads-config.ts:37`, `mobile-2/src/billing/billing-config.ts:27`, `mobile-2/app.config.js:31`
- [reverse-engineered from code]

## Module: Khởi động, điều hướng và phiên đăng nhập

### R-90 — Cây điều hướng gốc và màn chờ
- Hành vi: Splash được giữ tới khi font sẵn sàng và (đăng nhập lỗi hoặc trạng thái onboarding đã xác định). Lỗi phiên hiển thị màn lỗi kèm nút thử lại; đang tải hiển thị màn chờ. Khi onboarding chưa xong, chỉ có màn `onboarding` (không vuốt back). Khi xong, mở được `(tabs)`, `reading/[id]`, `referral`, `enter-referral`, `edit-profile`; ai đang ở `/onboarding` bị chuyển về `/`. Màn `camera` là full screen modal nằm ngoài lớp chặn onboarding. Paywall modal, banner quà VIP, banner quảng cáo và host quảng cáo mô phỏng được gắn ở gốc. Mỗi lần đổi đường dẫn, ứng dụng ghi route hiện tại cho paywall và kích hoạt trigger interstitial `screen_change`.
- Nguồn: `mobile-2/src/app/_layout.tsx:52-55`, `mobile-2/src/app/_layout.tsx:76-90`, `mobile-2/src/app/_layout.tsx:55-70`, `mobile-2/src/components/SessionGate.tsx:13-66`
- [reverse-engineered from code]

### R-91 — Đăng nhập khách theo thiết bị và phiên
- Hành vi: Không có màn đăng nhập. Ứng dụng dùng token đã lưu để gọi `GET /me`; nếu không có hoặc nhận 401 thì gọi `POST /auth/device` (timeout 30 giây, có thử lại) bằng ID thiết bị, rồi tải lại hồ sơ. Chỉ một lần giải phiên chạy tại một thời điểm. ID thiết bị lưu trong SecureStore; ID mới lấy từ Android ID (`android-...`) hoặc UUID ngẫu nhiên. Khi phiên hết hạn giữa chừng, ứng dụng tự tạo phiên khách mới. Lỗi có thông báo từ server thì hiển thị nguyên văn, ngược lại hiển thị lỗi phiên chung.
- Nguồn: `mobile-2/src/state/auth.tsx:47-77`, `mobile-2/src/lib/authApi.ts:7`, `mobile-2/src/lib/deviceId.ts:11-21`
- [reverse-engineered from code]

### R-92 — Hành vi chung khi gọi API, mất mạng và hết hạn token
- Hành vi: Timeout mặc định 20 giây, làm mới token 15 giây. Mỗi request gửi `x-client: native` và `x-device-id`. Lỗi mạng hoặc quá giờ thành `ApiError` status 0. Request GET (hoặc được đánh dấu cho phép, không phải form) thử lại đúng 1 lần sau 1500 ms. Gặp 401 `TOKEN_EXPIRED` thì làm mới token (gộp các lần gọi đồng thời) rồi thử lại 1 lần; 401 khác kết thúc phiên; làm mới thất bại do offline thì ném lỗi, không đăng xuất. Thông báo lỗi của server được hiển thị nguyên văn, không dịch theo ngôn ngữ ứng dụng, trừ các màn ánh xạ theo mã lỗi (ví dụ xoá tài khoản).
- Nguồn: `mobile-2/src/lib/api.ts:26-27`, `mobile-2/src/lib/api.ts:164`, `mobile-2/src/lib/api.ts:186-195`, `mobile-2/src/lib/api.ts:128`, `mobile-2/src/lib/api.ts:221`, `mobile-2/src/lib/api.ts:248-258`
- [reverse-engineered from code]

### R-93 — Trình tự khởi động quảng cáo, thanh toán và paywall
- Hành vi: Vào khu vực tab, chạy một lần mỗi tiến trình: (1) nạp chính sách interstitial và chờ khởi tạo quảng cáo tối đa 30 giây; nếu thiết bị không bị chặn thì khởi tạo Adjust, nạp trước rewarded, người không VIP nạp interstitial và MREC; (2) khởi tạo thanh toán, tối đa 15 giây; (3) nếu đã biết trạng thái VIP, không phải VIP và thanh toán khả dụng thì mở paywall, đợi đóng rồi mới đánh dấu xong. `initializeAds` còn được gọi ngay khi nạp module gốc. Hàm `registerPaywallLauncher` không có nơi nào gọi.
- Nguồn: `mobile-2/src/startup/startup-sequence.ts:35`, `mobile-2/src/startup/startup-sequence.ts:52-112`, `mobile-2/src/app/(tabs)/_layout.tsx:15`, `mobile-2/src/app/_layout.tsx:28`
- [reverse-engineered from code]

### R-94 — Thanh tab
- Hành vi: Năm tab theo thứ tự: trang chủ, quét, GEM, lịch sử, hồ sơ. Bấm tab đang chọn không làm gì; bấm tab khác rung nhẹ và chuyển tab. Thanh tab không đi qua cổng chạm quảng cáo.
- Nguồn: `mobile-2/src/app/(tabs)/_layout.tsx:29-33`, `mobile-2/src/components/CosmicTabBar.tsx:33-42`
- [reverse-engineered from code]

### R-95 — Kiểm tra toàn vẹn thiết bị
- Hành vi: Bản dev và không phải Android được bỏ qua. Bản production chặn emulator (trừ khi `EXPO_PUBLIC_ALLOW_EMULATOR=true`), ABI ngoài arm64-v8a, armeabi-v7a, x86_64 và thiết bị có dấu hiệu giả lập. Bị chặn chỉ làm tắt quảng cáo và đo lường, ứng dụng vẫn dùng được. `[cần xác nhận]: so khớp chuỗi con như "generic", "andy", "nox", "memu" trên hãng và model có thể chặn nhầm máy thật.` `[cần xác nhận]: setPlayIntegrityVerdict không được gọi ở đâu, nên Play Integrity chưa được nối.`
- Nguồn: `mobile-2/src/lib/integrity-gate.ts:64`, `mobile-2/src/lib/integrity-gate.ts:53`, `mobile-2/src/lib/integrity-gate.ts:143-157`, `mobile-2/src/lib/integrity-gate.ts:91`
- [reverse-engineered from code]

## Module: Ngôn ngữ

### R-96 — Chín ngôn ngữ, mặc định tiếng Việt
- Hành vi: Hỗ trợ en, vi, id, hi, zh, ru, ja, pt, es. Mặc định là `vi`, không dò ngôn ngữ máy. Lựa chọn được lưu (`palmsight.language`). Tra chuỗi theo thứ tự: bảng màn hình, bảng dịch chung, tiếng Anh, rồi chính khoá. `[cần xác nhận]: mặc định tiếng Việt cho mọi người dùng mới, kể cả máy đặt ngôn ngữ khác, có đúng ý đồ không.`
- Nguồn: `mobile-2/src/i18n/translations.ts:22-30`, `mobile-2/src/i18n/index.ts:15`, `mobile-2/src/i18n/index.ts:17`, `mobile-2/src/i18n/index.ts:73-93`
- [reverse-engineered from code]

## Module: Onboarding

### R-97 — Cổng đồng ý và khởi tạo quảng cáo trên màn onboarding
- Hành vi: Màn `onboarding` chạy kiểm tra toàn vẹn và khởi tạo quảng cáo (luồng đồng ý của MAX) với giới hạn 30 giây trước khi vào nội dung. Nút back ở bước đang tải hoặc slide đầu thoát ứng dụng; ở các bước sau lùi một bước.
- Nguồn: `mobile-2/src/app/onboarding.tsx:69-89`, `mobile-2/src/app/onboarding.tsx:102-105`, `mobile-2/src/onboarding/onboarding-machine.ts:8`
- [reverse-engineered from code]

### R-98 — Bốn slide giới thiệu
- Hành vi: Người dùng xem 4 slide, mỗi slide có nút tiếp; slide thứ tư (trưng bày) có nút X để đóng và chuyển sang bộ câu hỏi. Không có hộp thoại xin đánh giá ứng dụng.
- Nguồn: `mobile-2/src/onboarding/IntroView.tsx:56-66`, `mobile-2/src/onboarding/IntroView.tsx:92`
- [reverse-engineered from code]

### R-99 — Tám bước câu hỏi cá nhân hoá
- Hành vi: Bước 1 chọn ngôn ngữ (bắt buộc), bước 2 giới tính (bắt buộc), bước 3 nhóm tuổi 16–24, 25–34, 35–54, 55+ (bắt buộc, có thông báo dịch vụ dành cho người từ 16 tuổi), bước 4 mối quan tâm, bước 5 truyền thống, bước 6 tay (bỏ qua được), bước 7 chọn nhiều (bỏ qua được, chỉ hiện banner), bước 8 giới thiệu tính năng. Chọn tối đa 5 mục. Bỏ qua vẫn giữ lựa chọn đã bấm. Bước 1 đến 6 có khung quảng cáo native (cao 300 khi màn hình từ 780, ngược lại 220).
- Nguồn: `mobile-2/src/onboarding/onboarding-machine.ts:170-249`, `mobile-2/src/onboarding/onboarding-machine.ts:363-406`, `mobile-2/src/onboarding/FunnelView.tsx:343`, `mobile-2/src/onboarding/FunnelView.tsx:489-495`
- [reverse-engineered from code]

### R-100 — Lưu câu trả lời và bỏ qua onboarding
- Hành vi: Hoàn tất thì lưu câu trả lời (`palmsight.onboardingProfile`) và cờ hoàn tất trên máy; không gửi server. Nếu chưa có cờ nhưng server đã có ít nhất 1 lần xem, onboarding được đánh dấu xong. Nếu offline lúc kiểm tra thì vẫn hiện onboarding. `[cần xác nhận]: câu trả lời được nạp vào context nhưng không màn nào đọc lại, kể cả tay và truyền thống không được điền sẵn khi tạo quẻ.`
- Nguồn: `mobile-2/src/state/onboarding.tsx:34-76`, `mobile-2/src/onboarding/onboarding-machine.ts:16`
- [reverse-engineered from code]

## Module: Trang chủ

### R-101 — Màn trang chủ
- Hành vi: Mỗi lần vào tab, tải 2 lần xem gần nhất và làm mới hồ sơ. Lời chào theo giờ máy: trước 11 giờ sáng, trước 18 giờ chiều, còn lại tối. Danh sách gần đây có trạng thái rỗng và lỗi kèm thử lại; "Xem tất cả" mở Lịch sử. Từ bảng thiết lập, bước cuối mở `/camera`. Cuối trang có dòng miễn trừ giải trí.
- Nguồn: `mobile-2/src/app/(tabs)/index.tsx:40`, `mobile-2/src/app/(tabs)/index.tsx:226`, `mobile-2/src/app/(tabs)/index.tsx:198`, `mobile-2/src/app/(tabs)/index.tsx:188`
- [reverse-engineered from code]

### R-102 — Bắt đầu xem và thiếu GEM
- Hành vi: Một lần xem tốn 5 GEM. Bấm bắt đầu khi số dư dưới 5 thì mở bảng "không đủ GEM", đồng thời nếu có sản phẩm thanh toán và không phải VIP thì mở thêm paywall `out_of_currency`. Đủ GEM thì mở bảng thiết lập quẻ.
- Nguồn: `mobile-2/src/app/(tabs)/index.tsx:68-71`, `mobile-2/src/app/(tabs)/index.tsx:202-208`, `shared/src/constants/index.ts:168`
- [reverse-engineered from code]

### R-103 — Bảng thiết lập quẻ 3 bước
- Hành vi: Bước 1 chọn trường phái, bước 2 chọn chủ đề (cần ít nhất 1, có chọn tất cả/bỏ chọn), bước 3 chọn tay. Bảng mở từ trang chủ và từ thẻ thiết lập ở màn quét. Nút cuối dẫn sang chụp tay. Người không VIP bấm trường phái Phương Đông hoặc Vedic sẽ mở paywall `locked_feature`. Thiếu GEM thì hiện cảnh báo kèm nút mở ví GEM.
- Nguồn: `mobile-2/src/components/ReadingSetupSheet.tsx:182`, `mobile-2/src/components/ReadingSetupSheet.tsx:268`, `mobile-2/src/components/ReadingSetupSheet.tsx:240-250`, `mobile-2/src/app/(tabs)/scan.tsx:377-383`
- [reverse-engineered from code]

### R-104 — Bản nháp quẻ và giá trị mặc định
- Hành vi: Mặc định trường phái Phương Đông, chọn mọi chủ đề, tay trái, chưa đồng ý AI. Ứng dụng khôi phục trường phái dùng lần cuối (`palmsight.lastSchool`). Đổi trường phái chỉ giữ các chủ đề hợp lệ, nên mục riêng của trường phái mới không tự được chọn. Tay và đồng ý AI chỉ giữ trong bộ nhớ. `[cần xác nhận]: mặc định là trường phái VIP. Người không VIP vẫn đi tiếp và gửi ảnh được mà không chạm vào khoá; server (ENFORCE_VIP_SCHOOLS=true) trả lỗi vip_required. Người hết VIP cũng gặp tương tự vì trường phái cuối được khôi phục.`
- Nguồn: `mobile-2/src/state/readingDraft.tsx:30-63`, `mobile-2/src/components/ReadingSetupSheet.tsx:182`, `backend/src/readings/readings.service.ts:231`, `render.yaml:88-89`
- [reverse-engineered from code]

## Module: Quét và camera

### R-105 — Màn camera
- Hành vi: Khi chưa có quyền hiển thị màn xin quyền; còn hỏi được thì xin, không thì mở Cài đặt. Chụp ở chất lượng 0.9, không lấy EXIF, rồi sang `/scan`. Chọn ảnh từ thư viện cần quyền thư viện. Lật sang camera trước thì tắt đèn flash/torch. Khung gợi ý vẽ theo tay đang chọn. Màn này không yêu cầu đồng ý AI.
- Nguồn: `mobile-2/src/app/camera.tsx:135`, `mobile-2/src/app/camera.tsx:58`, `mobile-2/src/app/camera.tsx:91`, `mobile-2/src/app/camera.tsx:194`
- [reverse-engineered from code]

### R-106 — Màn quét: chuẩn bị ảnh và điều kiện gửi
- Hành vi: Người dùng chụp hoặc chọn ảnh, chụp lại hoặc chọn ảnh khác. Ô đồng ý gửi ảnh cho AI và lưu trên Cloudinary chỉ hiện khi đã có ảnh. Nút gửi bị khoá khi thiếu ảnh, số dư dưới 5 GEM, chưa đồng ý, hoặc quẻ trước đang xử lý. Số dư thấp hiện banner (kèm nút mở ví GEM); nút xem quảng cáo nhận GEM chỉ hiện khi có quảng cáo có thưởng. Nút chụp và tải ảnh không kích hoạt interstitial. `[cần xác nhận]: nút "Thử lại" trên banner lỗi gọi thẳng hàm gửi, không qua điều kiện khoá của nút chính. Hàm gửi chỉ kiểm tra số dư và ảnh, không kiểm tra lại đồng ý AI hay quẻ đang xử lý. Nhánh báo thiếu GEM trong hàm cũng chỉ tới được qua đường này.`
- Nguồn: `mobile-2/src/app/(tabs)/scan.tsx:63`, `mobile-2/src/app/(tabs)/scan.tsx:105-122`, `mobile-2/src/app/(tabs)/scan.tsx:211`, `mobile-2/src/app/(tabs)/scan.tsx:226`, `mobile-2/src/app/(tabs)/scan.tsx:342-349`
- [reverse-engineered from code]

### R-107 — Tạo quẻ và chờ kết quả
- Hành vi: Gửi multipart gồm trường phái, tay, đồng ý AI, ngôn ngữ, chủ đề và ảnh, kèm `Idempotency-Key` mới cho mỗi lần bấm, timeout 75 giây. Sau đó hỏi trạng thái mỗi 3 giây, tối đa 90 giây; hết giờ vẫn chuyển sang màn kết quả để chờ tiếp. Thành công thì xoá ảnh khỏi bản nháp, kích hoạt interstitial sau hành động chính, mở kết quả. REJECTED hoặc FAILED hiện banner lỗi. Lỗi 5xx khi hỏi trạng thái được bỏ qua; lỗi khác, kể cả mất mạng, hiện banner lỗi không có nút thử lại dù quẻ có thể vẫn đang xử lý. `[cần xác nhận]: có thể bị trừ GEM hai lần cho cùng một ảnh. Lỗi status từ 500 có nút thử lại một chạm dùng khoá mới. Request tạo quẻ quá giờ sau khi server đã nhận, hoặc mất mạng lúc hỏi trạng thái, để lại quẻ đang xử lý trong khi ảnh còn đó và nút gửi bật lại. Trong mã backend chỉ thấy chặn khi trùng khoá (READING_IN_PROGRESS).`
- Nguồn: `mobile-2/src/app/(tabs)/scan.tsx:35-37`, `mobile-2/src/app/(tabs)/scan.tsx:129`, `mobile-2/src/app/(tabs)/scan.tsx:160-163`, `mobile-2/src/app/(tabs)/scan.tsx:409-428`, `mobile-2/src/lib/readings.ts:54`, `backend/src/readings/readings.service.ts:164`
- [reverse-engineered from code]

### R-108 — Huỷ chờ và thông báo lỗi
- Hành vi: Lớp phủ tiến trình (thanh chạy theo 45 giây, hiển thị tối đa 90%) cho phép huỷ chờ; việc theo dõi chuyển xuống nền, hiện banner dẫn tới Lịch sử và tự xoá khi quẻ xong. Lỗi `INSUFFICIENT_CREDITS` và `CONCURRENT_PROCESSING` không thử lại được; lỗi API khác chỉ thử lại khi status từ 500; lỗi không phải API thử lại được. Vì vậy mất mạng (status 0) không có nút thử lại. `[cần xác nhận]: client xử lý mã CONCURRENT_PROCESSING nhưng không thấy backend phát mã này.`
- Nguồn: `mobile-2/src/app/(tabs)/scan.tsx:176-189`, `mobile-2/src/app/(tabs)/scan.tsx:445-456`, `mobile-2/src/components/ui.tsx:660`
- [reverse-engineered from code]

## Module: Kết quả và lịch sử

### R-109 — Màn kết quả `reading/[id]`
- Hành vi: Mỗi lần vào màn thì tải quẻ; 404 hiện thông báo không tìm thấy. Khi PROCESSING, hỏi lại mỗi 3 giây trong lúc ứng dụng đang mở, không giới hạn thời gian. Kết quả DONE chia 4 tab, gồm lời khuyên. Ảnh chất lượng kém có banner. REJECTED hoặc FAILED hiện thẻ lỗi ghi đã hoàn GEM. Tiêu đề mục dịch theo ngôn ngữ ứng dụng, khoá lạ giữ tiêu đề AI trả về. Khung quảng cáo native nằm cuối nội dung cuộn. `[cần xác nhận]: dòng "đã hoàn GEM" hiện ở phía client bất kể server có hoàn thật hay không.`
- Nguồn: `mobile-2/src/app/reading/[id].tsx:135`, `mobile-2/src/app/reading/[id].tsx:364`, `mobile-2/src/app/reading/[id].tsx:595-599`, `mobile-2/src/app/reading/[id].tsx:631-634`
- [reverse-engineered from code]

### R-110 — Câu miễn trừ giải trí trên kết quả
- Hành vi: Câu miễn trừ chỉ hiển thị ở cuối tab lời khuyên. Văn bản chia sẻ chỉ thêm câu này khi kết quả có trường disclaimer. `[cần xác nhận]: docs/screens.md yêu cầu mọi trang kết quả phải hiện câu miễn trừ, nhưng các tab khác không có.`
- Nguồn: `mobile-2/src/app/reading/[id].tsx:582`, `mobile-2/src/app/reading/[id].tsx:659`
- [reverse-engineered from code]

### R-111 — Chia sẻ, lưu ảnh và cổng quảng cáo
- Hành vi: Chỉ quẻ DONE có chân trang gồm chia sẻ, nút xem quẻ mới (ghi giá 5 GEM, mở `/scan`) và xoá. VIP hoặc bản không có rewarded thì thực hiện ngay; người khác phải xem quảng cáo. Nếu chưa có quảng cáo sẵn, đếm ngược 15 giây rồi vẫn cho làm. Đóng quảng cáo sớm thì báo cần xem hết; có lối "Nâng VIP". Chia sẻ văn bản không được thì chép vào clipboard và báo trong 2,6 giây. Chia sẻ ảnh tải về cache `palmsight-<id>.jpg` trước.
- Nguồn: `mobile-2/src/app/reading/[id].tsx:172-193`, `mobile-2/src/app/reading/[id].tsx:238`, `mobile-2/src/app/reading/[id].tsx:88`, `mobile-2/src/app/reading/[id].tsx:207`, `mobile-2/src/app/reading/[id].tsx:277-283`, `mobile-2/src/earn/save-share-gate.tsx:46-53`, `mobile-2/src/earn/save-share-gate.tsx:70-133`
- [reverse-engineered from code]

### R-112 — Xoá một lần xem
- Hành vi: Hỏi xác nhận rồi gọi DELETE, sau đó về Lịch sử. Lỗi `IMAGE_DELETE_FAILED` có thông báo riêng.
- Nguồn: `mobile-2/src/app/reading/[id].tsx:165-171`, `mobile-2/src/lib/readings.ts:83-86`
- [reverse-engineered from code]

### R-113 — Màn lịch sử
- Hành vi: Mỗi trang 20 mục theo con trỏ, tải thêm khi cuộn tới ngưỡng 0.5, có kéo để làm mới, trạng thái lỗi, thử lại và rỗng. Mục được gộp theo id, sắp mới nhất trước. Bấm thẻ kích hoạt interstitial `open_history` rồi mở kết quả; thẻ hiện ảnh đã đánh dấu hoặc ảnh gốc, tóm tắt và trạng thái. `[cần xác nhận]: phép gộp không bao giờ loại bỏ mục, nên quẻ vừa xoá có thể vẫn còn trong danh sách khi tab chưa được dựng lại.`
- Nguồn: `mobile-2/src/app/(tabs)/history.tsx:120-125`, `mobile-2/src/app/(tabs)/history.tsx:73`, `mobile-2/src/components/ReadingCard.tsx:36`
- [reverse-engineered from code]

## Module: GEM và phần thưởng

### R-114 — Màn GEM và số dư trên đầu màn
- Hành vi: Hai phân đoạn điểm danh và vòng quay (chọn được bằng tham số). Tải lại khi vào màn; lỗi tải bị bỏ qua không báo. VIP thấy thẻ VIP; người khác thấy thẻ mời nâng cấp mở paywall `manual` (không chèn interstitial). Khi quảng cáo tắt trong build, cả hai thẻ không nhắc quyền lợi "không quảng cáo". Nhãn số dư GEM (kèm thẻ VIP) trên đầu màn mở tab GEM.
- Nguồn: `mobile-2/src/app/(tabs)/currency.tsx:29`, `mobile-2/src/app/(tabs)/currency.tsx:67`, `mobile-2/src/app/(tabs)/currency.tsx:185`, `mobile-2/src/components/HeaderCredits.tsx:28`
- [reverse-engineered from code]

### R-115 — Điểm danh hằng ngày
- Hành vi: Phần thưởng theo thang 7 ngày 3, 3, 5, 3, 3, 8, 10 GEM, ngày tính theo múi giờ Asia/Ho_Chi_Minh; có mốc thưởng ở ngày 30, 60, 100, 180, 270, 365. Nút nhận bị khoá khi đã nhận hoặc thiết bị này đã dùng cho tài khoản khác trong ngày. Nút nhân đôi bằng xem quảng cáo (tối đa 1 lần) khi còn lượt và có quảng cáo có thưởng; quảng cáo tắt thì nút bị ẩn. Có đếm ngược tới lần đặt lại, hết giờ thì tải lại.
- Nguồn: `mobile-2/src/earn/checkin-card.tsx:147`, `mobile-2/src/earn/checkin-card.tsx:320`, `mobile-2/src/earn/checkin-card.tsx:334`, `shared/src/constants/index.ts:181-184`
- [reverse-engineered from code]

### R-116 — Khôi phục chuỗi điểm danh
- Hành vi: Khi có đề nghị khôi phục, hộp thoại tự bật một lần mỗi ngày thưởng và có nút mở lại. VIP khôi phục bằng GEM nếu đủ (10 GEM mỗi ngày lỡ, tối đa 3 ngày theo hằng số dùng chung); người không VIP được mời mua VIP (`streak_restore_popup`). Có lựa chọn bắt đầu lại. Bấm nhận khi còn đề nghị sẽ mở khôi phục trước.
- Nguồn: `mobile-2/src/earn/checkin-card.tsx:19`, `mobile-2/src/earn/streak-restore-modal.tsx:72`, `mobile-2/src/earn/checkin-card.tsx:284-290`, `shared/src/constants/index.ts:184-185`
- [reverse-engineered from code]

### R-117 — Vòng quay may mắn
- Hành vi: Mỗi ngày 1 lượt miễn phí và 3 lượt đổi bằng xem quảng cáo; giải 2, 3, 5, 10, 20, 50 GEM; hoạt ảnh quay 4,2 giây. Hết lượt thì nút bị khoá. Khi không có quảng cáo có thưởng, chỉ còn lượt miễn phí; dùng xong thì nút hiện hết lượt và bị khoá. Lỗi quay không có thông báo hiển thị lỗi chung (`scan.unexpected`), không báo thiếu quảng cáo. Client có API quay trả phí nhưng giao diện không dùng.
- Nguồn: `mobile-2/src/earn/lucky-wheel.tsx:19`, `mobile-2/src/earn/lucky-wheel.tsx:184-190`, `mobile-2/src/earn/earn-api.ts:44`, `shared/src/constants/index.ts:186-188`
- [reverse-engineered from code]

### R-118 — Bảng "không đủ GEM"
- Hành vi: Khi có quảng cáo có thưởng, cho xem quảng cáo nhận 3 GEM (tối đa 5 lần theo hằng số dùng chung) hoặc mở VIP. Khi không có quảng cáo có thưởng, thay bằng nút mở ví GEM (tab GEM) cho cả VIP và người không VIP; bấm nút đóng bảng rồi chuyển tab, không cộng GEM và không chạy hành động sau khi nhận thưởng; lựa chọn mở VIP giữ nguyên. Báo riêng các trường hợp đã hết lượt, không có quảng cáo, đóng sớm. Có chặn bấm đóng nhầm trong 450 ms. Đang mở thì paywall lúc quay lại app không chen vào.
- Nguồn: `mobile-2/src/earn/not-enough-sheet.tsx:16`, `mobile-2/src/earn/not-enough-sheet.tsx:42`, `mobile-2/src/earn/not-enough-sheet.tsx:83`, `shared/src/constants/index.ts:191-192`
- [reverse-engineered from code]

### R-119 — Nhận thưởng từ quảng cáo có thưởng
- Hành vi: Mỗi lúc chỉ một lượt xem. Chờ quảng cáo sẵn sàng, tạo phiếu thưởng trên server, hiển thị kèm mã phiếu, khi SDK báo có thưởng thì yêu cầu cộng; nếu server báo quảng cáo chưa xong thì chờ theo `retryAfter` và thử lại 1 lần. Không được thưởng thì huỷ phiếu.
- Nguồn: `mobile-2/src/ads/rewarded.ts:54`, `mobile-2/src/ads/rewarded.ts:120-130`, `mobile-2/src/earn/earn-api.ts:48`
- [reverse-engineered from code]

## Module: Hồ sơ và tài khoản

### R-120 — Màn hồ sơ
- Hành vi: Không tải được hồ sơ thì hiện lỗi kèm thử lại. Hiện 12 ký tự đầu của ID và mã giới thiệu, chép được (báo trong 1,8 giây). Chọn ngôn ngữ bằng modal. Chính sách, Điều khoản, hướng dẫn xoá dữ liệu mở bằng trình duyệt trong app, không mở được thì hiện banner. Người trong phạm vi GDPR có thêm mục quyền riêng tư quảng cáo (khi quảng cáo tắt, vùng là `OTHER` nên mục này không hiện). Khi quảng cáo tắt trong build, thẻ VIP không nhắc quyền lợi "không quảng cáo". Gói đăng ký quản lý qua Google Play; VIP gói tuần được mời nâng lên năm. Công cụ debug mediation chỉ có ở bản dev.
- Nguồn: `mobile-2/src/app/(tabs)/profile.tsx:80`, `mobile-2/src/app/(tabs)/profile.tsx:61`, `mobile-2/src/app/(tabs)/profile.tsx:457`, `mobile-2/src/app/(tabs)/profile.tsx:503`, `mobile-2/src/lib/open-privacy-policy.ts:12`
- [reverse-engineered from code]

### R-121 — Dòng số dư GEM trong hồ sơ
- Hành vi: VIP bấm thì mở tab GEM ở vòng quay. Người không VIP, khi có sản phẩm thanh toán, bấm thì mở paywall `settings_currency_row`; không có sản phẩm thì mở tab GEM. `[cần xác nhận]: người không VIP không vào được ví từ dòng này.`
- Nguồn: `mobile-2/src/app/(tabs)/profile.tsx:301-304`
- [reverse-engineered from code]

### R-122 — Xoá tài khoản
- Hành vi: Xác nhận 2 bước; bước đầu cảnh báo mất lịch sử, ảnh, GEM và xoá tài khoản không huỷ gói VIP. Sau đó gọi `DELETE /me`, kết thúc phiên cục bộ và về `/`. Lỗi `IMAGE_DELETE_FAILED` hiện `profile.deleteAccountImageFailed`, mã khác hiện `profile.deleteAccountFailed` (`mobile-2/src/lib/delete-account.ts:10-11`); người dùng thử lại được. Các dữ liệu cục bộ như cờ onboarding và ngôn ngữ không được xoá trong luồng này. `[cần xác nhận]: ID thiết bị được giữ nên tài khoản khách mới gắn lại cùng thiết bị; cần xác nhận chính sách mong muốn.`
- Nguồn: `mobile-2/src/app/(tabs)/profile.tsx:143`, `mobile-2/src/app/(tabs)/profile.tsx:170`, `mobile-2/src/i18n/screen-strings.ts:140`, `mobile-2/src/lib/delete-account.ts:10`
- [reverse-engineered from code]

### R-123 — Sửa hồ sơ (`edit-profile`)
- Hành vi: Sửa tên và ảnh đại diện. Tên mặc định "Khách" hiển thị thành ô trống. Nút lưu chỉ bật khi có thay đổi. Ảnh chọn từ thư viện hoặc camera, cắt vuông, chất lượng 0.7, chỉ JPEG/PNG/WebP tối đa 5 MB; thiếu quyền và không hỏi lại được thì mở Cài đặt. Chỉ gỡ được ảnh tự tải lên. Khi đang xử lý mọi thao tác bị khoá. Màn này không chèn interstitial. `[cần xác nhận]: ô nhập cho tối đa 60 ký tự nhưng kiểm tra chỉ cho 50.`
- Nguồn: `mobile-2/src/app/edit-profile.tsx:152`, `mobile-2/src/lib/profile-edit.ts:6-9`, `mobile-2/src/app/edit-profile.tsx:23`, `mobile-2/src/app/edit-profile.tsx:136`
- [reverse-engineered from code]

## Module: Giới thiệu bạn bè

### R-124 — Màn `referral`
- Hành vi: Hiện mã, chia sẻ (không được thì chép clipboard), chép liên kết hoặc lời mời. Luật hiển thị: người mời +3 GEM, người được mời +5 GEM, tối đa 5 lượt thưởng mỗi ngày. Danh sách người đã mời ghi trạng thái đã thưởng hoặc đã ghi nhận. `[cần xác nhận]: chỉ tải trang đầu, không phân trang, nên số người đã mời bị đếm thiếu khi vượt một trang.`
- Nguồn: `mobile-2/src/app/referral.tsx:29`, `mobile-2/src/app/referral.tsx:125`, `mobile-2/src/app/referral.tsx:108-111`, `shared/src/constants/index.ts:162-165`
- [reverse-engineered from code]

### R-125 — Nhập mã giới thiệu (`enter-referral`)
- Hành vi: Mã 8 ký tự, tự viết hoa, kiểm tra theo mẫu dùng chung. Mỗi tài khoản một lần (mục trong hồ sơ chỉ hiện khi còn được nhập). Server có thể trả `REFERRAL_NOT_ALLOWED`, `REFERRAL_DEVICE_USED`, `REFERRAL_NETWORK_LIMIT` với thông báo riêng. Nút "Xong" viết cứng tiếng Việt, và thông báo kiểm tra mẫu của schema cũng bằng tiếng Việt. `[cần xác nhận]: nếu gửi mã thành công nhưng làm mới hồ sơ thất bại, màn hình báo lỗi như thể chưa nhập được.`
- Nguồn: `mobile-2/src/app/enter-referral.tsx:27-45`, `mobile-2/src/app/enter-referral.tsx:54`, `shared/src/schemas/index.ts:127-134`, `mobile-2/src/app/(tabs)/profile.tsx:337`
- [reverse-engineered from code]

## Module: VIP, paywall và thanh toán

### R-126 — Cấu hình sản phẩm và giá hiển thị
- Hành vi: Sản phẩm mặc định `weeklyid`, `yearlyid`, gói tháng tuỳ chọn; thanh toán chỉ được coi là cấu hình khi có cả tuần và năm; thứ tự năm, tuần, tháng. Mức tiết kiệm tính so với 52 lần giá tuần; số ngày dùng thử mặc định 3 khi không đọc được. Khi phát triển hoặc bật cờ, ứng dụng hiện giá giả (năm 99 USD tiết kiệm 73%, tuần 6,99 USD) và không cho mua các sản phẩm giả.
- Nguồn: `mobile-2/src/billing/billing-config.ts:26-40`, `mobile-2/src/billing/mock-products.ts:29-37`, `mobile-2/src/billing/mock-products.ts:43`, `mobile-2/src/billing/billing-service.ts:250`
- [reverse-engineered from code]

### R-127 — Mua, nâng cấp, khôi phục và xác minh
- Hành vi: Mua cần định danh thanh toán của tài khoản; trước khi mua mới (không phải nâng cấp), app xác minh các giao dịch Play đang giữ, nếu kết quả cho VIP thì khôi phục (`restored`) thay vì bán; nâng cấp lên năm tính đủ giá ngay. Chỉ giao dịch trạng thái `purchased` và đã biết giá mới được xác minh: gọi `POST /billing/verify` trước rồi mới hoàn tất giao dịch. Giao dịch chờ hiện thông báo đang xử lý. Có khôi phục mua hàng. Thiết lập còn thử lại sau 1 và 3 giây, đối soát khi khởi tạo, và khi quay lại ứng dụng nếu lần đối soát trước đã quá 24 giờ (không có timer). `[cần xác nhận]: lời hứa chờ kết quả mua không có timeout; nếu cửa hàng không phát sự kiện, trạng thái đang mua có thể treo.`
- Nguồn: `mobile-2/src/billing/billing-service.ts:364`, `mobile-2/src/billing/billing-service.ts:700`, `mobile-2/src/billing/billing-service.ts:743`, `mobile-2/src/billing/billing-service.ts:31-32`, `mobile-2/src/billing/billing-service.ts:548-564`, `mobile-2/src/billing/billing-service.ts:765-776`
- [reverse-engineered from code]

### R-128 — Quản lý gói đăng ký
- Hành vi: Mở trang đăng ký của Google Play bằng deep link, không được thì dùng URL web; trong lúc đó coi là đang thanh toán ở ngoài tối đa 10 phút để tránh chen quảng cáo hay paywall khi quay lại.
- Nguồn: `mobile-2/src/billing/billing-service.ts:668-698`, `mobile-2/src/lib/external-activity.ts:24`
- [reverse-engineered from code]

### R-129 — Nội dung paywall
- Hành vi: Chọn sẵn gói năm. Lợi ích: 50 GEM mỗi ngày, trường phái Phương Đông và Vedic; khi quảng cáo có trong build thêm lợi ích thứ ba là không banner và interstitial, khi quảng cáo tắt thì không hiện dòng này. Nút X hiện sau 1,5 giây, trước đó nút back bị nuốt. Có khôi phục, Điều khoản, Chính sách và ghi chú tự gia hạn. Người đã VIP thấy màn VIP với nút nâng cấp và Xong. Sản phẩm không khả dụng thì tải lại và không cho tiếp tục. `[cần xác nhận]: banner quà VIP ghi cứng "+50" trong chuỗi dịch, không dùng số server trả về.`
- Nguồn: `mobile-2/src/premium/paywall.tsx:290`, `mobile-2/src/premium/paywall.tsx:74-110`, `mobile-2/src/premium/paywall.tsx:499`, `mobile-2/src/i18n/translations.ts:272`
- [reverse-engineered from code]

### R-130 — Paywall tự mở và ghi nhận từ chối
- Hành vi: Tự mở khi quay lại ứng dụng sau ít nhất 10 giây (cả trạng thái `inactive`), trừ VIP và các route loại trừ; không mở được thì thử interstitial thay. Paywall không tự mở khi: paywall đang mở, thanh toán chưa cấu hình hoặc chưa bật, chưa biết trạng thái VIP hoặc đã VIP, quảng cáo toàn màn đang hiện, có hộp thoại đã đăng ký đang mở, đang ở hoạt động ngoài do app tạo ra (camera, chọn ảnh, chia sẻ, thanh toán, kể cả 2 giây ân hạn) hoặc route bị loại trừ. Đóng paywall khi có sản phẩm được tính là một lần từ chối (không có sản phẩm thì không tính); đủ 3 lần thì người dùng thành "adsUser". VIP xoá bộ đếm. Ba hộp thoại (không đủ GEM, khôi phục chuỗi, cổng chia sẻ) chặn paywall tự mở; bảng thiết lập quẻ, modal ngôn ngữ và Alert thì không. `[cần xác nhận]: paywall tự mở có thể đè lên bảng thiết lập quẻ, hoặc lên lớp chờ ở /scan vì route này không bị loại trừ.`
- Các điều kiện chặn nêu trên chỉ áp dụng cho paywall lúc khởi động và khi quay lại app. Paywall mở qua `triggerPaywall` (gồm `out_of_currency`) chỉ kiểm billing đã cấu hình; `out_of_currency` được nơi gọi kiểm thêm có sản phẩm và không phải VIP, nên mở cùng lúc với bảng "không đủ GEM".
- Nguồn: `mobile-2/src/premium/paywall-triggers.ts:16-19`, `mobile-2/src/premium/paywall-triggers.ts:46-58`, `mobile-2/src/premium/paywall-triggers.ts:161`, `mobile-2/src/premium/paywall-triggers.ts:194-220`, `mobile-2/src/premium/paywall-triggers.ts:281-383`, `mobile-2/src/premium/paywall-triggers.ts:226-231`, `mobile-2/src/premium/paywall-triggers.ts:420-424`
- [reverse-engineered from code]

### R-131 — Quyền lợi VIP và quà hằng ngày
- Hành vi: VIP nhận 50 GEM mỗi ngày (server cấp), khi vừa cấp thì hiện banner. VIP không thấy banner, interstitial, native, MREC; vẫn xem được quảng cáo có thưởng. Khi quảng cáo tắt trong build, không ai thấy quảng cáo và giao diện không quảng bá "không quảng cáo" như quyền lợi VIP (paywall, tab GEM, hồ sơ). Giao dịch được xác minh cập nhật hồ sơ ngay.
- Nguồn: `mobile-2/src/state/auth.tsx:99-103`, `mobile-2/src/ads/ads-config.ts:79-99`, `mobile-2/src/app/_layout.tsx:74`, `shared/src/constants/index.ts:193`
- [reverse-engineered from code]

## Module: Quảng cáo, đồng ý và đo lường

### R-132 — Khởi tạo SDK quảng cáo và đồng ý
- Hành vi: Quảng cáo chỉ có ở Android, khi không tắt bằng biến môi trường và có SDK key. SDK bật luồng điều khoản của MAX kèm URL chính sách và điều khoản; thất bại thì lần sau khởi tạo lại được. Thiết bị bị chặn thì không khởi tạo. Loại quảng cáo khác rewarded cần biết trạng thái VIP và không phải VIP, riêng banner trong onboarding được phép. Khi quảng cáo tắt, thiếu SDK key hoặc không phải Android, SDK không khởi tạo, không có luồng đồng ý và vùng được đặt là `OTHER`. Đây là đường chạy của bản preview và production hiện tại (`EXPO_PUBLIC_ADS_ENABLED=false`). `[cần xác nhận]: vì vùng là OTHER, đo lường được phép mà không qua đồng ý GDPR. Hiện chưa có tác dụng vì repo không có google-services.json và Adjust token rỗng; nếu thêm google-services.json, Firebase Analytics và Crashlytics sẽ bật cho cả người dùng EEA, trái chính sách quyền riêng tư.`
- Nguồn: `mobile-2/src/ads/ads-config.ts:59-68`, `mobile-2/src/ads/ads-config.ts:79-99`, `mobile-2/src/ads/ads-service.ts:91-137`, `mobile-2/src/ads/ads-service.ts:465-478`
- [reverse-engineered from code]

### R-133 — Giới hạn tần suất interstitial
- Hành vi: Cách nhau ít nhất 90 giây (60 giây với adsUser), tính từ lúc đóng; riêng `screen_change` còn bị chặn 1 giây sau một chạm được đánh dấu miễn quảng cáo. Không hiện khi: VIP, chưa biết trạng thái VIP hoặc quảng cáo tắt; đang có hoạt động ngoài (kể cả ân hạn); bước paywall lúc khởi động chưa xong; đang có quảng cáo toàn màn; đang hiện tiến trình xem quẻ (trừ `after_core_action`). Mỗi quẻ chỉ một lần cho `after_core_action` và `open_history_result`. `paywall_declined` được bỏ qua danh sách route loại trừ. Loại trừ onboarding, intro, consent, paywall, đăng nhập và `edit-profile`. Thời điểm hiện gần nhất và số lần từ chối được lưu trên máy. `[cần xác nhận]: /camera không nằm trong danh sách loại trừ nên screen_change có thể chèn quảng cáo khi vào camera.`
- Nguồn: `mobile-2/src/ads/interstitial-policy.ts:16-24`, `mobile-2/src/ads/interstitial-policy.ts:46-57`, `mobile-2/src/ads/interstitial-policy.ts:221-296`, `mobile-2/src/app/(tabs)/scan.tsx:66`, `shared/src/constants/index.ts:195-197`
- [reverse-engineered from code]

### R-134 — Thời điểm kích hoạt và hiển thị interstitial
- Hành vi: Kích hoạt sau hành động chính, khi mở quẻ từ lịch sử, khi đổi màn (chạy sau khi màn đã đổi), sau khi từ chối paywall, khi quay lại ứng dụng và khi adsUser chạm nút. Không bao giờ chờ tải: chưa có quảng cáo thì chạy tiếp ngay. Quảng cáo không mở trong 5 giây thì bỏ; tải treo quá 60 giây thì tải lại; tải lỗi thì thử lại sau 2, 4, 8, 16, 32 rồi 64 giây.
- Nguồn: `mobile-2/src/ads/interstitial-triggers.ts:31-88`, `mobile-2/src/ads/interstitial-triggers.ts:99-148`, `mobile-2/src/ads/interstitial.ts:188-261`, `mobile-2/src/ads/monetization-wiring.ts:16-26`, `mobile-2/src/ads/interstitial.ts:62-82`, `mobile-2/src/ads/interstitial.ts:28-30`
- [reverse-engineered from code]

### R-135 — Cổng chạm cho mọi nút
- Hành vi: Mỗi Button và IconButton dùng chung cổng: bỏ chạm trong 350 ms, giữ khoá toàn cục tới khi hành động (kể cả promise) kết thúc. Khoá cũng được mở ngay khi lượt chạm bị bỏ (đang có interstitial, hoặc màn đã đóng), và tối đa 10 giây sau khi hành động trả về promise mà promise chưa kết thúc (tính từ lúc đó, không tính thời gian xem quảng cáo; lượt chạm cũ kết thúc muộn không mở khoá của lượt mới); nút miễn quảng cáo chặn interstitial `screen_change` trong 1 giây. Với adsUser, nút không miễn hiện interstitial trước rồi mới chạy hành động.
- `[cần xác nhận]`: sau 10 giây các nút mở lại trong khi hành động chậm có thể vẫn đang chạy.
- `[cần xác nhận]`: chú thích ghi giãn cách 30 giây (thực tế 60) và hứa bỏ hành động khi màn đã đóng, nhưng Button không truyền isScreenMounted.
- Nguồn: `mobile-2/src/components/ui.tsx:105`, `mobile-2/src/premium/paywall.tsx:475`, `mobile-2/src/ui/tap-gate.ts:20`, `mobile-2/src/ui/tap-gate.ts:61-112`, `mobile-2/src/ads/interstitial-triggers.ts:123-139`
- [reverse-engineered from code]

### R-136 — Banner
- Hành vi: Banner thích ứng (cao mặc định 50, chiều cao 0 tới khi tải lần đầu) bị thu lại ở `/camera`, `/paywall`, `/sign-in`, `/consent`, `/login`, khi bàn phím mở, khi paywall, quảng cáo toàn màn hoặc quảng cáo native đang hiện; lúc thu thì tắt tự làm mới. Được hiện trong onboarding.
- Nguồn: `mobile-2/src/ads/banner-policy.ts:9-55`, `mobile-2/src/ads/banner-host.tsx:106`, `mobile-2/src/ads/ads-store.ts:33`
- [reverse-engineered from code]

### R-137 — Native, MREC, quảng cáo toàn màn và mô phỏng
- Hành vi: Khung native yêu cầu một lần mỗi lần gắn, có MREC dự phòng, không hiện gì khi lỗi hoặc rảnh. Cờ quảng cáo toàn màn bị kẹt được xoá 1 giây sau khi quay lại ứng dụng. Ở bản dev (trừ khi tắt mock) có quảng cáo mô phỏng: rewarded 16 giây, interstitial 5 giây.
- Nguồn: `mobile-2/src/ads/native-ad-slot.tsx:23-29`, `mobile-2/src/ads/native-ad-slot.tsx:91-131`, `mobile-2/src/ads/ads-store.ts:53-73`, `mobile-2/src/components/SimulatedAdHost.tsx:21-25`
- [reverse-engineered from code]

### R-138 — Nạp quảng cáo có thưởng
- Hành vi: Kiểm tra sẵn sàng trong 2 giây, chờ tải tối đa 15 giây, chờ quảng cáo mở tối đa 5 giây (không phải thời lượng quảng cáo), chờ thưởng đến muộn 1,5 giây; tải lỗi thử lại sau 2, 4, 8, 16, 32 rồi 64 giây; nạp lại sau khi đóng hoặc hiển thị lỗi.
- Nguồn: `mobile-2/src/ads/ads-service.ts:44-48`, `mobile-2/src/ads/ads-service.ts:384`, `mobile-2/src/ads/ads-service.ts:222-241`
- [reverse-engineered from code]

### R-139 — Đo lường Adjust, Firebase và crash
- Hành vi: Đo lường chỉ được phép khi vùng đồng ý là `OTHER`; người dùng EEA dù đã đồng ý vẫn bị loại (mã ghi rõ là giới hạn đã biết). Doanh thu quảng cáo lớn hơn 0 gửi sự kiện `ad_impression` và gửi Adjust; lần mua đầu được ghi nhận; lỗi không nghiêm trọng gửi Crashlytics. Adjust chỉ khởi động khi có app token; bản preview và production hiện không khai token nên không gửi gì cho Adjust. Firebase chỉ được bật khi build có `google-services.json` (R-89); phiên bản này không có. `[cần xác nhận]: khi quảng cáo tắt, vùng là OTHER (R-132) nên cổng đồng ý không chặn Firebase cho người dùng EEA nếu thêm file đó.` Chỉnh sửa chưa commit bỏ qua Firebase khi chạy trong Expo Go.
- Nguồn: `mobile-2/src/ads/revenue.ts:54-57`, `mobile-2/src/ads/revenue.ts:172`, `mobile-2/src/ads/revenue.ts:202`, `mobile-2/src/ads/revenue.ts:82`
- [reverse-engineered from code]

## Phụ lục: Inventory endpoint và màn hình

### Endpoint inventory

Backend có 26 route dưới `/api/v1`; palm-service có `/health`, `/v1/analyze` và `/openapi.json`.

| Method | Path | Xác thực | Yêu cầu |
| --- | --- | --- | --- |
| POST | `/api/v1/auth/device` | Không | R-04 đến R-07 |
| POST | `/api/v1/auth/refresh` | x-refresh-token | R-09, R-10 |
| GET | `/api/v1/me` | Bearer | R-11, R-12 |
| PATCH | `/api/v1/me` | Bearer | R-13 |
| POST | `/api/v1/me/avatar` | Bearer | R-14 |
| DELETE | `/api/v1/me/avatar` | Bearer | R-15 |
| DELETE | `/api/v1/me` | Bearer | R-16, R-17 |
| GET | `/api/v1/me/credit-transactions` | Bearer | R-20 |
| GET | `/api/v1/me/referrals` | Bearer | R-24 |
| POST | `/api/v1/me/referral` | Bearer | R-21 đến R-23 |
| GET | `/api/v1/currency/earn` | Bearer | R-26 |
| POST | `/api/v1/currency/checkin` | Bearer | R-27 |
| POST | `/api/v1/currency/checkin/restore` | Bearer | R-28 |
| POST | `/api/v1/currency/spin` | Bearer | R-29 |
| POST | `/api/v1/currency/paid-spin` | Bearer | R-30 |
| POST | `/api/v1/currency/ad-rewards` | Bearer | R-31 |
| POST | `/api/v1/currency/ad-rewards/:id/claim` | Bearer | R-32 |
| DELETE | `/api/v1/currency/ad-rewards/:id` | Bearer | R-33 |
| POST | `/api/v1/billing/verify` | Bearer | R-34 đến R-37 |
| POST | `/api/v1/billing/rtdn` | ?token= | R-38, R-39 |
| POST | `/api/v1/readings` | JWT, 5/phút/user | R-48 đến R-61 |
| GET | `/api/v1/readings` | JWT | R-62, R-63 |
| GET | `/api/v1/readings/:id` | JWT | R-62, R-64 |
| DELETE | `/api/v1/readings/:id` | JWT | R-65 |
| GET | `/api/v1/config` | công khai | R-46 |
| GET | `/api/v1/health` | công khai | R-47 |
| GET | `/health` (palm-service) | công khai | R-75 |
| POST | `/v1/analyze` (palm-service) | Bearer token dịch vụ | R-76 đến R-79 |
| GET | `/openapi.json` (palm-service, mặc định FastAPI) | công khai | R-74 |

### Screen inventory

| File trong `mobile-2/src/app` | Yêu cầu |
| --- | --- |
| `_layout.tsx` | R-90, R-93 |
| `(tabs)/_layout.tsx` | R-93, R-94 |
| `(tabs)/index.tsx` | R-101, R-102 |
| `(tabs)/scan.tsx` | R-106, R-107, R-108 |
| `(tabs)/currency.tsx` | R-114 đến R-117 |
| `(tabs)/history.tsx` | R-113 |
| `(tabs)/profile.tsx` | R-120, R-121, R-122 |
| `camera.tsx` | R-105 |
| `edit-profile.tsx` | R-123 |
| `enter-referral.tsx` | R-125 |
| `onboarding.tsx` | R-97 đến R-100 |
| `reading/[id].tsx` | R-109 đến R-112 |
| `referral.tsx` | R-124 |
