This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Cơ sở dữ liệu

Sổ kho, khách, phiếu, đơn đặt hàng, ảnh và tài liệu nằm trong PostgreSQL 17 chạy bằng Docker.

```bash
cp .env.example .env   # một lần; đổi cổng hay mật khẩu nếu muốn
npm run db:up          # bật Postgres trong Docker, tạo bảng và chủ xưởng đầu tiên (cần mở Docker Desktop)
npm run dev
```

Lần đầu chủ xưởng đăng nhập khi sổ còn trống: nếu trình duyệt đang có sổ cũ (trước khi có DB, lưu trong
localStorage và IndexedDB) thì nó được chuyển lên DB, nếu không thì nạp dữ liệu mẫu. Sổ cũ trong
trình duyệt được giữ lại dưới khoá `thoi-kho-v1-da-chuyen`.

| Lệnh | Việc |
| --- | --- |
| `npm run db:up` | Bật DB và chạy các migration chưa chạy |
| `npm run db:migrate` | Chỉ chạy migration (thêm tệp `db/migrations/000N_*.sql` để đổi lược đồ) |
| `npm run db:down` | Tắt DB, giữ dữ liệu |
| `npm run db:reset` | **Xoá sạch dữ liệu** và dựng lại DB trống |
| `npm run db:psql` | Mở psql vào DB |

Sao lưu: `docker compose exec db pg_dump -U timo timo > sao-luu.sql`, hoặc dùng "Tải bản sao lưu" ở màn Cài đặt.

**Cách hoạt động.** Nghiệp vụ (xuất phiếu, nhập kho, công nợ…) vẫn chạy trong trình duyệt như trước.
Mỗi thao tác đổi màn hình ngay, rồi phần thay đổi được gửi lên `/api/data` và ghi trong một
transaction. Mỗi lần lưu mang theo phiên bản sổ mà nó dựa vào: nếu máy khác đã lưu trước thì máy chủ
từ chối (409), trình duyệt tải lại sổ mới và báo người dùng làm lại. Các máy tự lấy thay đổi của nhau
khoảng 15 giây một lần và khi quay lại cửa sổ.

## Đăng nhập và tài khoản

Phải đăng nhập mới vào được ứng dụng. **Không có đăng ký**: chủ xưởng tạo tài khoản cho nhân viên ở mục
**Tài khoản** (chỉ chủ xưởng thấy), rồi gửi tên đăng nhập kèm mật khẩu tạm. Lần đăng nhập đầu, và sau mỗi lần
chủ xưởng đặt lại mật khẩu, người đó bị buộc đổi sang mật khẩu của riêng mình.

**Chủ xưởng đầu tiên.** `npm run db:up` (hoặc `npm run admin:init`) tạo tài khoản đó khi bảng tài khoản còn trống, theo
`ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_NAME` trong `.env` (xem `.env.example`). Đăng nhập, đổi mật khẩu, rồi xoá dòng
`ADMIN_PASSWORD` khỏi `.env`.

| Lệnh | Việc |
| --- | --- |
| `npm run admin:list` | Liệt kê tài khoản |
| `npm run admin:create -- <tên> --role owner --name "Họ tên"` | Tạo tài khoản; không có `--password` thì sinh mật khẩu tạm và in ra một lần |
| `npm run admin:reset -- <tên>` | Đặt lại mật khẩu, đăng xuất mọi thiết bị, mở khoá đăng nhập. Dùng khi **mất quyền chủ xưởng** |

- **Ghi nhớ đăng nhập**: cookie bền 30 ngày (hạn tuyệt đối). Không chọn: cookie phiên, tự đăng xuất sau 12 giờ không dùng.
- Cookie `timo_session` là httpOnly, sameSite=lax, gắn `Secure` khi chạy qua https. Trong DB chỉ lưu băm SHA-256 của mã phiên;
  mật khẩu băm bằng scrypt có muối riêng.
- Nhập sai 5 lần liên tiếp thì khoá tên đăng nhập đó 10 phút (tính cả tên không tồn tại, để không lộ tài khoản nào có thật).
  Chủ xưởng đặt lại mật khẩu là mở khoá ngay.
- Khoá hoặc xoá tài khoản, đặt lại mật khẩu, hạ vai trò: có hiệu lực ngay (phiên bị huỷ, vai trò được máy chủ báo lại trong lần hỏi kế tiếp, tối đa khoảng 15 giây).
- Luôn còn ít nhất một chủ xưởng đang hoạt động; không ai tự khoá, tự xoá hay tự đổi vai trò của chính mình.

