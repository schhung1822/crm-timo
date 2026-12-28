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

**Giá nhập, cước và lãi** chỉ chủ xưởng và kế toán thấy, theo vai trò (`seesCost` trong `lib/permissions.ts`) chứ không
chỉnh được ở bảng quyền; mục Nhà cung cấp vì thế luôn là Không với Thủ kho và Bán hàng. Máy chủ xoá giá nhập, cước, chi phí
khác và số tiền các phiếu chi trước khi gửi sổ cho hai vai trò này, rồi lấy lại số thật trong sổ khi họ lưu (`lib/costs.ts`):
sửa, tách, gộp đơn hay nhận hàng về không làm mất giá kế toán đã chốt. Màu mới thêm vào đơn thì chờ kế toán chốt giá. Thủ
kho nhập kho tay không có ô giá nhập, cây đó tính lãi theo giá ước tính.

Giới hạn cần biết:

- **Chặn xem chỉ ở giao diện**, trừ Tài liệu (máy chủ không gửi tài liệu và tệp khi mức là Không) và đơn đặt hàng khi bật
  "chỉ thấy đơn của mình" (mục dưới), và giá nhập, cước (ở trên). Phần còn lại của sổ vẫn được gửi nguyên cho mọi tài khoản đã đăng nhập, vì báo cáo,
  công nợ, tồn kho đều tính từ cùng một sổ trong trình duyệt.
- **Chặn sửa theo bảng, không theo trang.** Ví dụ Tồn kho và Xuất kho cùng ghi bảng cây vải: người có quyền Sửa ở Xuất kho
  nhưng chỉ Xem ở Tồn kho thì giao diện không cho sửa cây ở trang Tồn kho, nhưng máy chủ không phân biệt được hai việc đó.
- Một số việc chạm nhiều mục: thu tiền, trả hàng (kể cả đưa cây về kho) chỉ cần Sửa ở Công nợ; trả tiền nhà cung cấp cần Sửa ở Nhà cung cấp,
  dù bấm từ trang nào. Lên đơn được phép thêm khách, nhà cung cấp mới, ghi tiền cọc và nhận hàng về kho.

## Khách trả hàng

Mở từ **chi tiết đơn → Khách trả hàng** (chỉ các phiếu xuất của đơn đó) hoặc **hồ sơ khách → Trả hàng** (mọi phiếu, kèm
kiểu Chỉ giảm tiền). Nghiệp vụ là `createReturn` trong `lib/actions.ts`, giao diện ở `components/app/return-dialog.tsx`.

- **Ở bước nào.** Chỉ trả được hàng đã xuất phiếu, nên nút có từ lúc đơn có phiếu xuất (thường là *Đã về chờ thanh toán*)
  và cả sau khi *Hoàn thành*. Chưa xuất thì hàng vẫn là của kho: sửa số lượng hoặc xoá đơn. Trả hàng không đổi bước của đơn.
- **Trả gì.** Một phiếu trả gồm nhiều màu; mỗi màu chọn cây nguyên, gõ số ký cắt lẻ, hoặc cả hai. Tiền tính theo giá và số ký
  đã trừ lõi trên phiếu xuất. Phải chọn lý do; chọn *Khác* thì phải ghi rõ.
- **Về tồn kho.** Mặc định đưa về kho đã xuất, đổi kho được. Cây nguyên trở lại làm hàng bán tự do, phần cắt lẻ thành một cây
  mới cùng mẻ, giá nhập bình quân của dòng. Các cây này có dấu *Trả, lỗi vải* ở Tồn kho và Xuất kho. Bỏ chọn nếu hàng bỏ
  đi. Hàng giao thẳng chỉ về kho được khi tên và màu trùng một mã trong Bảng thông tin vải.
- **Lưu ở đâu.** `db/migrations/0023_return_details.sql` thêm lý do, kho nhận và cây nhận lại của từng món.

## Lên đơn nhanh

- Ô **Khách hàng** (`components/app/party-combobox.tsx`) tìm theo tên (gõ không dấu cũng được) hoặc số điện thoại (có hay
  không dấu cách), mỗi dòng hiện tên, số điện thoại, địa chỉ. Dòng cuối **Thêm khách mới** mở khung nhập tên, số điện thoại
  (bắt buộc, ít nhất 8 chữ số) và địa chỉ; chữ đang gõ được điền sẵn vào ô tên hoặc ô số. Số hay tên trùng khách cũ thì
  báo ngay kèm nút **Chọn khách này**; lưu đơn mà số trùng thì bị chặn. Khách mới chỉ vào danh sách khi lưu đơn.
