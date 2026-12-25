"use client";

import { useRef, useState } from "react";
import {
  DownloadIcon,
  FileSpreadsheetIcon,
  InfoIcon,
  LoaderCircleIcon,
  TriangleAlertIcon,
  UploadIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { saveBlob } from "@/lib/backup-file";
import { readText } from "@/lib/csv";
import { today } from "@/lib/format";
import { useStaff } from "@/lib/staff";
import { attempt, useData, useSessionUser } from "@/lib/store";
import { toast } from "@/lib/toast";
import {
  ALL_KINDS,
  csvCount,
  csvKind,
  exportBook,
  exportCsv,
  importSheets,
  isViewKind,
  readBook,
  readSheet,
  templateBook,
  templateCsv,
  type Sheet,
  type SheetKind,
  type SheetResult,
} from "@/lib/transfer";
import { isExcelFile, readXlsx, toXlsx, XlsxError, type BookSheet } from "@/lib/xlsx";

const UNIT: Record<SheetKind, string> = {
  customers: "khách",
  suppliers: "nhà cung cấp",
  colors: "màu",
  fabrics: "mã vải",
  stock: "cây trong kho",
  orders: "đơn",
  orderLines: "dòng hàng",
};

/** Dòng lỗi hiện ra cho mỗi tệp; còn lại gộp thành một câu để hộp thoại không dài quá màn hình. */
const MAX_ISSUES = 8;
/** Tệp lớn hơn ngần này thì không đọc: tệp nhập sổ chỉ vài trăm KB. */
const MAX_FILE = 30 * 1024 * 1024;

const csvBlob = (text: string) => new Blob([text], { type: "text/csv;charset=utf-8" });

type Review = { sheets: Sheet[]; results: SheetResult[] };

/** "thêm 12, cập nhật 3, giữ nguyên 20" */
function summary(r: SheetResult) {
  if (r.kind === "stock") return `Thêm ${r.added} cây vào kho.`;
  const parts = [
    r.added && `thêm ${r.added}`,
    r.updated && `cập nhật ${r.updated}`,
    r.same && `giữ nguyên ${r.same}`,
  ].filter(Boolean);
  const text = parts.length ? parts.join(", ") : "không có dòng nào";
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

const unreadable = (file: string, problem: string): Sheet => ({
  file,
  kind: null,
  problem,
  note: "",
  ignored: [],
  has: [],
  rows: [],
});

/** Đọc một tệp người dùng chọn thành các bảng: tệp Excel cho mỗi trang tính một bảng, tệp CSV là một bảng. */
async function readFile(f: File): Promise<Sheet[]> {
  try {
    if (f.size > MAX_FILE) return [unreadable(f.name, "Tệp quá lớn để đọc.")];
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (isExcelFile(f.name, bytes)) return readBook(f.name, await readXlsx(bytes));
    return [readSheet(f.name, await readText(f))];
  } catch (e) {
    return [unreadable(f.name, e instanceof XlsxError ? e.message : "Không đọc được tệp này.")];
  }
}

/**
 * Nhập và xuất sổ bằng tệp Excel hoặc CSV, cho người quen làm việc trên Excel (lib/transfer.ts). Tệp Excel gom
 * mọi loại dữ liệu vào một tệp, mỗi loại một trang tính; tệp CSV thì mỗi loại một tệp. Chọn tệp xong thì chạy
 * thử trên một bản sao của sổ để hiện kết quả; chỉ ghi vào sổ thật khi người dùng đồng ý và không tệp nào còn
 * dòng lỗi.
 */
export function CsvSection() {
  const data = useData();
  const author = useSessionUser()?.displayName ?? "";
  // Tên người phụ trách ghi vào bảng đơn đặt hàng.
  const staff = useStaff();
  const input = useRef<HTMLInputElement>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [open, setOpen] = useState(false);
  /** Tên tệp Excel đang được tạo; rỗng là không tạo */
  const [making, setMaking] = useState("");

  const saveBook = async (sheets: BookSheet[], name: string) => {
    setMaking(name);
    try {
      saveBlob(await toXlsx(sheets), name);
    } catch {
      toast("Không tạo được tệp Excel. Hãy thử xuất từng loại bằng tệp CSV.", "error");
    } finally {
      setMaking("");
    }
  };
  const TEMPLATE = "tep-mau-crm-timo.xlsx";
  const EXPORT = `crm-timo-du-lieu-${today()}.xlsx`;

  const pick = async (files: File[]) => {
    const sheets = (await Promise.all(files.map(readFile))).flat();
    try {
      setReview({ sheets, results: importSheets(structuredClone(data), sheets, author) });
      setOpen(true);
    } catch {
      toast("Không đọc được các tệp vừa chọn. Hãy thử lại với tệp mẫu.", "error");
    }
  };

  const unread = review?.sheets.filter((s) => s.problem) ?? [];
  const skipped = review?.sheets.filter((s) => !s.problem && s.note) ?? [];
  const results = review?.results ?? [];
  const blocked = unread.length > 0 || results.some((r) => r.issues.length > 0);
  const changes = results.reduce((n, r) => n + r.added + r.updated, 0);

  const apply = () => {
    if (!review) return;
    const done = attempt((d) => {
      const out = importSheets(d, review.sheets, author);
      // Sổ đổi giữa lúc xem thử và lúc bấm nhập thì có thể phát sinh dòng lỗi mới: bỏ, không ghi dở dang.
      if (out.some((r) => r.issues.length))
        throw new Error("Sổ vừa thay đổi nên có dòng không còn hợp lệ. Hãy chọn lại tệp để xem.");
      return out;
    });
    if (!done) return;
    setOpen(false);
    const added = done.reduce((n, r) => n + r.added, 0);
    const updated = done.reduce((n, r) => n + r.updated, 0);
    toast(`Đã nhập từ tệp: thêm ${added}, cập nhật ${updated} dòng.`);
  };

  return (
    <div className="flex flex-col gap-3 border-t pt-5">
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold">Nhập và xuất bằng Excel hoặc CSV</h3>
        <p className="text-sm text-muted-foreground">
          Tệp Excel gom mọi loại dữ liệu vào một tệp, mỗi loại một trang tính. Tải tệp mẫu, giữ nguyên dòng
          tiêu đề, điền mỗi dòng một mục rồi bấm Nhập từ tệp. Dòng ví dụ trong tệp mẫu được bỏ qua khi nhập.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          className="h-10"
          disabled={!!making}
          onClick={() => void saveBook(templateBook(), TEMPLATE)}
        >
          {making === TEMPLATE ? <LoaderCircleIcon className="animate-spin" /> : <FileSpreadsheetIcon />}
          Tệp Excel mẫu
        </Button>
        <Button
          variant="outline"
          className="h-10"
          disabled={!!making}
          onClick={() => void saveBook(exportBook(data, staff), EXPORT)}
        >
          {making === EXPORT ? <LoaderCircleIcon className="animate-spin" /> : <DownloadIcon />}
          Xuất tất cả ra Excel
        </Button>
        <Button variant="outline" className="h-10" onClick={() => input.current?.click()}>
          <UploadIcon />
          Nhập từ tệp Excel hoặc CSV
        </Button>
        <input
          ref={input}
          type="file"
          accept=".xlsx,.xlsm,.xls,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/plain"
          multiple
          aria-label="Chọn tệp Excel hoặc CSV"
          className="hidden"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length) void pick(files);
          }}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        Chọn được nhiều tệp một lượt. Số lẻ gõ dấu chấm hay dấu phẩy đều nhận; ngày ghi kiểu 25/12/2026.
      </p>

      <p className="text-sm font-medium">Hoặc từng loại riêng bằng tệp CSV</p>
      <ul className="divide-y rounded-lg border">
        {ALL_KINDS.map((k) => (
          <li key={k.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
            <div className="min-w-40 flex-1">
              <p className="text-sm font-medium">
                {k.label}{" "}
                <span className="font-normal text-muted-foreground">
                  · {csvCount(data, k.key)} {UNIT[k.key]}
                </span>
              </p>
              <p className="text-sm text-muted-foreground">{k.hint}</p>
            </div>
            <div className="flex gap-2">
              {!isViewKind(k.key) && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8"
                  aria-label={`Tệp CSV mẫu ${k.label}`}
                  onClick={() => {
                    if (!isViewKind(k.key)) saveBlob(csvBlob(templateCsv(k.key)), `tep-mau-${k.file}.csv`);
                  }}
                >
                  Mẫu CSV
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                className="h-8"
                aria-label={`Xuất ${k.label} ra CSV`}
                onClick={() => saveBlob(csvBlob(exportCsv(data, k.key, staff)), `${k.file}-${today()}.csv`)}
              >
                Xuất CSV
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        Đơn đặt hàng chỉ xuất để xem và đối chiếu. Muốn chuyển cả đơn, phiếu xuất và công nợ sang sổ khác
        thì dùng bản sao lưu ở trên.
      </p>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent showCloseButton={false} className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Nhập dữ liệu từ tệp</DialogTitle>
            <DialogDescription>
              {blocked
                ? "Còn tệp hoặc dòng chưa hợp lệ nên chưa nhập gì vào sổ. Sửa trong tệp rồi chọn lại."
                : changes
                  ? "Xem lại trước khi nhập. Bấm Nhập vào sổ thì các dòng dưới đây mới được ghi."
                  : results.length
                    ? "Các tệp này không có gì khác với sổ đang có."
                    : "Các tệp này không có bảng nào để nhập."}
            </DialogDescription>
          </DialogHeader>
          <ul className="flex max-h-[55vh] flex-col gap-3 overflow-y-auto">
            {unread.map((s) => (
              <li key={s.file} className="rounded-lg border border-destructive/40 px-3 py-2.5">
                <p className="text-sm font-medium break-words">{s.file}</p>
                <p className="flex items-start gap-1.5 text-sm text-destructive">
                  <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
                  {s.problem}
                </p>
              </li>
            ))}
            {results.map((r) => {
              const sheet = review?.sheets.find((s) => s.file === r.file && s.kind === r.kind);
              const label = csvKind(r.kind).label;
              return (
                <li
                  key={`${r.kind}:${r.file}`}
                  className={`rounded-lg border px-3 py-2.5 ${r.issues.length ? "border-destructive/40" : ""}`}
                >
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <FileSpreadsheetIcon className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 break-words">{r.file}</span>
                    {/* Trang tính của tệp Excel mẫu đã mang đúng tên loại dữ liệu: không lặp lại. */}
                    {!r.file.endsWith(`› ${label}`) && (
                      <span className="shrink-0 font-normal text-muted-foreground">· {label}</span>
                    )}
                  </p>
                  {r.issues.length === 0 && <p className="text-sm">{summary(r)}</p>}
                  {r.issues.length === 0 &&
                    r.extras.map((x) => (
                      <p key={x} className="text-sm text-muted-foreground">
                        {x}
                      </p>
                    ))}
                  {r.issues.length > 0 && (
                    <div className="text-sm text-destructive">
                      <p className="flex items-center gap-1.5 font-medium">
                        <TriangleAlertIcon className="size-4 shrink-0" />
                        {r.issues.length} dòng chưa hợp lệ
                      </p>
                      <ul>
                        {r.issues.slice(0, MAX_ISSUES).map((x) => (
                          <li key={x.line}>
                            Dòng {x.line}: {x.message}
                          </li>
                        ))}
                      </ul>
                      {r.issues.length > MAX_ISSUES && (
                        <p>Và {r.issues.length - MAX_ISSUES} dòng khác.</p>
                      )}
                    </div>
                  )}
                  {!!sheet?.ignored.length && (
                    <p className="text-sm text-muted-foreground">
                      Bỏ qua cột không dùng: {sheet.ignored.join(", ")}.
                    </p>
                  )}
                </li>
              );
            })}
            {skipped.map((s) => (
              <li key={s.file} className="rounded-lg border border-dashed px-3 py-2.5">
                <p className="text-sm font-medium break-words">{s.file}</p>
                <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
                  <InfoIcon className="mt-0.5 size-4 shrink-0" />
                  {s.note}
                </p>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" size="lg" />}>
              {blocked || !changes ? "Đóng" : "Huỷ"}
            </DialogClose>
            {!blocked && changes > 0 && (
              <Button size="lg" onClick={apply}>
                Nhập vào sổ
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