**Máy chủ chặn những gì.** Mọi API đều kiểm tra phiên với DB (`lib/server/auth.ts`, hàm `requireUser`); `proxy.ts` chỉ chuyển trang
chưa có cookie về `/dang-nhap` cho nhanh. Chỉ chủ xưởng: quản lý tài khoản, sửa tài liệu, tải/xoá/xuất tệp tài liệu,
nạp/xuất/dọn ảnh hàng loạt, tạo sổ lần đầu. Vai trò khác chỉ nhận được tài liệu dành cho mình (máy chủ lọc trước khi gửi)
và chỉ tải được tệp của những tài liệu đó.

## Phân quyền theo vai trò

Chủ xưởng chỉnh ở **Tài khoản → Phân quyền**: với Kế toán, Thủ kho, Bán hàng, mỗi mục (Tổng quan, Đặt hàng, Tồn kho,
Xuất kho, Nhập kho, Công nợ, Khách hàng, Nhà cung cấp, Tài liệu, Báo cáo, Cài đặt) có một trong ba mức:

- **Không**: mục biến khỏi menu, mở thẳng đường dẫn thì thấy trang "Không có quyền xem". Trang chủ bị ẩn thì tự chuyển tới mục đầu tiên được xem.
- **Xem**: mở được, có dải báo "chỉ có quyền xem", các nút thêm/sửa/xoá bị ẩn hoặc khoá.
- **Sửa**: làm được mọi việc của mục đó. Tổng quan, Tài liệu, Báo cáo chỉ có Không/Xem.

Chủ xưởng luôn toàn quyền. Nút **Mặc định** đưa một vai trò về bộ quyền ban đầu (`DEFAULTS` trong `lib/permissions.ts`).
Lưu xong, người đang dùng thấy thay đổi trong khoảng 15 giây (lần hỏi máy chủ kế tiếp), không cần đăng nhập lại.
Bảng quyền nằm trong bảng `role_permissions` (`db/migrations/0003_permissions.sql`); mục chưa lưu lấy theo mặc định.

**Máy chủ kiểm tra gì.** Vì nghiệp vụ chạy trong trình duyệt, máy chủ kiểm theo **bảng dữ liệu** mà mỗi lần lưu đụng tới:
mỗi mục có quyền Sửa mở ra một nhóm bảng được ghi (`WRITES` trong `lib/permissions.ts`), lần lưu nào đụng bảng ngoài
nhóm đó thì bị từ chối (403) và trình duyệt tải lại sổ. Đổi thông tin cơ sở cần quyền Sửa ở Cài đặt; nạp/xoá sổ mẫu,
khôi phục và sửa tài liệu chỉ chủ xưởng.

Giới hạn cần biết:

- **Chặn xem chỉ ở giao diện**, trừ Tài liệu (máy chủ không gửi tài liệu và tệp khi mức là Không) và đơn đặt hàng khi bật
  "chỉ thấy đơn của mình" (mục dưới). Phần còn lại của sổ vẫn được gửi nguyên cho mọi tài khoản đã đăng nhập, vì báo cáo,
  công nợ, tồn kho đều tính từ cùng một sổ trong trình duyệt.
- **Chặn sửa theo bảng, không theo trang.** Ví dụ Tồn kho và Xuất kho cùng ghi bảng cây vải: người có quyền Sửa ở Xuất kho
  nhưng chỉ Xem ở Tồn kho thì giao diện không cho sửa cây ở trang Tồn kho, nhưng máy chủ không phân biệt được hai việc đó.
- Một số việc chạm nhiều mục: thu tiền, trả hàng cần Sửa ở Công nợ; trả tiền nhà cung cấp cần Sửa ở Nhà cung cấp,
  dù bấm từ trang nào. Lên đơn được phép thêm khách, nhà cung cấp mới, ghi tiền cọc và nhận hàng về kho.

## Lên đơn nhanh

- Ô **Khách hàng** (`components/app/party-combobox.tsx`) tìm theo tên (gõ không dấu cũng được) hoặc số điện thoại (có hay
  không dấu cách), mỗi dòng hiện tên, số điện thoại, địa chỉ. Dòng cuối **Thêm khách mới** mở khung nhập tên, số điện thoại
  (bắt buộc, ít nhất 8 chữ số) và địa chỉ; chữ đang gõ được điền sẵn vào ô tên hoặc ô số. Số hay tên trùng khách cũ thì
  báo ngay kèm nút **Chọn khách này**; lưu đơn mà số trùng thì bị chặn. Khách mới chỉ vào danh sách khi lưu đơn.
- Ô **Nhà cung cấp** cũng vậy: chọn trong danh sách, bấm × để bỏ (lấy hàng sẵn trong kho), hoặc **Thêm nhà cung cấp mới**
  với tên và số điện thoại (không bắt buộc); tên trùng thì báo để chọn lại.
