import { colorGap, GRAY } from "./colors";
import { fold } from "./format";
import type { Color, Data, Product } from "./types";

/**
 * Tìm màu bằng ảnh: đo màu ở chỗ người dùng chạm trên ảnh vải rồi xếp các màu của từng mã vải theo độ giống.
 * Mọi phép tính chạy trong trình duyệt, không qua AI, không gửi hay lưu ảnh.
 */

const toLinear = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const toByte = (v: number) => {
  const c = Math.min(1, Math.max(0, v));
  return Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255);
};
const linearOf = (hex: string) => [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16)));
const hexOf = (linear: number[]) =>
  `#${linear.map((v) => toByte(v).toString(16).padStart(2, "0")).join("")}`;

/** Phần sáng nhất và tối nhất bị bỏ khi lấy trung bình: vệt bóng, nếp gấp, kẽ sợi. */
const TRIM = 0.2;
/** Điểm ảnh lệch quá mức này so với màu trung bình là thuộc một màu khác (hai màu nửa nọ nửa kia thì mỗi bên lệch một nửa). */
const OTHER_COLOR = 13;

export type Sample = {
  /** Màu trung bình ở chỗ chạm, dạng #rrggbb */
  hex: string;
  /** Chỗ chạm có nhiều màu lẫn nhau (vải hoa, kẻ, mép vải) nên màu trung bình không đáng tin */
  mixed: boolean;
};

/** Màu trung bình của một vùng ảnh (dữ liệu RGBA của canvas), đã bỏ các điểm quá sáng và quá tối. */
export function sampleColor(rgba: ArrayLike<number>): Sample {
  const points: { sum: number; rgb: number[] }[] = [];
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue;
    const rgb = [toLinear(rgba[i]), toLinear(rgba[i + 1]), toLinear(rgba[i + 2])];
    points.push({ rgb, sum: 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] });
  }
  if (!points.length) return { hex: GRAY, mixed: false };
  points.sort((a, b) => a.sum - b.sum);
  const cut = Math.floor(points.length * TRIM);
  const kept = points.slice(cut, points.length - cut);
  const mean = [0, 1, 2].map((i) => kept.reduce((n, p) => n + p.rgb[i], 0) / kept.length);
  const hex = hexOf(mean);
  const step = Math.max(1, Math.floor(points.length / 400));
  const checked = points.filter((_, i) => i % step === 0);
  const off = checked.filter((p) => colorGap(hexOf(p.rgb), hex) > OTHER_COLOR).length;
  return { hex, mixed: off / checked.length > 0.3 };
}

/** Giấy trắng thật phản xạ khoảng 90% ánh sáng, nên chỉnh về mức này chứ không về trắng tuyệt đối. */
const PAPER = 0.9;

/** Vì sao chỗ vừa chạm không dùng làm giấy trắng được; null = dùng được. */
export function paperProblem(hex: string): string | null {
  const c = linearOf(hex);
  const [low, high] = [Math.min(...c), Math.max(...c)];
  if (high < 0.12) return "Chỗ này quá tối, không giống giấy trắng.";
  if (low / high < 0.2) return "Chỗ này có màu rõ, không giống giấy trắng.";
  return null;
}

/** Màu của vải nếu chụp dưới ánh sáng chuẩn, suy ra từ màu tờ giấy trắng trong cùng ảnh. */
export function correctLight(hex: string, paper: string) {
  const white = linearOf(paper);
  return hexOf(linearOf(hex).map((v, i) => (v / Math.max(white[i], 0.01)) * PAPER));
}

export type Closeness = "same" | "near" | "far";
export const CLOSENESS: Record<Closeness, string> = {
  same: "Rất giống",
  near: "Gần giống",
  far: "Hơi khác",
};
const closeness = (gap: number): Closeness | null =>
  gap <= 10 ? "same" : gap <= 20 ? "near" : gap <= 30 ? "far" : null;

export type ColorMatch = {
  product: Product;
  color: Color;
  gap: number;
  level: Closeness;
  /** Số cây còn trong kho, và trong đó bao nhiêu cây đang giữ cho đơn */
  rolls: number;
  held: number;
};

/**
 * Các màu của mọi mã vải giống `hex`, giống nhất trước. Hai màu giống như nhau thì màu còn hàng đứng trước. Màu
 * hiển thị là màu xám mặc định (chưa ai chọn màu thật) thì bỏ qua vì không biết màu thật ra sao.
 */
export function similarColors(
  d: Pick<Data, "products" | "rolls">,
  hex: string,
  { productId = 0, inStock = false }: { productId?: number; inStock?: boolean } = {},
): ColorMatch[] {
  const key = (id: number, color: string) => `${id}|${fold(color.trim())}`;
  const stock = new Map<string, { rolls: number; held: number }>();
  for (const r of d.rolls) {
    if (r.slipId !== null) continue;
    const k = key(r.productId, r.color);
    const s = stock.get(k) ?? { rolls: 0, held: 0 };
    s.rolls++;
    if (r.orderId !== null) s.held++;
    stock.set(k, s);
  }
  const out: ColorMatch[] = [];
  for (const product of d.products) {
    if (productId && product.id !== productId) continue;
    for (const color of product.colors) {
      if (color.hex.toLowerCase() === GRAY) continue;
      const gap = colorGap(hex, color.hex);
      const level = closeness(gap);
      const s = stock.get(key(product.id, color.name)) ?? { rolls: 0, held: 0 };
      if (!level || (inStock && !s.rolls)) continue;
      out.push({ product, color, gap, level, ...s });
    }
  }
  return out.sort(
    (a, b) =>
      a.gap - b.gap ||
      b.rolls - a.rolls ||
      a.product.code.localeCompare(b.product.code, "vi", { numeric: true }),
  );
}
