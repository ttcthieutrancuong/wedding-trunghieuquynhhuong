# Quản lý khách mời bằng Excel (mỗi nhà một file)

Thiệp nhà trai (`/nha-trai`) và thiệp nhà gái (`/nha-gai`) ghi vào **hai Google Sheet riêng**.
Mỗi nhà chỉ thấy khách của mình, tự lọc/đếm/xuất Excel (File → Download → Microsoft Excel .xlsx).

| | Thiệp nhà trai | Thiệp nhà gái |
|---|---|---|
| Google Sheet | "Khách mời – Nhà trai" | "Khách mời – Nhà gái" |
| Cấu hình trong `src/data/invitation.json` | `submitEndpoints.groom` | `submitEndpoints.bride` |

## Cài đặt (làm cho từng nhà, các bước giống nhau)

1. Tạo Google Sheet mới, đặt tên như bảng trên. Chia sẻ (Editor) cho đúng gia đình đó.
2. Extensions → Apps Script → xóa code mẫu → dán toàn bộ `docs/google-apps-script.gs` → Save.
3. Chọn hàm `setup` ở thanh trên → Run → cấp quyền. Sheet sẽ có 3 tab:
   - **Tổng quan**: số phản hồi, số xác nhận đến, số báo bận, **tổng số người dự kiến**, số lời chúc (tự tính).
   - **Xác nhận tham dự**: Gửi lần đầu · Cập nhật lần cuối · Tên · Tham dự (Có/Không) · Số người · Mã khách.
   - **Lời chúc**: Thời gian · Tên · Lời chúc · Hiển thị (Có/Không).
4. (Khuyến nghị) Project Settings → Script properties → thêm `TOKEN` = một chuỗi bí mật bất kỳ,
   rồi điền cùng chuỗi đó vào `submitTokens` ở bước 6. Người không biết token sẽ không ghi được dữ liệu.
5. Deploy → New deployment → **Web app** → Execute as: **Me**, Who has access: **Anyone** → Deploy → copy URL `.../exec`.
6. Điền vào `src/data/invitation.json`:
   ```json
   "submitEndpoints": { "groom": "<URL sheet nhà trai>", "bride": "<URL sheet nhà gái>" },
   "submitTokens":    { "groom": "<TOKEN nhà trai>",     "bride": "<TOKEN nhà gái>" }
   ```
7. `npm run build` và deploy lại.

## Cách hệ thống hoạt động

- Khách gửi xác nhận lại (đổi ý, đổi số người) thì **dòng cũ được cập nhật**, không bị trùng
  (nhận diện theo mã khách lưu trên trình duyệt, cột "Mã khách").
- Cột "Tham dự" có danh sách chọn Có/Không và tô màu xanh/đỏ; hàng tiêu đề có bộ lọc.
- Sửa lại định dạng bất cứ lúc nào bằng cách chạy lại hàm `setup` (không mất dữ liệu).
- Mỗi lần có thay đổi code `.gs`: Deploy → Manage deployments → Edit → New version.

## Lưu ý

- URL và token nằm trong mã trang nên không phải bí mật tuyệt đối; token chỉ chặn việc ghi bừa.
  Muốn nghiêm ngặt hơn nên dùng backend riêng.
- **Feed lời chúc trên thiệp lấy từ tab "Lời chúc"** (40 lời mới nhất, làm mới mỗi phút, cache 60s). Muốn ẩn một lời chúc, đổi cột "Hiển thị" thành **Không**. Chưa cấu hình `submitEndpoints` thì thiệp dùng dữ liệu mẫu `src/data/wishes.json`.