- Chọn khách có sẵn thì form đơn hiện số điện thoại, địa chỉ và công nợ của khách.
- Gõ mã hàng (và màu) thì đơn giá tự điền theo **lần gần nhất khách đó mua mã này**, lấy từ đơn đặt hàng hoặc phiếu xuất
  (`lastSale` trong `lib/orders.ts`): ưu tiên dòng cùng màu; hàng đặt theo ký/mét chỉ lấy giá cùng đơn vị. Giá đã tự gõ
  thì không bị ghi đè, chỉ hiện dòng nhắc "Lần trước khách này mua…" kèm nút **Dùng giá này**.
- Chi tiết đơn có nút **Đặt lại như đơn này**: mở đơn mới chép khách, các dòng hàng, nhà cung cấp; không chép cọc, ảnh,
  nhãn, ghi chú, số ký thực về.
- Hồ sơ khách (ở Khách hàng, Công nợ, Tổng quan) có thẻ **Đơn đặt hàng**: các đơn của khách, đơn đang làm lên trước, bấm vào
  thì mở đúng đơn ở trang Đặt hàng; nút **Lên đơn cho khách này** mở `/dat-hang?khach=<id>` với tên khách điền sẵn.
  Thẻ này ẩn với vai trò không được xem Đặt hàng, và theo quy tắc "chỉ thấy đơn của mình" nếu đang bật.

## Người phụ trách đơn đặt hàng

Mỗi đơn có một **người phụ trách** (cột `orders.staff_id`, `db/migrations/0004_order_staff.sql`). Người lên đơn mặc định
là người phụ trách; chủ xưởng và các vai trò khác đổi được ở **Sửa đơn → Người phụ trách**, và lọc đơn theo người ở trang
Đặt hàng. Đơn cũ và đơn mẫu (có trước khi có cột này) là "Chưa giao".

**Nhân viên bán hàng chỉ thấy đơn của mình.** Chủ xưởng bật ở **Cài đặt → Đơn đặt hàng** (bảng `access_rules`, mặc định tắt).
Khi bật, với tài khoản vai trò Bán hàng:

- Máy chủ chỉ gửi những đơn người đó phụ trách (lọc trong `loadBook`), nên mọi trang có liệt kê đơn, như Tổng quan, cũng chỉ thấy các đơn đó.
- Lên đơn luôn đứng tên chính mình, không có ô chọn người phụ trách. Máy chủ từ chối (403) lần lưu nào thêm, sửa, xoá đơn
  của người khác, hoặc ghi/sửa tiền cọc gắn với đơn của người khác (`foreignOrderChange` trong `app/api/data/route.ts`).
- Bật hay tắt có hiệu lực ở các máy đang mở trong khoảng 15 giây, không cần đăng nhập lại.

Giới hạn: khách hàng vẫn dùng chung; tiền cọc, phiếu xuất và thanh toán gắn với đơn bị ẩn vẫn hiện ở Công nợ (ví dụ dòng
"Tiền cọc đơn DH-…"); cây vải giữ cho đơn bị ẩn chỉ hiện "Giữ cho đơn" không kèm mã; đơn "Chưa giao" bị ẩn với mọi nhân
viên bán hàng nên cần giao lại trước khi bật. Máy chủ chỉ kiểm từng đơn ở bảng đơn và tiền cọc; ghi cây vải hay phiếu xuất
có nhắc tới đơn bị ẩn thì vẫn theo quyền của mục đó.

API mới: `GET/PUT /api/rules` (chỉ chủ xưởng, `{ salesOwnOrders }`), `GET /api/staff` (mọi tài khoản, chỉ trả tên và vai trò
để hiện người phụ trách).

## Lọc màu ở Tồn kho

Ô **Mọi màu** cạnh ô tìm (`app/(app)/ton-kho/color-filter.tsx`) lọc theo cả nhóm màu ("Mọi màu trắng" gồm Trắng sữa,
Trắng tuyết…) hoặc đúng một màu. Nhóm là chữ đầu của tên màu; tên bắt đầu bằng số (vd. "121#") vào nhóm "Màu khác". Mỗi
dòng hiện số cây còn trong kho, nhóm nhiều cây lên trước; gõ tên màu (không dấu cũng được) để tìm nhanh.

Khi đang lọc, mỗi mã hàng chỉ hiện các màu khớp và số cây, số ký, mức Còn hàng/Sắp hết/Hết hàng tính lại theo các màu đó;
số trên các tab và dòng tóm tắt ("Mọi màu trắng: 4 mã hàng, còn 25 cây, 537,1 kg") cũng vậy. Mở chi tiết mã thì màu đang
lọc lên đầu, các màu khác vẫn ở dưới. Bốn ô số liệu trên cùng vẫn là của cả kho.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
