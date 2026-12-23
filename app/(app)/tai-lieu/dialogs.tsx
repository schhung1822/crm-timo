"use client";

import { useEffect, useState } from "react";
import { cn } from "cn";
import { DownloadIcon, ExternalLinkIcon, Trash2Icon } from "lucide-react";
import { Confirm, Field, TextInput } from "@/components/app/bits";
import { BrandIcon } from "@/components/app/brand-icon";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DOC_TEMPLATES, docTemplate } from "@/lib/doc-templates";
import {
  addDocs,
  addTextDoc,
  deleteDoc,
  fileSize,
  GRANTABLE,
  ROLE_LABEL,
  updateDoc,
} from "@/lib/docs";
import { deleteFiles, MAX_FILE, readFile, saveFiles } from "@/lib/files";
import { date } from "@/lib/format";
import { CHAT_APPS, downloadFile, shareFile, type ChatApp } from "@/lib/share";
import { attempt } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Doc } from "@/lib/types";

/**
 * Chỉ những kiểu này được mở ngay trong trình duyệt. Tệp HTML hay SVG mà mở cùng nguồn
 * với ứng dụng thì có thể chạy mã và đọc được sổ, nên chỉ cho tải về.
 */
const PREVIEW = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "text/plain",
];

const shareButton = "h-16 flex-col gap-1 px-1 text-xs";

export type Access = Pick<Doc, "shared" | "roles">;

export function AccessPicker({
  value,
  onChange,
}: {
  value: Access;
  onChange: (access: Access) => void;
}) {
  const { shared, roles } = value;
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Quyền xem</legend>
      <label className="flex min-h-10 items-center gap-2.5 rounded-lg bg-muted px-3 py-1.5 text-sm">
        <Checkbox checked={shared} onCheckedChange={(on) => onChange({ shared: on, roles })} />
        <span className="font-medium">Tài liệu chung</span>
        <span className="ml-auto text-xs text-muted-foreground">ai cũng xem được</span>
      </label>
      {!shared && (
        <>
          <p className="mt-2 mb-1.5 text-xs text-muted-foreground">
            Hoặc chọn vai trò. Chủ xưởng luôn xem được.
          </p>
          <div className="grid grid-cols-3 gap-2">
            {GRANTABLE.map((role) => (
              <label
                key={role}
                className="flex h-10 items-center justify-center gap-1.5 rounded-lg border text-sm has-data-checked:border-primary has-data-checked:bg-secondary"
              >
                <Checkbox
                  checked={roles.includes(role)}
                  onCheckedChange={(on) =>
                    onChange({
                      shared,
                      roles: on ? [...roles, role] : roles.filter((r) => r !== role),
                    })
                  }
                />
                {ROLE_LABEL[role]}
              </label>
            ))}
          </div>
        </>
      )}
    </fieldset>
  );
}

/** Hộp tạo tài liệu soạn trên web: đặt tên, chọn mẫu và quyền xem; nội dung sửa ở trang của tài liệu. */
export function ComposeDialog({
  open,
  template = "blank",
  onClose,
  onCreated,
}: {
  open: boolean;
  /** Mẫu chọn sẵn khi mở */
  template?: string;
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Soạn tài liệu mới</DialogTitle>
          <DialogDescription>
            Tài liệu viết và sửa ngay trên web. Chọn một mẫu để có sẵn khung nội dung.
          </DialogDescription>
        </DialogHeader>
        {/* Nội dung popup bị gỡ khi đóng nên lần mở sau bắt đầu trống. */}
        <ComposeForm initial={template} onClose={onClose} onCreated={onCreated} />
      </DialogContent>
    </Dialog>
  );
}

