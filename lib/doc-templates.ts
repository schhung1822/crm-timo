/**
 * Mẫu có sẵn cho tài liệu soạn trên web. Nội dung chỉ là khung gợi ý để chủ xưởng sửa lại theo
 * quy định thật của mình; những chỗ trong ngoặc vuông là chỗ cần điền.
 */
export type DocTemplate = {
  key: string;
  name: string;
  hint: string;
  body: string;
};

const html = (lines: string[]) => lines.join("");

export const DOC_TEMPLATES: DocTemplate[] = [
  {
    key: "blank",
    name: "Trang trắng",
    hint: "Tự soạn từ đầu.",
    body: "<p><br></p>",
  },
  {
    key: "policy",
    name: "Chính sách mua hàng",
    hint: "Đặt hàng, đặt cọc, thanh toán, giao nhận, đổi trả.",
    body: html([
      "<p><em>Đây là bản mẫu. Hãy sửa lại theo quy định của xưởng trước khi gửi cho nhân viên và khách.</em></p>",
      "<h2>1. Đặt hàng</h2>",
      "<ul>",
      "<li>Khách chọn mã vải và màu theo <strong>Bảng thông tin vải</strong>. Màu không có trong bảng màu thì báo quản lý trước khi nhận đơn.</li>",
      "<li>Số lượng đặt tối thiểu: [số cây hoặc số ký] cho mỗi màu.</li>",
      "<li>Hàng có sẵn trong kho giao ngay. Hàng đặt nhà cung cấp về sau khoảng [số ngày] ngày kể từ ngày chốt đơn.</li>",
      "</ul>",
      "<h2>2. Đặt cọc và thanh toán</h2>",
      "<ul>",
      "<li>Hàng đặt nhà cung cấp: cọc [..]% giá trị đơn khi chốt, phần còn lại thanh toán khi nhận hàng.</li>",
      "<li>Hàng có sẵn: thanh toán khi nhận hàng, hoặc theo hạn mức công nợ đã thoả thuận.</li>",
      "<li>Chuyển khoản theo mã QR in trên phiếu, ghi đúng nội dung chuyển khoản để kế toán đối chiếu.</li>",
      "</ul>",
      "<h2>3. Cách tính tiền</h2>",
      "<ul>",
      "<li>Vải bán theo ký. Mỗi cây trừ lõi [0,5] kg trước khi tính tiền.</li>",
      "<li>Giá trên Bảng thông tin vải là giá tham khảo; giá chốt là giá ghi trên đơn đặt hàng.</li>",
      "</ul>",
      "<h2>4. Giao nhận</h2>",
      "<ul>",
      "<li>Khách đếm số cây và đối chiếu số ký từng cây với phiếu xuất ngay khi nhận.</li>",
      "<li>Phí vận chuyển: [bên nào chịu, tính thế nào].</li>",
      "</ul>",
      "<h2>5. Đổi trả</h2>",
      "<ul>",
      "<li>Kiểm tra màu, khổ và số ký trước khi cắt. Không ráp chung vải khác mẻ nhuộm.</li>",
      "<li>Hàng chưa cắt, chưa giặt được đổi trả trong [10] ngày kể từ ngày xuất.</li>",
      "<li>Vải lỗi do sản xuất: báo kèm ảnh, xưởng giảm trừ theo số ký lỗi.</li>",
      "</ul>",
      "<h2>6. Công nợ</h2>",
      "<ul>",
      "<li>Hạn thanh toán: [số ngày] ngày kể từ ngày xuất hàng.</li>",
      "<li>Quá hạn thì tạm ngưng xuất thêm cho tới khi thanh toán.</li>",
      "</ul>",
    ]),
  },
  {
    key: "closing",
    name: "Hướng dẫn quy trình chốt đơn cho các sale mới",
    hint: "Các bước từ lúc khách hỏi tới lúc lên đơn trên CRM.",
    body: html([
      "<p><em>Đây là bản mẫu. Hãy sửa lại theo cách làm của xưởng.</em></p>",
      "<h2>Bước 1. Nắm nhu cầu của khách</h2>",
      "<ul>",
      "<li>Hỏi rõ: loại vải, màu, số lượng, cần hàng khi nào, giao về đâu.</li>",
      "<li>Khách mới thì xin tên, số điện thoại, địa chỉ để lưu hồ sơ khách.</li>",
      "</ul>",
      "<h2>Bước 2. Tra Bảng thông tin vải</h2>",
      "<ul>",
      "<li>Mở <strong>Tài liệu → Bảng thông tin vải</strong> để xem mã vải, khổ, thành phần, giá tham khảo và bảng màu.</li>",
      "<li>Gửi khách đúng mã vải và mã màu trong bảng, không tự đặt tên màu.</li>",
      "</ul>",
      "<h2>Bước 3. Kiểm tra hàng và báo giá</h2>",
      "<ul>",
      "<li>Xem mục Tồn kho: còn hàng thì báo giao ngay, hết hàng thì báo thời gian đặt nhà cung cấp.</li>",
      "<li>Báo giá theo Bảng thông tin vải. Giá khác bảng phải được quản lý duyệt.</li>",
      "<li>Nhắc khách các điểm chính trong <strong>Chính sách mua hàng</strong>: đặt cọc, trừ lõi, đổi trả.</li>",
      "</ul>",
      "<h2>Bước 4. Chốt đơn</h2>",
      "<ol>",
      "<li>Nhắc lại với khách: mã vải, màu, số lượng, đơn giá, tiền cọc, ngày giao dự kiến.</li>",
      "<li>Vào <strong>Đặt hàng → Thêm đơn</strong>, chọn khách, chọn vải và màu trong bảng, nhập số lượng. Giá bán tự lấy theo Bảng thông tin vải, bán giá khác cho khách quen thì sửa ở ô giá.</li>",
      "<li>Thu cọc (nếu có) và ghi vào đơn. Gửi khách phiếu đặt hàng qua Zalo để xác nhận.</li>",
      "</ol>",
      "<h2>Bước 5. Theo dõi sau khi chốt</h2>",
      "<ul>",
      "<li>Cập nhật trạng thái đơn và đính ảnh xác minh ở từng bước.</li>",
      "<li>Hàng về thì báo khách ngay, hẹn ngày giao và nhắc phần tiền còn lại.</li>",
      "</ul>",
      "<h2>Những lỗi hay gặp</h2>",
      "<table><thead><tr><th>Lỗi</th><th>Cách tránh</th></tr></thead><tbody>",
      "<tr><td>Ghi sai màu</td><td>Luôn đọc lại mã màu (ví dụ #12) cho khách xác nhận.</td></tr>",
      "<tr><td>Hứa ngày giao khi chưa hỏi kho</td><td>Kiểm tra Tồn kho hoặc hỏi quản lý trước khi hẹn.</td></tr>",
      "<tr><td>Quên thu cọc</td><td>Chưa có cọc thì chưa chuyển đơn sang bước báo nhà cung cấp.</td></tr>",
      "</tbody></table>",
    ]),
  },
];

export const docTemplate = (key: string) =>
  DOC_TEMPLATES.find((t) => t.key === key) ?? DOC_TEMPLATES[0];
