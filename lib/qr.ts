/**
 * Sinh mã QR (ISO 18004) ở chế độ byte, mức sửa lỗi M, phiên bản 1 tới 10 (tối đa 213 ký tự).
 * Đủ cho mã chuyển khoản VietQR; viết tay để không phải thêm thư viện.
 * Trả về lưới ô vuông: `true` là ô đen.
 */

// Bảng mũ và log trên GF(256) với đa thức 0x11d, để tính mã sửa lỗi Reed-Solomon.
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

/** Mức M: [tổng từ mã, số từ sửa lỗi mỗi khối, số khối nhóm 1, từ dữ liệu mỗi khối, số khối nhóm 2, từ dữ liệu mỗi khối]. */
const BLOCKS: [number, number, number, number, number, number][] = [
  [26, 10, 1, 16, 0, 0],
  [44, 16, 1, 28, 0, 0],
  [70, 26, 1, 44, 0, 0],
  [100, 18, 2, 32, 0, 0],
  [134, 24, 2, 43, 0, 0],
  [172, 16, 4, 27, 0, 0],
  [196, 18, 4, 31, 0, 0],
  [242, 22, 2, 38, 2, 39],
  [292, 22, 3, 36, 2, 37],
  [346, 26, 4, 43, 1, 44],
];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
/** Số bit thừa cuối cùng sau khi xếp hết dữ liệu. */
const REMAINDER = [0, 7, 7, 7, 7, 7, 0, 0, 0, 0];

function dataCapacity(version: number) {
  const [, , b1, d1, b2, d2] = BLOCKS[version - 1];
  return b1 * d1 + b2 * d2;
}

/** Từ mã sửa lỗi của một khối dữ liệu. */
function errorWords(data: number[], count: number) {
  let gen = [1];
  for (let i = 0; i < count; i++) {
    const next = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gen[j];
      next[j + 1] ^= mul(gen[j], EXP[i]);
    }
    gen = next;
  }
  const rest = [...data, ...new Array(count).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i];
    if (!lead) continue;
    for (let j = 0; j < gen.length; j++) rest[i + j] ^= mul(gen[j], lead);
  }
  return rest.slice(data.length);
}

/** Mã BCH cho ô thông tin định dạng và phiên bản: giá trị dịch lên rồi ghép với phần dư khi chia cho `poly`. */
function bch(value: number, poly: number) {
  const deg = Math.floor(Math.log2(poly));
  let rest = value << deg;
  for (let i = Math.floor(Math.log2(rest || 1)); i >= deg; i--)
    if (rest & (1 << i)) rest ^= poly << (i - deg);
  return (value << deg) | rest;
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

export function qrMatrix(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  let version = 1;
  // Đầu mã: 4 bit chế độ + 8 hoặc 16 bit độ dài.
  while (version <= 10 && bytes.length + (version < 10 ? 2 : 3) > dataCapacity(version)) version++;
  if (version > 10) throw new Error("Nội dung quá dài cho mã QR.");

  // Chuỗi bit dữ liệu.
  const bits: number[] = [];
  const push = (value: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  const capacity = dataCapacity(version) * 8;
  push(0, Math.min(4, capacity - bits.length));
  while (bits.length % 8) bits.push(0);
  const words: number[] = [];
  for (let i = 0; i < bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let i = 0; words.length < dataCapacity(version); i++) words.push(i % 2 ? 0x11 : 0xec);

  // Chia khối, tính sửa lỗi rồi xen kẽ.
  const [total, ecCount, b1, d1, b2, d2] = BLOCKS[version - 1];
  const blocks: number[][] = [];
  let at = 0;
  for (let i = 0; i < b1 + b2; i++) {
    const size = i < b1 ? d1 : d2;
    blocks.push(words.slice(at, at + size));
    at += size;
  }
  const ecs = blocks.map((b) => errorWords(b, ecCount));
  const out: number[] = [];
  const longest = Math.max(d1, d2);
  for (let i = 0; i < longest; i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < ecCount; i++) for (const e of ecs) out.push(e[i]);
  if (out.length !== total) throw new Error("QR: số từ mã không khớp.");
  const stream: number[] = [];
  for (const w of out) for (let i = 7; i >= 0; i--) stream.push((w >> i) & 1);
  for (let i = 0; i < REMAINDER[version - 1]; i++) stream.push(0);

  // Lưới và các vùng cố định.
  const size = version * 4 + 17;
  const grid: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const fixed: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (r: number, c: number, on: boolean) => {
    grid[r][c] = on;
    fixed[r][c] = true;
  };
  const finder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++)
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const edge = r === -1 || r === 7 || c === -1 || c === 7;
        const ring = r === 0 || r === 6 || c === 0 || c === 6;
        const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        set(rr, cc, !edge && (ring || core));
      }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);
  const centers = ALIGN[version - 1];
  for (const r of centers)
    for (const c of centers) {
      // Bỏ ba ô trùng với mẫu tìm góc.
      if ((r < 9 && c < 9) || (r < 9 && c > size - 10) || (r > size - 10 && c < 9)) continue;
      for (let dr = -2; dr <= 2; dr++)
        for (let dc = -2; dc <= 2; dc++)
          set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
  for (let i = 8; i < size - 8; i++) {
    if (!fixed[6][i]) set(6, i, i % 2 === 0);
    if (!fixed[i][6]) set(i, 6, i % 2 === 0);
  }
  set(size - 8, 8, true);
  // Chừa chỗ cho thông tin định dạng, điền sau khi chọn mặt nạ.
  for (let i = 0; i < 8; i++) {
    fixed[8][i] = fixed[i][8] = true;
    fixed[8][size - 1 - i] = fixed[size - 1 - i][8] = true;
  }
  fixed[8][8] = true;
  if (version >= 7) {
    const info = bch(version, 0x1f25);
    for (let i = 0; i < 18; i++) {
      const on = ((info >> i) & 1) === 1;
      set(Math.floor(i / 3), size - 11 + (i % 3), on);
      set(size - 11 + (i % 3), Math.floor(i / 3), on);
    }
  }

  // Xếp dữ liệu theo hình zích zắc từ góc dưới phải, hai cột một.
  let bit = 0;
  let up = true;
  for (let right = size - 1; right >= 1; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const r = up ? size - 1 - i : i;
      for (const c of [right, right - 1]) {
        if (fixed[r][c]) continue;
        grid[r][c] = bit < stream.length && stream[bit] === 1;
        bit++;
      }
    }
  }

  // Chọn mặt nạ ít bị phạt nhất.
  const apply = (mask: number) => {
    const g = grid.map((row) => [...row]);
    for (let r = 0; r < size; r++)
      for (let c = 0; c < size; c++) if (!fixed[r][c] && MASKS[mask](r, c)) g[r][c] = !g[r][c];
    // Thông tin định dạng: mức M (00) và số mặt nạ, XOR với 0x5412.
    const info = bch((0b00 << 3) | mask, 0x537) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const on = ((info >> i) & 1) === 1;
      // Bản quanh ô tìm góc trên trái: bit thấp đi từ đỉnh cột 8 xuống, rồi sang trái dọc hàng 8.
      if (i < 6) g[i][8] = on;
      else if (i === 6) g[7][8] = on;
      else if (i === 7) g[8][8] = on;
      else if (i === 8) g[8][7] = on;
      else g[8][14 - i] = on;
      // Bản thứ hai: hàng 8 từ mép phải vào, rồi cột 8 ở góc dưới trái.
      if (i < 8) g[8][size - 1 - i] = on;
      else g[size - 15 + i][8] = on;
    }
    g[size - 8][8] = true;
    return g;
  };
  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    const g = apply(m);
    const score = penalty(g);
    if (score < bestScore) {
      bestScore = score;
      best = g;
    }
  }
  return best!;
}

