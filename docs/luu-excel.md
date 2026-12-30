# Lưu lời chúc và xác nhận tham dự vào Excel

Thiệp là trang tĩnh nên cần một nơi nhận dữ liệu. Cách đơn giản và miễn phí là Google Sheets
(mở được bằng Excel: File → Download → Microsoft Excel .xlsx).

1. Tạo Google Sheet mới, ví dụ "Danh sách khách mời".
2. Vào Extensions → Apps Script, xóa code mẫu, dán toàn bộ `docs/google-apps-script.gs`, bấm Lưu.
3. Deploy → New deployment → loại **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   Bấm Deploy, cấp quyền, rồi copy **Web app URL** (dạng `https://script.google.com/macros/s/.../exec`).
4. Dán URL vào `src/data/invitation.json`, mục `"submitEndpoint"`.
5. Chạy `npm run build` và deploy lại.

Sheet sẽ tự tạo hai tab: **Xác nhận tham dự** (Thời gian, Tên, Tham dự, Khách của, Số người)
và **Lời chúc** (Thời gian, Tên, Lời chúc).

Lưu ý: URL này nằm trong mã trang nên ai cũng gửi được dữ liệu vào Sheet. Script đã giới hạn
độ dài và chặn ký tự đầu công thức (`=`, `+`, `-`, `@`), nhưng không chống spam hoàn toàn.
