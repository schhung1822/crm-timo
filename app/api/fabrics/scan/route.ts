import { MAX_SCAN_IMAGE_BYTES, MAX_SCAN_IMAGES } from "@/lib/fabric-scan";
import { requireUser } from "@/lib/server/auth";
import { bytesOf } from "@/lib/server/blobs";
import { HttpError } from "@/lib/server/db";
import { scanFabricImages, scanReady } from "@/lib/server/fabric-scan";
import { fail, json } from "@/lib/server/http";

// Tải ảnh lên kie.ai rồi chờ AI đọc thường mất 10 đến 40 giây.
export const maxDuration = 60;

/** GET /api/fabrics/scan → { ready }: máy chủ đã có khoá kie.ai để đọc ảnh chưa. Không bao giờ trả chính khoá. */
export async function GET(req: Request) {
  try {
    await requireUser(req);
    return json({ ready: scanReady() });
  } catch (e) {
    return fail(e);
  }
}

/**
 * POST /api/fabrics/scan (multipart: `image`, tối đa 4 ảnh JPEG hoặc WebP đã thu nhỏ) → { scan }.
 * AI đọc ảnh thẻ màu và trả về thông tin vải cùng bảng màu để điền vào form; không ghi gì vào sổ. Mỗi lần gọi
 * tốn credit kie.ai, nên chỉ người có quyền sửa Bảng thông tin vải mới gọi được.
 */
export async function POST(req: Request) {
  try {
    const { user } = await requireUser(req);
    if (user.role !== "owner" && user.permissions.colors !== "edit")
      throw new HttpError(403, "Bạn chưa có quyền sửa Bảng thông tin vải nên không dùng được AI đọc ảnh.", {
        code: "forbidden",
      });
    const files = (await req.formData()).getAll("image");
    if (!files.length) throw new HttpError(400, "Chưa có ảnh nào để AI đọc.");
    if (files.length > MAX_SCAN_IMAGES)
      throw new HttpError(400, `Mỗi lần AI đọc tối đa ${MAX_SCAN_IMAGES} ảnh.`);
    const images: Buffer[] = [];
    for (const f of files) images.push(await bytesOf(f, MAX_SCAN_IMAGE_BYTES));
    return json({ scan: await scanFabricImages(images) });
  } catch (e) {
    return fail(e);
  }
}