function penalty(g: boolean[][]) {
  const n = g.length;
  let score = 0;
  // Dãy cùng màu dài từ 5 ô trở lên, theo hàng và cột.
  for (let i = 0; i < n; i++) {
    for (const line of [g[i], g.map((row) => row[i])]) {
      let run = 1;
      for (let j = 1; j <= n; j++) {
        if (j < n && line[j] === line[j - 1]) run++;
        else {
          if (run >= 5) score += run - 2;
          run = 1;
        }
      }
    }
  }
  // Khối 2×2 cùng màu.
  for (let r = 0; r < n - 1; r++)
    for (let c = 0; c < n - 1; c++) {
      const v = g[r][c];
      if (g[r][c + 1] === v && g[r + 1][c] === v && g[r + 1][c + 1] === v) score += 3;
    }
  // Mẫu 1011101 kèm 4 ô trắng một bên, dễ nhầm với ô tìm góc.
  const pattern = [true, false, true, true, true, false, true];
  const match = (line: boolean[], at: number) => pattern.every((p, k) => line[at + k] === p);
  const white = (line: boolean[], from: number, to: number) => {
    if (from < 0 || to > line.length) return false;
    for (let k = from; k < to; k++) if (line[k]) return false;
    return true;
  };
  for (let i = 0; i < n; i++)
    for (const line of [g[i], g.map((row) => row[i])])
      for (let j = 0; j <= n - 7; j++)
        if (match(line, j) && (white(line, j - 4, j) || white(line, j + 7, j + 11))) score += 40;
  // Tỷ lệ ô đen lệch xa 50%.
  let dark = 0;
  for (const row of g) for (const v of row) if (v) dark++;
  const pct = (dark * 100) / (n * n);
  const low = Math.floor(pct / 5) * 5;
  score += (Math.min(Math.abs(low - 50), Math.abs(low + 5 - 50)) / 5) * 10;
  return score;
}

/** Đường vẽ SVG của các ô đen, mỗi ô 1 đơn vị; dùng với viewBox `0 0 n n`. */
export function qrPath(grid: boolean[][]) {
  const parts: string[] = [];
  grid.forEach((row, r) => {
    let start = -1;
    for (let c = 0; c <= row.length; c++) {
      const on = c < row.length && row[c];
      if (on && start < 0) start = c;
      if (!on && start >= 0) {
        parts.push(`M${start} ${r}h${c - start}v1h-${c - start}z`);
        start = -1;
      }
    }
  });
  return parts.join("");
}
