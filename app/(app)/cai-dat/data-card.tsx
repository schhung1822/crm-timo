"use client";

import { useEffect, useRef, useState } from "react";
import { DownloadIcon, LoaderCircleIcon, UploadIcon } from "lucide-react";
import { Field } from "@/components/app/bits";
import { FormMessage } from "@/components/auth/auth-card";
import { PasswordInput } from "@/components/auth/password-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { backupFile, fileStamp, saveBlob } from "@/lib/backup-file";
import {
  countsText,
  listBackups,
  makeBackup,
  readBackup,
  REASON_LABEL,
  type BackupInfo,
  type BackupReason,
} from "@/lib/backups";
import { importFiles, keepOnlyFiles } from "@/lib/files";
import { dateTime } from "@/lib/format";
import { mediaIds } from "@/lib/media";
import { carryPlaces } from "@/lib/places";
import { importPhotos, keepOnlyPhotos } from "@/lib/photos";
import { emptyData, sampleData } from "@/lib/sample";
import { messageOf } from "@/lib/session";
import { useStaff } from "@/lib/staff";
import { isData, replaceBook, upgrade, useData, useSessionUser } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Data } from "@/lib/types";
import { CsvSection } from "./csv-section";

/** Một lần thay cả sổ đang chờ chủ xưởng nhập mật khẩu. */
type Plan = {
  reason: BackupReason;
  title: string;
  body: string;
  action: string;
  done: string;
  next: () => Data;
  /** Ảnh phiếu, ảnh mã hàng và tệp tài liệu đi kèm một tệp sao lưu: đưa lên máy chủ trước khi thay sổ */
  photos?: unknown;
  files?: unknown;
};

/** Số bản sao lưu trên máy chủ hiện sẵn; còn lại bấm "Xem thêm". */
const SHOWN = 3;

const bookText = (d: Data) =>
  `${d.rolls.length} cây vải, ${d.customers.length} khách, ${d.slips.length} phiếu xuất và ${d.orders.length} đơn đặt hàng`;

/**
 * Sao lưu, khôi phục, nhập xuất CSV và xoá sổ. Chỉ chủ xưởng thấy thẻ này.
 *
 * Mọi việc thay cả sổ (xoá hết, nạp dữ liệu mẫu, khôi phục) đi qua cùng một hộp thoại: nhập lại mật khẩu, máy
 * chủ giữ một bản sao của sổ đang có, một tệp sao lưu tải về máy, rồi mới thay. Máy chủ cũng từ chối lần lưu
 * thay sổ nào không đi qua bước nhập mật khẩu (xem app/api/data/route.ts).
 */