- Ô **Nhà cung cấp** cũng vậy: chọn trong danh sách, bấm × để bỏ (lấy hàng sẵn trong kho), hoặc **Thêm nhà cung cấp mới**
  với tên và số điện thoại (không bắt buộc); tên trùng thì báo để chọn lại.
- Chọn khách có sẵn thì form đơn hiện số điện thoại, địa chỉ và công nợ của khách.
- Ô **Mã hàng** chỉ nhận mã có trong **Bảng thông tin vải** (`canOrder` trong `lib/orders.ts`); mã khác thì báo ngay dưới ô
  và không lưu được đơn, phải thêm vải vào bảng trước. Đơn cũ đã ghi sẵn mã ngoài bảng thì vẫn sửa được với mã đó.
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
Đặt hàng (ô lọc chỉ liệt kê nhân viên Bán hàng đang hoạt động và những ai đang phụ trách đơn). Đơn cũ và đơn mẫu (có trước khi có cột này) là "Chưa giao".

**Nhân viên bán hàng chỉ thấy đơn của mình.** Chủ xưởng bật ở **Cài đặt → Đơn đặt hàng** (bảng `access_rules`, mặc định tắt).
Khi bật, với tài khoản vai trò Bán hàng:

- Máy chủ chỉ gửi những đơn người đó phụ trách (lọc trong `loadBook`), nên mọi trang có liệt kê đơn, như Tổng quan, cũng chỉ thấy các đơn đó.
- Lên đơn luôn đứng tên chính mình, không có ô chọn người phụ trách. Máy chủ từ chối (403) lần lưu nào thêm, sửa, xoá đơn
  của người khác, hoặc ghi/sửa tiền cọc gắn với đơn của người khác (`foreignOrderChange` trong `app/api/data/route.ts`).
- **Công nợ** chỉ còn những khách đang có công nợ với đơn của người đó: đơn đã xuất hàng mà chưa thu đủ, hoặc đơn đang
  giữ tiền cọc. Quy tắc này (`ownDebts` trong `lib/queries.ts`, `useOwnDebts` ở giao diện) áp dụng cho trang Công nợ, số nợ
  ở Tổng quan, Báo cáo, trang và hồ sơ Khách hàng, form lên đơn và form xuất kho. Tiền thu ghi cho đơn nào trừ vào đơn đó
  trước, tiền thu chung trừ vào khoản nợ cũ nhất. Khách còn nợ cả phần khác thì vẫn thấy tổng nợ, kèm dòng "đơn của bạn".
- Bật hay tắt có hiệu lực ở các máy đang mở trong khoảng 15 giây, không cần đăng nhập lại.

Giới hạn: danh sách khách hàng vẫn dùng chung; phần công nợ chỉ ẩn ở giao diện, máy chủ vẫn gửi phiếu xuất và phiếu thu của
mọi khách; với khách dùng chung giữa hai nhân viên, sổ nợ vẫn hiện đủ các dòng của cả hai; phiếu xuất in cho khách vẫn có
dòng nợ cũ; cây vải giữ cho đơn bị ẩn chỉ hiện "Giữ cho đơn" không kèm mã; đơn "Chưa giao" bị ẩn với mọi nhân
viên bán hàng nên cần giao lại trước khi bật. Máy chủ chỉ kiểm từng đơn ở bảng đơn và tiền cọc; ghi cây vải hay phiếu xuất
có nhắc tới đơn bị ẩn thì vẫn theo quyền của mục đó.

API mới: `GET/PUT /api/rules` (chỉ chủ xưởng, `{ salesOwnOrders }`), `GET /api/staff` (mọi tài khoản, chỉ trả tên và vai trò
để hiện người phụ trách).

## AI đọc ảnh thẻ màu ở Bảng thông tin vải

Hộp **Thêm vải / Sửa vải** (Tài liệu → Bảng thông tin vải) có phần ảnh ở trên cùng, kèm công tắc chọn cách nhập:

- **AI điền từ ảnh**: thêm ảnh thẻ màu của nhà cung cấp là AI (kie.ai) đọc ngay, rồi điền mã vải, tên vải, khổ,
  định lượng, thành phần, giá bán (kể cả giá viết tay, "148k" là 148.000 đ), ghi chú và bảng màu. Nút
  **Đọc ảnh bằng AI** đọc lại mọi ảnh đang có. AI chỉ điền vào form; phải bấm Lưu mới ghi.
- **Tự nhập**: ảnh chỉ được đính kèm, mọi ô tự gõ như trước. Lựa chọn được nhớ trên từng máy.

AI không ghi đè thứ đang có: ô trống thì điền, ô đang có giá trị khác với ảnh thì giữ nguyên và hiện trong khung
kết quả kèm nút **Dùng theo ảnh**. Nút **Hoàn tác** trả form về như trước lần AI điền.

**Một mã vải nhiều ảnh.** Thẻ màu có thể dài nhiều trang và được thêm làm nhiều đợt:

- Thêm ảnh vào mã vải đã có (hôm nay vài ảnh, tuần sau thêm tiếp) thì AI chỉ đọc ảnh mới thêm, rồi gộp vào thông
  tin đang lưu: ô đã có thì giữ, màu trùng mã thì bỏ qua, mã màu mới thì thêm dòng.
- Mỗi lượt gửi AI tối đa 4 ảnh. Chọn nhiều hơn thì ứng dụng tự chia thành nhiều lượt và cộng dồn kết quả vào một
  khung; ảnh chọn thêm trong lúc AI đang đọc thì xếp hàng đọc tiếp. Mỗi lượt tốn một lần gọi AI.
- Ảnh không phải thẻ màu (ảnh chụp cận mặt vải) thì AI không điền gì, ảnh vẫn được giữ. Thêm loại ảnh này nên
  chuyển sang **Tự nhập** để khỏi tốn credit.
- Ảnh của mã vải đã có được lưu ngay lúc thêm, còn phần AI điền chỉ được ghi khi bấm Lưu. Lỡ đóng hộp mà chưa lưu
  thì mở lại rồi bấm **Đọc ảnh bằng AI**.
- Việc không thêm trùng dựa vào mã màu in trên thẻ. Thẻ không in mã thì chỉ so theo tên màu AI dịch, đọc lại có thể
  ra tên khác: nên xem khung kết quả và bấm **Hoàn tác** nếu thấy màu bị thêm lặp.

**Mã màu riêng của từng vải.** Mỗi màu trong bảng màu của vải có thêm ô **Mã** (cột `product_colors.code`,
`db/migrations/0018_product_color_code.sql`): số in trên thẻ màu, ví dụ 01 đến 12 của thẻ W101. Mã này chỉ có nghĩa
trong một mã vải, khác với mã #1, #2… của Bảng màu chung, và được in trong tệp PDF thay cho mã chung khi có.

**Mã màu trên phiếu.** Phiếu đặt hàng, phiếu xuất kho (kể cả phiếu giao hàng ẩn giá) và phiếu trả hàng in mã màu
đậm trước tên màu, ở cả bản xem/in lẫn ảnh gửi Zalo: "05 Xanh đậu". Quy tắc giống tệp PDF: mã riêng của màu trong
mã vải đó nếu có, không thì mã #N của Bảng màu chung. Mã được tra lúc mở phiếu (`colorCodeOn` trong
`lib/fabrics.ts`) chứ không lưu trên phiếu, nên sửa mã màu của vải thì phiếu cũ cũng hiện mã mới.

**Mã màu là tên gọi chính.** Mỗi người gọi tên màu một kiểu nên xưởng gọi màu bằng mã trên thẻ: "W101 màu 05". Chọn màu
khi lên đơn, chi tiết đơn, Kiểm hàng về, Nhập kho, Tồn kho, Xuất kho, hồ sơ khách và công nợ đều hiện "05 Xanh đậu"
(`colorText` trong `lib/fabrics.ts`). Đã chọn vải có ghi mã màu thì gõ "05" hay "5" ra đúng màu 05 của vải đó
(`searchFabricColors`), không ra màu #5 của Bảng màu chung; muốn tìm theo số chung thì gõ "#5". Vải chưa ghi mã màu nào
thì vẫn hiện và tìm theo số chung. Bảng màu chung chỉ còn để lọc và làm báo cáo theo nhóm màu.

**Kiểm tra trùng.**

