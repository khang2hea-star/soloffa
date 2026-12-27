# Hướng dẫn deploy Quang Chiến AR lên Vercel (chạy đầy đủ phòng chơi & ghi nhận sát thương!)

Dự án đã được chuyển sang **Firebase Firestore** làm máy chủ dữ liệu thời gian thực (không cần WebSocket server rời), nên bạn có thể **deploy thẳng lên Vercel** miễn phí để mọi người vào solo và cài về Android ngay.

## Bước 1: Đẩy mã nguồn lên GitHub
1. Bấm nút **GitHub** trong AI Studio để tạo repository và đồng bộ toàn bộ mã nguồn.
2. Lưu ý: file `firebase-applet-config.json` được commit cùng project để bản Vercel kết nối thẳng vào cùng cơ sở dữ liệu Firestore.

## Bước 2: Deploy thẳng lên Vercel.com
1. Đăng nhập **https://vercel.com** bằng GitHub.
2. Bấm **Add New...** → **Project** → chọn repository **Quang Chiến AR**.
3. Vercel tự đọc file `vercel.json` (Framework: **Vite**, Build Command: `npm run build`, Output Directory: `dist`).
4. Bấm **Deploy** và chờ ~1 phút để nhận link `https://...vercel.app`.

## Bước 3: Cho bạn bè vào solo & tải về Android
- Mở link `https://...vercel.app` trên **Chrome Android** → bấm **Cài app Android** (hoặc menu **⋮ → Cài đặt ứng dụng**) để đưa icon game ra màn hình chính.
- 1 người bấm **Tạo phòng lấy ID** (mã 5 ký tự), người kia nhập mã đó hoặc bấm link `?room=MÃ` là solo 1v1 / 2v2 trực tiếp với trừ máu 500 HP và ghi nhận dame tức thì!
- Nếu muốn xuất file **`.apk`** gửi cài rời: dán link Vercel vào **https://www.pwabuilder.com**.