export function DataCard({ onReplaced }: { onReplaced: (next: Data) => void }) {
  const data = useData();
  const user = useSessionUser();
  // Đơn mẫu được chia cho các tài khoản Bán hàng đang có, để bảng xếp hạng bán hàng có số liệu.
  const sellers = (useStaff() ?? []).filter((s) => s.active && s.role === "sales").map((s) => s.id);
  const file = useRef<HTMLInputElement>(null);

  const [plan, setPlan] = useState<Plan | null>(null);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  /** Việc đang chạy sau khi bấm đồng ý; rỗng là chưa chạy */
  const [step, setStep] = useState("");
  /** Tiến độ của nút "Tải bản sao lưu"; rỗng là không tải */
  const [saving, setSaving] = useState("");

  const [backups, setBackups] = useState<{ list: BackupInfo[]; missing: boolean } | null>(null);
  const [round, setRound] = useState(0);
  const [all, setAll] = useState(false);
  /** Bản sao lưu trên máy chủ đang được đọc để khôi phục hoặc tải về */
  const [reading, setReading] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    listBackups()
      .then((r) => alive && setBackups({ list: r.backups, missing: r.missing }))
      .catch(() => alive && setBackups((old) => old ?? { list: [], missing: false }));
    return () => {
      alive = false;
    };
  }, [round]);

  const ask = (p: Plan) => {
    setPlan(p);
    setPassword("");
    setError("");
    setOpen(true);
  };

  const download = async () => {
    setSaving("Đang chuẩn bị…");
    const { blob, media } = await backupFile(data, setSaving);
    saveBlob(blob, `crm-timo-sao-luu-${fileStamp()}.json`);
    setSaving("");
    if (!media)
      toast("Tệp vừa tải không kèm ảnh và tài liệu vì không đọc được chúng từ máy chủ.", "error");
  };

  const restoreFile = async (f: File) => {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(await f.text());
    } catch {
      // Không phải JSON: rơi xuống câu báo lỗi bên dưới.
    }
    if (!isData(parsed)) return toast("Tệp này không phải bản sao lưu của CRM TIMO.", "error");
    // Tách ảnh và tệp ra để không ghi vào sổ.
    const { photos, files, ...book } = parsed as Data & { photos?: unknown; files?: unknown };
    const next = upgrade(book, data);
    ask({
      reason: "restore",
      title: "Thay toàn bộ sổ hiện tại?",
      body: `Bản sao lưu có ${bookText(next)}. Sổ đang mở sẽ bị thay thế.`,
      action: "Khôi phục",
      done: "Đã khôi phục bản sao lưu.",
      next: () => next,
      photos,
      files,
    });
  };

  /** Đọc một bản sao lưu trên máy chủ; báo lỗi và trả về null nếu không đọc được. */
  const fetchBackup = async (b: BackupInfo) => {
    setReading(b.id);
    try {
      return upgrade(await readBackup(b.id), data);
    } catch (e) {
      toast(messageOf(e), "error");
      setRound((n) => n + 1);
      return null;
    } finally {
      setReading(null);
    }
  };

  const restoreBackup = async (b: BackupInfo) => {
    const next = await fetchBackup(b);
    if (!next) return;
    ask({
      reason: "restore",
      title: "Khôi phục bản sao lưu này?",
      body: `Bản lưu lúc ${dateTime(b.at)} có ${bookText(next)}. Sổ đang mở sẽ bị thay thế.`,
      action: "Khôi phục",
      done: "Đã khôi phục bản sao lưu.",
      // Ảnh và tệp của bản này vẫn nằm trên máy chủ, không phải nạp lại.
      next: () => next,
    });
  };

  const downloadBackup = async (b: BackupInfo) => {
    const book = await fetchBackup(b);
    if (!book) return;
    const { blob, media } = await backupFile(book);
    saveBlob(blob, `crm-timo-sao-luu-${fileStamp(new Date(b.at))}.json`);
    if (!media)
      toast("Tệp vừa tải không kèm ảnh và tài liệu vì không đọc được chúng từ máy chủ.", "error");
  };

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan || step) return;
    setError("");
    setStep("Đang lưu một bản sao trên máy chủ…");
    try {
      await makeBackup(password, plan.reason);
    } catch (err) {
      setStep("");
      return setError(messageOf(err));
    }
    // Từ đây máy chủ đã giữ sổ cũ, kể cả ảnh và tài liệu của nó.
    setRound((n) => n + 1);
    setStep("Đang tải bản sao lưu về máy…");
    const { blob, media } = await backupFile(data, setStep);
    saveBlob(blob, `crm-timo-sao-luu-${fileStamp()}.json`);
    if (plan.photos || plan.files) {
      setStep("Đang đưa ảnh và tài liệu của bản sao lưu lên máy chủ…");
      try {
        await importPhotos(plan.photos);
        await importFiles(plan.files);
      } catch {
        setStep("");
        return setError("Không đưa được ảnh hoặc tài liệu của bản sao lưu lên máy chủ nên sổ giữ nguyên.");
      }
    }
    setStep("Đang thay sổ…");
    // Vai trò là của tài khoản đang đăng nhập, khôi phục sổ không được đổi nó.
    const next = { ...plan.next(), role: data.role };
    const ok = await replaceBook(next);
    setStep("");
    setOpen(false);
    setPassword("");
    // Máy chủ từ chối hoặc chưa gửi được: câu báo đã hiện, ảnh và tệp của sổ cũ để nguyên.
    if (!ok) return;
    onReplaced(next);
    toast(
      media
        ? plan.done
        : `${plan.done} Tệp tải về máy không kèm ảnh và tài liệu; chúng vẫn được giữ cùng bản sao trên máy chủ.`,
    );
    // Dọn ảnh và tệp sổ mới không dùng. Thứ bản sao lưu trên máy chủ còn nhắc tới thì máy chủ giữ lại.
    const used = mediaIds(next);
    await keepOnlyPhotos(used.photos).catch(() => {});
    await keepOnlyFiles(used.files).catch(() => {});
  };

  const busy = !!step;
  const list = backups?.list ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Dữ liệu</CardTitle>
        <CardDescription>
          Sổ được lưu trong cơ sở dữ liệu trên máy chủ, mọi máy cùng mở một sổ. Thay cả sổ (khôi phục, xoá
          hết, nạp dữ liệu mẫu) phải nhập lại mật khẩu chủ xưởng, và sổ cũ luôn được giữ lại một bản.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="h-10" disabled={!!saving} onClick={() => void download()}>
              {saving ? <LoaderCircleIcon className="animate-spin" /> : <DownloadIcon />}
              {saving || "Tải bản sao lưu"}
            </Button>
            <Button variant="outline" className="h-10" onClick={() => file.current?.click()}>
              <UploadIcon />
              Khôi phục từ tệp
            </Button>
            <input
              ref={file}
              type="file"
              accept="application/json,.json"
              aria-label="Chọn tệp sao lưu"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void restoreFile(f);
              }}
            />
          </div>
          <p className="text-sm text-muted-foreground">
            Bản sao lưu là một tệp .json chứa cả sổ kèm ảnh và tài liệu, dùng để khôi phục về sau.
          </p>
        </div>

        <CsvSection />

        <div className="flex flex-col gap-3 border-t pt-5">
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold">Bản sao lưu trên máy chủ</h3>
            <p className="text-sm text-muted-foreground">
              Trước mỗi lần thay cả sổ, máy chủ tự giữ lại sổ đang có ở đây ít nhất 30 ngày, phòng khi bấm
              nhầm. Các bản này không xoá được từ ứng dụng.
            </p>
          </div>
          {backups?.missing ? (
            <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
              Cơ sở dữ liệu chưa được cập nhật nên chưa giữ được bản sao lưu, và chưa thay sổ được. Hãy
              chạy &quot;npm run db:migrate&quot; rồi tải lại trang.
            </p>
          ) : !backups ? (
            <p className="text-sm text-muted-foreground">Đang đọc…</p>
          ) : list.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có bản nào.</p>
          ) : (
            <>
              <ul className="divide-y rounded-lg border">
                {(all ? list : list.slice(0, SHOWN)).map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                    <div className="min-w-40 flex-1">
                      <p className="text-sm font-medium">
                        {dateTime(b.at)}{" "}
                        <span className="font-normal text-muted-foreground">
                          · {REASON_LABEL[b.reason]}
                          {b.by && ` · ${b.by}`}
                        </span>
                      </p>
                      <p className="text-sm text-muted-foreground">{countsText(b.counts)}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8"
                        disabled={reading !== null}
                        onClick={() => void restoreBackup(b)}
                      >
                        Khôi phục
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8"
                        disabled={reading !== null}
                        onClick={() => void downloadBackup(b)}
                      >
                        Tải về
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
              {list.length > SHOWN && (
                <Button variant="ghost" size="sm" className="self-start" onClick={() => setAll(!all)}>
                  {all ? "Thu gọn" : `Xem thêm ${list.length - SHOWN} bản cũ hơn`}
                </Button>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col gap-2 border-t pt-5">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              className="h-10"
              onClick={() =>
                ask({
                  reason: "wipe",
                  title: "Xoá hết và bắt đầu sổ mới?",
                  body: "Toàn bộ hàng, khách, phiếu, đơn đặt hàng kèm ảnh, tài liệu và công nợ sẽ mất khỏi sổ. Thông tin cơ sở, danh sách kho và chi nhánh được giữ lại.",
                  action: "Xoá hết",
                  done: "Đã tạo sổ mới.",
                  next: () => ({ ...carryPlaces(emptyData(), data), settings: data.settings }),
                })
              }
            >
              Xoá hết, bắt đầu sổ mới
            </Button>
            <Button
              variant="ghost"
              className="h-10"
              onClick={() =>
                ask({
                  reason: "sample",
                  title: "Nạp lại dữ liệu mẫu?",
                  body: `Sổ đang mở sẽ bị thay bằng dữ liệu mẫu. Thông tin cơ sở được giữ lại. ${
                    sellers.length
                      ? "Đơn mẫu được chia cho các tài khoản Bán hàng đang có."
                      : "Chưa có tài khoản Bán hàng nào nên đơn mẫu để ở Chưa giao."
                  }`,
                  action: "Nạp dữ liệu mẫu",
                  done: "Đã nạp dữ liệu mẫu.",
                  next: () => ({ ...sampleData(sellers), settings: data.settings }),
                })
              }
            >
              Nạp lại dữ liệu mẫu
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Chỉ chủ xưởng làm được hai việc này, và phải nhập lại mật khẩu.
          </p>
        </div>
      </CardContent>

      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent showCloseButton={false} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{plan?.title}</DialogTitle>
            <DialogDescription>{plan?.body}</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void run(e)} noValidate className="flex flex-col gap-4">
            {/* Trình quản lý mật khẩu cần biết đang hỏi mật khẩu của tài khoản nào. */}
            <input
              type="text"
              name="username"
              value={user?.username ?? ""}
              autoComplete="username"
              readOnly
              hidden
            />
            <div className="rounded-lg bg-muted px-3 py-2.5 text-sm">
              <p className="font-medium">Trước khi thay sổ, ứng dụng sẽ tự làm hai việc:</p>
              <ol className="list-decimal pl-5 text-muted-foreground">
                <li>Giữ một bản sao của sổ đang có trên máy chủ.</li>
                <li>Tải một tệp sao lưu về máy này.</li>
              </ol>
            </div>
            <Field label="Mật khẩu của bạn" hint="Mật khẩu đăng nhập của tài khoản chủ xưởng đang dùng.">
              {(id) => (
                <PasswordInput
                  id={id}
                  name="password"
                  autoComplete="current-password"
                  value={password}
                  disabled={busy}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError("");
                  }}
                />
              )}
            </Field>
            <FormMessage>{error}</FormMessage>
            {busy && (
              <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                <LoaderCircleIcon className="size-4 shrink-0 animate-spin" />
                {step}
              </p>
            )}
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" size="lg" />} disabled={busy}>
                Giữ lại
              </DialogClose>
              <Button type="submit" variant="destructive" size="lg" disabled={busy || !password}>
                {plan?.action}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