- *Mã vải*: gõ hoặc AI đọc ra mã đã có trong bảng thì báo ngay dưới ô mã và không lưu được. Đang thêm vải mới thì có
  nút **Bổ sung vào <mã>**: chuyển sang sửa mã đã có, mang theo ảnh vừa chọn và phần AI đã đọc.
- *Mã màu trong một mã vải*: mỗi mã chỉ dùng cho một màu ("5", "05" và "5#" là một mã). Màu AI đọc ra trùng mã với
  màu đã có thì bỏ qua, nên đọc lại cùng một thẻ không thêm trùng. Màu cùng tên với màu đã có mà màu cũ chưa có mã thì
  chỉ ghi thêm mã. Dòng trùng mã hoặc trùng màu do tự gõ thì viền đỏ và chặn lưu; máy chủ có thêm chỉ mục duy nhất.
- *Bảng màu chung*: tên màu AI đặt mà đã có trong Bảng màu thì dùng màu đó; chưa có thì là "Màu mới", sửa được tên
  và màu hiển thị ngay trên dòng, và được thêm vào Bảng màu chung trong cùng lần lưu vải.
- *Trùng tên nhưng khác màu*: cây, đơn và phiếu lưu màu theo tên, nên hai màu khác nhau không được chung một tên. AI đọc ra
  tên đã có mà màu trên ảnh lệch rõ (`colorGap` quá `SAME_COLOR_GAP` trong `lib/fabric-scan.ts`), hoặc hai mã của cùng
  một vải bị đặt cùng tên, thì dòng đó thành màu riêng tên kèm mã, vd. "Xanh ngọc W102-05". Dòng hiện màu có sẵn bên
  cạnh để so, kèm nút **Dùng màu có sẵn**. Lệch ít (do ánh sáng khi chụp) thì vẫn dùng chung màu có sẵn.

Cần biết:

- Cần `KIE_API_KEY` trong `.env`. Model lấy theo `KIE_VISION_MODEL`, để trống thì dùng model ở Lead → Cài đặt quét
  (mặc định `gpt-5-2`). Chưa có khoá thì chỉ còn cách tự nhập.
- Mỗi lần đọc tốn credit kie.ai và mất khoảng 10 đến 40 giây. Chỉ người có quyền Sửa ở Bảng thông tin vải gọi được.
- Ảnh được thu nhỏ rồi tải lên kho tệp tạm của kie.ai để AI đọc (kie.ai tự xoá sau 24 giờ).
- Tên vải, tên màu là AI dịch từ tiếng Trung và màu hiển thị là ước lượng từ ảnh chụp: cần xem lại trước khi lưu.
- API: `GET /api/fabrics/scan` → `{ ready }`; `POST /api/fabrics/scan` (multipart `image`) → `{ scan }`, không ghi
  gì vào sổ. Phần gọi kie.ai dùng chung với mục Lead nằm ở `lib/server/kie.ts`.

## Tìm màu bằng ảnh

Tài liệu → Bảng thông tin vải → **Tìm màu bằng ảnh**, có ở cả tab **Vải** và tab **Bảng màu** (`color-finder.tsx`, phép tính ở `lib/color-match.ts`):
chụp hoặc chọn một ảnh vải, chạm vào chỗ cần tìm, xem các mã vải có màu giống nhất kèm mã màu, giá bán và số cây trong kho.

- Màu đo ngay trong trình duyệt bằng cách lấy trung bình vùng quanh chỗ chạm. Không qua AI, không tốn credit, ảnh không gửi
  đi đâu và không lưu lại. Ai xem được Bảng thông tin vải thì dùng được; kết quả không có giá nhập.
- **Chọn giấy trắng** rồi chạm vào tờ giấy trong ảnh để chỉnh ánh sáng (`correctLight`): đèn vàng hoặc thiếu sáng làm màu
  lệch nhiều nên bước này quyết định kết quả có đúng không.
- Độ giống tính bằng `colorGap`: tới 10 là *Rất giống*, tới 20 là *Gần giống*, tới 30 là *Hơi khác*, quá nữa thì không hiện.
- Chỉ so màu, không nhận ra loại vải. So với màu hiển thị đã lưu của từng mã vải, nên màu lưu sai thì gợi ý cũng sai.
  Màu còn để xám mặc định thì bỏ qua.

## Lọc màu ở Tồn kho

