/**
 * Đọc và ghi tệp CSV để mở bằng Excel hay Google Sheets. Không dùng API của trình duyệt ngoài TextDecoder,
 * nên chạy được ở cả hai phía.
 *
 * Ghi: UTF-8 có BOM (để Excel đọc đúng tiếng Việt), ngăn cột bằng dấu phẩy, xuống dòng CRLF.
 * Đọc: nhận cả tệp Excel lưu lại theo kiểu khác: ngăn cột bằng dấu phẩy, chấm phẩy hoặc tab; mã hoá UTF-8,
 * UTF-16 hay Windows-1258.
 */

/** Một dòng của tệp. `line` là số dòng như Excel hiện (dòng tiêu đề là 1). */
export type CsvRow = { line: number; cells: string[] };

/** Đọc nội dung tệp thành chữ, tự nhận mã hoá. */
export async function readText(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Excel lưu "CSV (Comma delimited)" trên Windows tiếng Việt dùng bảng mã này.
    return new TextDecoder("windows-1258").decode(bytes);
  }
}

const DELIMITERS = [",", ";", "\t"];

/** Dấu ngăn cột, đoán từ dòng đầu: dấu nào xuất hiện nhiều nhất bên ngoài ngoặc kép. */
function delimiterOf(text: string) {
  const count = new Map(DELIMITERS.map((d) => [d, 0]));
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === "\n" || ch === "\r")) break;
    else if (!quoted && count.has(ch)) count.set(ch, count.get(ch)! + 1);
  }
  return DELIMITERS.reduce((best, d) => (count.get(d)! > count.get(best)! ? d : best), ",");
}

/** Tách tệp thành các dòng có nội dung; ô đã bỏ khoảng trắng hai đầu. Dòng trống bị bỏ nhưng vẫn được đếm. */
export function parseCsv(input: string): CsvRow[] {
  let text = input.replace(/^\uFEFF/, "");
  let delimiter: string;
  // Dòng "sep=;" là lời dặn của Excel về dấu ngăn cột; Excel không hiện dòng này nên không tính vào số dòng.
  const hint = /^sep=(.)\r?\n/i.exec(text);
  if (hint) {
    delimiter = hint[1];
    text = text.slice(hint[0].length);
  } else delimiter = delimiterOf(text);

  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    record.push(cell);
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && !cell.trim()) {
      quoted = true;
      cell = "";
    } else if (ch === delimiter) endCell();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endCell();
      records.push(record);
      record = [];
    } else cell += ch;
  }
  if (cell || record.length) {
    endCell();
    records.push(record);
  }
  return records
    .map((cells, i) => ({ line: i + 1, cells: cells.map((c) => c.trim().normalize("NFC")) }))
    .filter((r) => r.cells.some(Boolean));
}

const quote = (value: string | number) => {
  const s = String(value ?? "");
  return /[",;\t\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Nội dung tệp CSV từ các dòng, dòng đầu là tiêu đề. */
export const toCsv = (rows: (string | number)[][]) =>
  `\uFEFF${rows.map((r) => r.map(quote).join(",")).join("\r\n")}\r\n`;

/**
 * Chữ do người dùng gõ mà bắt đầu bằng = + - @ thì Excel coi là công thức. Thêm dấu nháy đơn ở đầu để nó
 * hiện ra là chữ; số và số điện thoại (chỉ gồm chữ số, dấu cách, chấm, phẩy) thì để nguyên. `unguard` bỏ
 * dấu nháy đó khi đọc lại.
 */
export const guard = (text: string) =>
  /^[=+\-@]/.test(text) && !/^[+-]?[\d\s.,]+$/.test(text) ? `'${text}` : text;

/** Bỏ lớp bọc mà Excel hoặc `guard` thêm quanh một ô chữ: ="…" và dấu nháy đơn đứng trước = + - @. */
export function unguard(text: string) {
  const formula = /^="(.*)"$/.exec(text);
  const s = formula ? formula[1].replace(/""/g, '"') : text;
  return /^'[=+\-@]/.test(s) ? s.slice(1) : s;
}
