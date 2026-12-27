# Hướng dẫn deploy Quang Chiến AR lên Render / Railway (hỗ trợ WebSocket phòng chơi)

Dự án đã có sẵn cấu hình `render.yaml` và `railway.json` để triển khai trực tiếp từ GitHub.

## Bước 1: Đẩy mã nguồn lên GitHub
1. Bấm nút **GitHub** trong AI Studio để kết nối tài khoản và tạo repository mới.
2. Đồng bộ (push) toàn bộ mã nguồn lên repo đó.

## Bước 2A: Deploy miễn phí bằng Render.com (khuyên dùng)
1. Đăng nhập **https://render.com** bằng tài khoản GitHub.
2. Chọn **New +** → **Web Service** (hoặc **Blueprint** để tự đọc file `render.yaml`).
3. Chọn repository **Quang Chiến AR** vừa push.
4. Kiểm tra các ô cấu hình:
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npx tsx server.ts`
   - **Environment Variable:** `NODE_ENV` = `production`
5. Bấm **Create Web Service** và chờ 2–3 phút. Render sẽ cấp đường link `https://...onrender.com`.

## Bước 2B: Deploy bằng Railway.app
1. Đăng nhập **https://railway.app** bằng tài khoản GitHub.
2. Chọn **New Project** → **Deploy from GitHub repo** → chọn repo của bạn.
3. Railway sẽ tự đọc `railway.json` và chạy server.
4. Vào tab **Settings** → **Networking** → bấm **Generate Domain** để lấy link công khai.

## Bước 3: Cho bạn bè vào chơi và cài app Android
- Gửi link `https://...` vừa nhận cho bạn bè.
- Bạn bè mở bằng **Google Chrome trên Android** → bấm **Cài app Android** (hoặc menu **⋮ → Cài đặt ứng dụng**) để đưa icon game ra màn hình chính.
- Muốn xuất file **`.apk`** riêng: dán link `https://...` vào **https://www.pwabuilder.com**.