Ô **Mọi màu** cạnh ô tìm (`app/(app)/ton-kho/color-filter.tsx`) lọc theo cả nhóm màu ("Mọi màu trắng" gồm Trắng sữa,
Trắng tuyết…) hoặc đúng một màu. Nhóm là chữ đầu của tên màu; tên bắt đầu bằng số (vd. "121#") vào nhóm "Màu khác". Mỗi
dòng hiện số cây còn trong kho, nhóm nhiều cây lên trước; gõ tên màu (không dấu cũng được) để tìm nhanh.

Khi đang lọc, mỗi mã hàng chỉ hiện các màu khớp và số cây, số ký, mức Còn hàng/Sắp hết/Hết hàng tính lại theo các màu đó;
số trên các tab và dòng tóm tắt ("Mọi màu trắng: 4 mã hàng, còn 25 cây, 537,1 kg") cũng vậy. Mở chi tiết mã thì màu đang
lọc lên đầu, các màu khác vẫn ở dưới. Bốn ô số liệu trên cùng vẫn là của cả kho.

## Kho và chi nhánh

Xưởng có nhiều kho và nhiều chi nhánh (`db/migrations/0019_warehouses_branches.sql`). Danh sách khai báo ở **Cài đặt →
Kho và chi nhánh**: thêm, đổi tên, gắn kho với chi nhánh, xoá cái chưa dùng. Sổ mới có sẵn chi nhánh Hà Nội, Sài Gòn và
Kho 1, Kho 2, Kho 3. Với sổ đang dùng, migration tạo các dòng đó rồi đưa toàn bộ cây vải, phiếu nhập, phiếu xuất cũ vào
kho đầu và đơn cũ vào chi nhánh đầu; đổi lại bằng **Chuyển kho** ở Tồn kho và **Sửa đơn** ở Đặt hàng.

**Quy tắc chung.** Cái đứng đầu mỗi danh sách là mặc định: cây chưa ghi kho hoặc đơn chưa ghi chi nhánh (dữ liệu cũ, tab
trình duyệt chưa tải lại) được tính vào đó, nên không có hàng nằm ngoài mọi kho. Khi chỉ có một kho hoặc một chi nhánh
thì các ô chọn, cột và dòng in tương ứng tự ẩn, ứng dụng chạy như trước. Máy nhớ kho và chi nhánh chọn lần trước
(localStorage) để điền sẵn lần sau.

**Kho** (`lib/places.ts`; cột `rolls.warehouse_id`, `imports.warehouse_id`, `slips.warehouse_id`):

- *Nhập kho*: chọn **Nhập vào kho** cho cả lần nhập. Hàng về cho đơn đặt hàng (Kiểm hàng về) điền sẵn kho của chi nhánh
  nhận đơn, nếu có kho gắn với chi nhánh đó.
- *Tồn kho*: các tab **Mọi kho** và từng kho kèm số cây; chi tiết mã gom cây theo kho. Nút **Chuyển kho** trong chi tiết
  mã: chọn cây (hoặc cả màu) rồi chọn kho đến. Chuyển kho không sinh phiếu, chỉ đổi kho của cây; cần quyền Sửa ở Tồn kho.
- *Xuất kho*: mỗi phiếu xuất từ **một kho**. Hộp chọn hàng chỉ hiện hàng của kho đó và nhắc "Kho khác còn: …"; đơn có
  hàng giữ ở hai kho thì lập hai phiếu. Phiếu in dòng "Kho xuất: …". Cây đã bán vẫn nhớ kho, nên hàng khách trả nhập lại
  đúng kho đã xuất.
- *Báo cáo* có dòng "Theo kho"; tệp Excel/CSV tồn kho có cột **Kho** (ghi đúng tên kho, để trống là kho mặc định).

**Chi nhánh** (cột `orders.branch_id`): đơn đặt hàng có ô **Chi nhánh**; bảng Kanban, bảng đơn, chi tiết đơn và phiếu
đặt hàng đều ghi chi nhánh; trang Đặt hàng lọc được theo chi nhánh; Báo cáo có thẻ "Đơn đặt trong tháng theo chi nhánh";
tệp xuất đơn có cột **Chi nhánh**.

**Xoá.** Kho chỉ xoá được khi trống và chưa có phiếu nhập, xuất, trả hàng nào; chi nhánh chỉ xoá được khi chưa có đơn (khoá
ngoại trong cơ sở dữ liệu cũng chặn). Không dùng nữa thì đổi tên. Sửa hai danh sách cần quyền Sửa ở Cài đặt
(`WRITES.settings` trong `lib/permissions.ts`).