function ComposeForm({
  initial,
  onClose,
  onCreated,
}: {
  initial: string;
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const [template, setTemplate] = useState(() => docTemplate(initial).key);
  const [name, setName] = useState(() => (template === "blank" ? "" : docTemplate(template).name));
  const [access, setAccess] = useState<Access>({ shared: false, roles: [] });

  const pick = (key: string) => {
    // Tên chưa gõ tay (trống hoặc đang là tên của mẫu) thì đổi theo mẫu vừa chọn.
    const untouched = !name.trim() || DOC_TEMPLATES.some((t) => t.name === name);
    setTemplate(key);
    if (untouched) setName(key === "blank" ? "" : docTemplate(key).name);
  };

  const save = () => {
    const doc = attempt((d) =>
      addTextDoc(d, {
        name,
        note: "",
        ...access,
        body: docTemplate(template).body,
      }),
    );
    if (!doc) return;
    onClose();
    onCreated(doc.id);
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Mẫu</legend>
        <div className="flex flex-col gap-2">
          {DOC_TEMPLATES.map((t) => (
            <label
              key={t.key}
              className="flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-sm has-checked:border-primary has-checked:bg-secondary"
            >
              <input
                type="radio"
                name="doc-template"
                className="mt-1 accent-primary"
                checked={template === t.key}
                onChange={() => pick(t.key)}
              />
              <span className="min-w-0">
                <span className="block font-medium">{t.name}</span>
                <span className="block text-xs text-muted-foreground">{t.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Tên tài liệu">
        {(id) => (
          <TextInput
            id={id}
            placeholder="Ví dụ Chính sách mua hàng"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </Field>
      <AccessPicker value={access} onChange={setAccess} />
      <DialogFooter>
        <Button type="submit" size="lg">
          Tạo và soạn nội dung
        </Button>
      </DialogFooter>
    </form>
  );
}

export function UploadDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tải tài liệu lên</DialogTitle>
          <DialogDescription>Mỗi tệp tối đa {fileSize(MAX_FILE)}.</DialogDescription>
        </DialogHeader>
        {/* Nội dung popup bị gỡ khi đóng nên lần mở sau bắt đầu trống. */}
        <UploadForm onDone={onClose} />
      </DialogContent>
    </Dialog>
  );
}

function UploadForm({ onDone }: { onDone: () => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [access, setAccess] = useState<Access>({ shared: false, roles: [] });
  const [saving, setSaving] = useState(false);
  const one = files.length === 1;

  const pick = (list: File[]) => {
    const fit = list.filter((f) => f.size <= MAX_FILE);
    if (fit.length < list.length)
      toast(`Bỏ qua ${list.length - fit.length} tệp lớn hơn ${fileSize(MAX_FILE)}.`, "error");
    setFiles(fit);
    setName(fit.length === 1 ? fit[0].name.replace(/\.[^.]+$/, "") : "");
  };

  const save = async () => {
    if (!files.length) return toast("Chưa chọn tệp.", "error");
    setSaving(true);
    let ids: string[];
    try {
      ids = await saveFiles(files);
    } catch {
      setSaving(false);
      return toast("Không tải được tệp lên máy chủ. Hãy thử lại.", "error");
    }
    const ok = attempt((d) => {
      addDocs(
        d,
        files.map((f, i) => ({
          name: one ? name : f.name.replace(/\.[^.]+$/, ""),
          note,
          ...access,
          fileName: f.name,
          type: f.type || "application/octet-stream",
          size: f.size,
          fileId: ids[i],
        })),
      );
      return true;
    });
    setSaving(false);
    if (!ok) return void deleteFiles(ids).catch(() => {});
    toast(`Đã thêm ${files.length} tài liệu.`);
    onDone();
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Field label="Tệp">
        {(id) => (
          <input
            id={id}
            type="file"
            multiple
            onChange={(e) => pick([...(e.target.files ?? [])])}
            className="w-full rounded-lg border border-input bg-card p-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:font-medium file:text-secondary-foreground"
          />
        )}
      </Field>
      {one && (
        <Field label="Tên tài liệu">
          {(id) => <TextInput id={id} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
      )}
      <Field label="Ghi chú">
        {(id) => <TextInput id={id} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <AccessPicker value={access} onChange={setAccess} />
      <DialogFooter>
        <Button type="submit" size="lg" disabled={saving}>
          {saving ? "Đang lưu…" : "Lưu tài liệu"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DocDialog({
  doc,
  open,
  owner,
  onClose,
}: {
  doc: Doc | null;
  open: boolean;
  owner: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      {/* Máy tính: chủ xưởng thấy hai cột, xem và chia sẻ bên trái, sửa thông tin bên phải. */}
      <DialogContent
        className={owner ? "md:max-w-3xl" : "md:max-w-lg"}
        bodyClassName={cn("gap-3", owner && "md:grid-cols-2 md:items-start md:gap-x-5")}
      >
        {doc && <DocBody key={doc.id} doc={doc} owner={owner} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

type Loaded = { blob: Blob; url: string; text: string };

/** Đọc tệp ngay khi mở popup, để bấm chia sẻ là gửi được luôn (trình duyệt đòi vậy). */
function useFile(doc: Doc) {
  const [file, setFile] = useState<Loaded | "missing" | null>(null);
  useEffect(() => {
    let url = "";
    let gone = false;
    void (async () => {
      const raw = await readFile(doc.fileId).catch(() => null);
      if (gone) return;
      if (!raw) return setFile("missing");
      const type = PREVIEW.includes(doc.type) ? doc.type : "application/octet-stream";
      const blob = new Blob([raw], {
        type: type === "text/plain" ? "text/plain;charset=utf-8" : type,
      });
      const text = type === "text/plain" ? await blob.slice(0, 4000).text() : "";
      if (gone) return;
      url = URL.createObjectURL(blob);
      setFile({ blob, url, text });
    })();
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [doc.fileId, doc.type]);
  return file;
}

function DocBody({ doc, owner, onClose }: { doc: Doc; owner: boolean; onClose: () => void }) {
  const file = useFile(doc);
  const [form, setForm] = useState({
    name: doc.name,
    note: doc.note,
    shared: doc.shared,
    roles: doc.roles,
  });
  const [asking, setAsking] = useState(false);
  const ready = file && file !== "missing" ? file : null;

  const download = () => ready && downloadFile(ready.blob, doc.fileName);

  const share = (app: ChatApp) => {
    if (!ready) return;
    const type = ready.blob.type.split(";")[0];
    void shareFile(new File([ready.blob], doc.fileName, { type }), app);
  };

  return (
    <>
      <DialogHeader className={cn("gap-1", owner && "md:col-span-2")}>
        <DialogTitle className="line-clamp-2 pr-8 leading-snug">{doc.name}</DialogTitle>
        <DialogDescription>
          <span className="flex">
            <span className="truncate">{doc.fileName}</span>
            <span className="shrink-0">
              &nbsp;· {fileSize(doc.size)} · {date(doc.date)}
            </span>
          </span>
          {!owner && doc.note && <span className="block">{doc.note}</span>}
        </DialogDescription>
      </DialogHeader>

      <div className="flex min-w-0 flex-col gap-3">
        {file === "missing" ? (
          <p className="text-sm text-destructive">Không tìm thấy tệp trên máy này.</p>
        ) : (
          <Preview doc={doc} file={ready} />
        )}

        <div>
          <p className="mb-1.5 text-sm font-medium">Chia sẻ qua</p>
          <div className="grid grid-cols-4 gap-2">
            {CHAT_APPS.map((app) => (
              <Button
                key={app.name}
                variant="outline"
                className={shareButton}
                disabled={!ready}
                onClick={() => share(app)}
              >
                <BrandIcon app={app} />
                {app.name}
              </Button>
            ))}
            <Button variant="outline" className={shareButton} disabled={!ready} onClick={download}>
              <span className="flex size-8 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
                <DownloadIcon />
              </span>
              Tải về
            </Button>
          </div>
        </div>
      </div>

      {owner && (
        <form
          className="flex min-w-0 flex-col gap-3 border-t pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-5"
          onSubmit={(e) => {
            e.preventDefault();
            const ok = attempt((d) => {
              updateDoc(d, doc.id, form);
              return true;
            });
            if (ok) toast("Đã lưu tài liệu.");
          }}
        >
          <Field label="Tên tài liệu">
            {(id) => (
              <TextInput
                id={id}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            )}
          </Field>
          <Field label="Ghi chú">
            {(id) => (
              <TextInput
                id={id}
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            )}
          </Field>
          <AccessPicker value={form} onChange={(access) => setForm({ ...form, ...access })} />
          <div className="flex justify-between gap-2">
            <Button type="button" variant="destructive" size="lg" onClick={() => setAsking(true)}>
              <Trash2Icon />
              Xoá
            </Button>
            <Button type="submit" size="lg">
              Lưu thay đổi
            </Button>
          </div>
          <Confirm
            open={asking}
            onOpenChange={setAsking}
            title="Xoá tài liệu này?"
            body={`“${doc.name}” sẽ bị xoá khỏi CRM, không lấy lại được.`}
            action="Xoá"
            onConfirm={() => {
              const ok = attempt((d) => {
                deleteDoc(d, doc.id);
                return true;
              });
              if (!ok) return;
              onClose();
              void deleteFiles([doc.fileId]).catch(() => {});
              toast("Đã xoá tài liệu.");
            }}
          />
        </form>
      )}
    </>
  );
}

/** Khung ảnh giữ sẵn chiều cao để popup không giật khi tệp đọc xong. */
function Preview({ doc, file }: { doc: Doc; file: Loaded | null }) {
  if (doc.type.startsWith("image/") && PREVIEW.includes(doc.type))
    return (
      <div className="h-40 rounded-lg bg-muted md:h-72">
        {file && (
          // Ảnh nằm trong máy (blob:), bộ tối ưu ảnh của Next không đọc được.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={file.url} alt={doc.name} className="size-full object-scale-down" />
        )}
      </div>
    );
  if (!file || !PREVIEW.includes(doc.type)) return null;
  if (doc.type === "text/plain")
    return (
      <pre className="max-h-40 overflow-auto rounded-lg bg-muted p-3 font-sans text-sm wrap-anywhere whitespace-pre-wrap md:max-h-72">
        {file.text}
      </pre>
    );
  return (
    <a
      href={file.url}
      target="_blank"
      rel="noreferrer"
      className={buttonVariants({ variant: "secondary", size: "lg" })}
    >
      <ExternalLinkIcon />
      Mở PDF
    </a>
  );
}
