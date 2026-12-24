import { staffSales, withoutProfit } from "@/lib/profit";
import { requireUser } from "@/lib/server/auth";
import { loadSalesBook } from "@/lib/server/book";
import { HttpError } from "@/lib/server/db";
import { fail, json } from "@/lib/server/http";

/**
 * GET /api/sales-board?month=YYYY-MM → { month, rows }: doanh số từng người phụ trách đơn trong tháng.
 * Dành cho bảng xếp hạng bán hàng khi người xem chỉ thấy đơn của mình, vì sổ gửi về trình duyệt khi đó
 * không có đơn của người khác. Chỉ trả số đã cộng gộp, không trả đơn nào; phần lãi chỉ kèm theo với người
 * xem được mục Nhà cung cấp.
 */
export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req);
    const p = user.permissions;
    if (p.orders === "none" || p.reports === "none")
      throw new HttpError(403, "Tài khoản của bạn chưa được xem doanh số bán hàng.", {
        code: "forbidden",
      });
    const month = new URL(req.url).searchParams.get("month") ?? "";
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
      throw new HttpError(400, "Thiếu tháng cần xem, dạng YYYY-MM.");
    const book = await loadSalesBook();
    const rows = book ? staffSales(book, month) : [];
    return json({ month, rows: p.suppliers === "none" ? withoutProfit(rows) : rows });
  } catch (e) {
    return fail(e);
  }
}