Giới hạn: chưa giới hạn nhân viên theo kho hay chi nhánh (ai có quyền ở mục nào thì thấy mọi kho, mọi chi nhánh của mục
đó); chuyển kho chưa có phiếu điều chuyển để in; công nợ chưa tách theo chi nhánh.

## Cước vận chuyển và ba phần công nợ

Kế toán và quản trị viên chốt giá nhập ở **Đặt hàng → chi tiết đơn → Chốt giá nhập, cước và tỷ giá**
(`db/migrations/0020_shipping.sql`). Như trước, các nút chốt giá và trả tiền trong chi tiết đơn cần quyền Sửa ở **cả hai
mục** Đặt hàng và Nhà cung cấp (trang chỉ được xem thì không ghi được gì): Kế toán mặc định chỉ Xem mục Đặt hàng, muốn
kế toán tự chốt giá thì chủ xưởng bật Sửa ở Đặt hàng cho vai trò này trong Tài khoản → Phân quyền. Nhà cung cấp hoặc đơn
vị vận chuyển chưa có thì gõ tên vào ô chọn rồi bấm Thêm ngay trong hộp. Giá nhập và cước vận chuyển đều nhập bằng
**tệ (¥)**. Mỗi màu hiện luôn *vốn* bằng đồng (giá nhập + cước, chưa gồm chi phí khác), tô đỏ khi cao hơn giá bán; mã có
nhiều màu cùng giá thì ghi một màu rồi bấm *Điền … cho màu còn trống*:

- *Đối soát*: chi tiết đơn, hộp Chốt giá nhập và sổ nợ của từng bên hiện thành tiền bằng tệ = số ký (hoặc mét) tính tiền
  × giá tệ, làm tròn 2 số lẻ từng dòng (`lineCny`, `orderCny`). Còn dòng chưa có giá tệ hoặc chưa có số ký thực về thì
  không hiện tổng tệ. Phiếu chi vẫn ghi bằng đồng, phần đã trả đổi ra tệ theo tỷ giá đơn nên có dấu ≈.
- *Giá nhập* ghi cho từng dòng (từng màu) của đơn, như trước.
- *Cước vận chuyển* ghi một giá cho **mỗi mã vải** của đơn, tính trên ký hoặc mét (cùng đơn vị với giá nhập); các màu
  của cùng mã dùng chung giá đó (cột `order_lines.ship_cny`). Thêm màu mới cho mã đã có cước thì màu mới nhận luôn cước
  của mã.
- Đổi ra đồng theo **tỷ giá của đơn**, cùng tỷ giá với giá nhập: cước đồng một ký = cước tệ × tỷ giá, làm tròn đến đồng;
  cước của đơn = số ký (hoặc mét) tính tiền × cước đồng. Đơn đặt theo cây thì chờ số ký thực về mới ra tiền.
- Có cước thì phải chọn **đơn vị vận chuyển** của đơn (cột `orders.carrier_id`), để cước vào được công nợ vận chuyển.
- **Chi phí khác** (đồng) nay chỉ dành cho thuế, phí chuyển tiền…; cước không ghi ở đây nữa. Đơn cũ đang gộp cước trong
  Chi phí khác thì vẫn giữ nguyên số, muốn tách thì sửa lại ở hộp Chốt giá nhập.
- Lãi tạm tính = doanh thu − tiền vải − cước vận chuyển − chi phí khác (xem mục dưới). Giá trị tồn kho (`Roll.cost`)
  vẫn chỉ gồm tiền vải.

### Lợi nhuận tạm tính

Trang **Báo cáo** (chủ xưởng, và kế toán khi xem được mục Nhà cung cấp) tính lãi của một tháng bằng `monthProfit` trong `lib/profit.ts`. Ô Lãi
tạm tính ở Tổng quan và ô lãi trong chi tiết đơn dùng cùng cách tính:

- **Theo đơn**: các đơn *đặt* trong tháng. Đơn đang chạy tính theo giá bán và số lượng trên đơn (đặt theo cây mà chưa cân
  thì ước số ký), ghi là *dự kiến*. Đơn đã giao thì doanh thu lấy theo phiếu xuất: đã trừ lõi và hàng khách trả.
- **Bán thẳng**: các phiếu *xuất* trong tháng không theo đơn nào, và các lần giảm trừ không gắn phiếu. Phiếu của đơn đã
  nằm trong đơn nên không cộng hai lần.
- **Tiền vải** lấy theo thứ tự: giá nhập trên đơn; giá nhập của chính các cây; bình quân các cây cùng mã trong sổ; giá
  nhập tệ ở Bảng thông tin vải × tỷ giá. Hai nguồn sau được ghi chú *giá nhập ước tính*. Hộp Chốt giá nhập không ước, để
  còn thấy dòng nào chưa nhập giá.
- Hàng khách trả (cây nguyên hay phần cắt lẻ) đã nhập lại kho thì không tính tiền vải; không nhập lại kho thì vẫn tính. Hàng trả trừ vào đúng
  đơn, phiếu đã bán, dù khách trả ở tháng sau.
- **Lãi theo từng nhóm** chia theo mã vải, từng màu, khách, đơn/phiếu, nhà cung cấp, chi nhánh; bấm một dòng để xem từng
  khoản và bình quân mỗi ký. Chi phí khác của đơn chia cho các dòng theo doanh thu, nên cộng các nhóm luôn bằng tổng.
- **Chưa tính được lãi** liệt kê đơn, phiếu còn thiếu giá nhập, giá bán hoặc số lượng.

Lãi này chưa trừ lương, mặt bằng và chi phí chung. Bán thẳng chưa trừ cước, vì giá nhập trên cây không gồm cước.

**Đơn vị vận chuyển** nằm chung bảng với nhà cung cấp, phân biệt bằng cột `suppliers.kind` (`fabric` | `shipping`), và
dùng chung phiếu chi. Trang **Nhà cung cấp** có hai tab: Nhà cung cấp vải, Đơn vị vận chuyển; mỗi bên có sổ nợ riêng
(các đơn, các lần trả, số còn phải trả). Tên chỉ cấm trùng trong cùng một loại; loại chọn lúc thêm, không đổi được sau.

**Công nợ** (đều tính bằng đồng) chia ba phần, mỗi phần một tab ở trang Công nợ:

| Phần | Cách tính | Nơi ghi tiền |
| --- | --- | --- |
| Khách hàng nợ | Phiếu xuất − phiếu thu − hàng trả (như trước) | Thu tiền ở Công nợ, hồ sơ khách |
| Nợ nhà cung cấp | Tiền vải của các đơn đã báo nhà cung cấp − các lần trả tiền vải | Trả tiền nhà cung cấp |
| Nợ vận chuyển | Cước của các đơn đã báo − các lần trả cước | Trả cước vận chuyển |

Đơn còn ở cột Lên đơn chưa tính nợ cho nhà cung cấp và vận chuyển. Một lần trả gắn với đơn phải đúng bên của đơn: tiền
vải cho nhà cung cấp của đơn, cước cho đơn vị vận chuyển của đơn; đã có lần trả thì không đổi đơn sang bên khác được.
Hai tab nợ phải trả chỉ hiện với người xem được mục Nhà cung cấp, và ghi trả tiền cần quyền Sửa ở mục đó
(`lib/suppliers.ts`, `components/app/payables.tsx`).

Tệp Excel/CSV: trang tính Nhà cung cấp có cột **Loại** (vải hoặc vận chuyển, để trống là vải); tệp xuất đơn có cột Đơn
vị vận chuyển, Cước vận chuyển (đ) và Cước vận chuyển (¥) theo dòng.

Giới hạn: mỗi đơn một đơn vị vận chuyển; cước chỉ tính theo ký hoặc mét, chưa có cước theo kiện hay theo chuyến (khoản
đó ghi vào Chi phí khác); công nợ vận chuyển theo dõi bằng đồng theo tỷ giá của đơn, chưa theo dõi số tệ đã trả.

## Tách đơn khi hàng về trước, về sau

Một đơn có hàng về làm nhiều đợt thì tách phần đã về thành **đơn riêng** để khách thanh toán phần đó trước, phần còn
lại vẫn chờ hàng ở đơn gốc (`splitOrder` trong `lib/orders.ts`, `db/migrations/0021_order_split.sql`). Mở **Đặt hàng →
chi tiết đơn → Tách đơn**; khi kho đã nhập một phần hàng của đơn thì mục Hàng trong kho có thêm lời nhắc và nút **Tách
phần đã về**. Cần quyền Sửa ở mục Đặt hàng.

- Hộp tách đơn điền sẵn **đúng phần đã về đang giữ cho đơn** của từng dòng (số cây, hoặc số ký). Sửa lại được: tách cả
  dòng, tách một phần, hay tách cả hàng chưa về. Đơn chưa nhập kho cây nào thì gõ tay số lượng muốn tách.
- **Số đơn**: DH0013 tách ra thì phần còn lại là **DH0013A**, đơn mới là **DH0013B**; tách tiếp thì tới DH0013C
  (`splitNos`). Đơn mới cùng khách, nhà cung cấp, đơn vị vận chuyển, tỷ giá, người phụ trách, chi nhánh, ngày đặt, nhãn;
  mỗi dòng giữ nguyên giá bán, giá nhập và cước. Phiếu, mã QR, ảnh xác minh thanh toán, phiếu xuất và bước Hoàn thành
  đều của riêng nó. Đổi khách, người phụ trách hay chi nhánh ở một đơn thì cả nhóm đổi theo.
- **Vẫn thấy đủ hàng của đơn ban đầu**: chi tiết đơn, phiếu đặt hàng và ảnh gửi Zalo in thêm phần hàng ở đơn tách kia
  bằng chữ mờ, dưới mã sản phẩm ghi "Ở đơn DH0013B, chờ hàng về". Phần này không tính tiền. Thẻ Kanban và dạng Bảng chỉ
  ghi tổng số mã, màu, cây của mỗi đơn (`orderSummary`), kèm cùng ghi chú đó.
- **Tự gộp lại** (`rejoin`): khi một đơn chuyển bước mà mọi đơn trong nhóm về cùng một trạng thái thì chúng gộp làm một và
  lấy lại số DH0013. Vừa tách xong hai đơn cùng cột thì chưa gộp. Dòng cùng hàng cùng giá cộng lại; tiền cọc, cây đang
  giữ, phiếu xuất, các lần trả tiền, chi phí khác, ảnh, nhật ký dồn về một đơn. Hai bên khác nhà cung cấp, đơn vị vận
  chuyển hoặc tỷ giá thì không tự gộp, chi tiết đơn ghi rõ lý do. Người chuyển bước không cần quyền ở mục Nhà cung cấp
  hay Công nợ (`onlyMerged` trong `lib/permissions.ts`).
- **Cây đã về** đi theo phần tách: đặt theo cây thì lấy các cây về trước, đặt theo ký thì lấy các cây vừa số ký. Số ký
  thực về (đơn đặt theo cây, tính tiền theo ký) chia theo đúng các cây mỗi đơn giữ, nên đơn mới ra tiền ngay còn đơn gốc
  chờ hàng về nốt.
- Đơn mới chỉ vào thẳng cột **Đã về chờ thanh toán** khi hàng của nó đã nhập kho đủ. Chưa nhập thì nằm cùng cột với đơn
  gốc, hàng về phải qua **Kiểm hàng về** như mọi đơn.
- **Tiền cọc** mặc định ở lại đơn gốc; muốn trừ vào đơn mới thì nhập số chuyển sang (có nút chia theo tỷ lệ tiền hàng).
  Phiếu thu cọc được chia lại theo, tổng tiền khách đã trả không đổi.
- Ở lại đơn gốc: phần hàng chưa tách, các phiếu đã xuất cho khách, các lần đã trả nhà cung cấp và vận chuyển, chi phí
  khác, ảnh và nhật ký. Tổng tiền vải, tổng cước phải trả của hai đơn cộng lại vẫn bằng trước khi tách.
- Tách nhiều lần được, kể cả tách tiếp từ đơn đã tách; mọi đơn cùng nhóm trỏ về một đơn gốc (cột `orders.split_from`)
  và chi tiết đơn có đường dẫn qua lại. Xoá bớt mà chỉ còn một đơn thì đơn đó lấy lại số ban đầu. Tệp xuất đơn có cột **Tách từ
  đơn**.

Giới hạn: đơn đã Hoàn thành không tách được; đơn gốc phải còn lại ít nhất một dòng; đặt theo mét thì kho không đo được
nên chỉ chuyển cây khi tách cả dòng. Đơn tách từ trước khi có số A, B được đổi số bằng `0022_split_order_no.sql`.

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
