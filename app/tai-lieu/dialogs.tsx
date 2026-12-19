"use client";

import { useEffect, useState } from "react";
import { DownloadIcon, ExternalLinkIcon, Trash2Icon } from "lucide-react";
import { Confirm, Field, TextInput } from "@/components/app/bits";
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
import { addDocs, deleteDoc, fileSize, GRANTABLE, ROLE_LABEL, updateDoc } from "@/lib/docs";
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
const PREVIEW = ["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp", "text/plain"];

type Access = Pick<Doc, "shared" | "roles">;

function AccessPicker({ value, onChange }: { value: Access; onChange: (access: Access) => void }) {
  const { shared, roles } = value;
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Quyền xem</legend>
      <label className="flex items-start gap-2.5 rounded-lg bg-muted px-3 py-2.5 text-sm">
        <Checkbox
          className="mt-0.5"
          checked={shared}
          onCheckedChange={(on) => onChange({ shared: on, roles })}
        />
        <span>
          <span className="block font-medium">Tài liệu chung</span>
          <span className="block text-muted-foreground">Ai dùng CRM cũng xem được.</span>
        </span>
      </label>
      {!shared && (
        <>
          <p className="mt-3 mb-1 text-sm text-muted-foreground">
            Hoặc chỉ cho vai trò được chọn. Chủ xưởng luôn đọc được.
          </p>
          <div className="flex flex-col">
            {GRANTABLE.map((role) => (
              <label key={role} className="flex h-9 items-center gap-2.5 px-3 text-sm">
                <Checkbox
                  checked={roles.includes(role)}
                  onCheckedChange={(on) =>
                    onChange({ shared, roles: on ? [...roles, role] : roles.filter((r) => r !== role) })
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
      return toast("Không lưu được tệp. Kiểm tra dung lượng còn trống của máy.", "error");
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
      <DialogContent>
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
      const text = type === "text/plain" ? (await blob.slice(0, 4000).text()) : "";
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
      <DialogHeader>
        <DialogTitle className="pr-8 leading-snug">{doc.name}</DialogTitle>
        <DialogDescription>
          {doc.fileName}, {fileSize(doc.size)}, {date(doc.date)}
          {!owner && doc.note && `. ${doc.note}`}
        </DialogDescription>
      </DialogHeader>

      {file === "missing" ? (
        <p className="text-sm text-destructive">Không tìm thấy tệp trên máy này.</p>
      ) : (
        ready && <Preview doc={doc} file={ready} />
      )}

      <div>
        <p className="mb-1.5 text-sm font-medium">Chia sẻ qua</p>
        <div className="grid grid-cols-3 gap-2">
          {CHAT_APPS.map((app) => (
            <Button
              key={app.name}
              variant="outline"
              className="h-10"
              disabled={!ready}
              onClick={() => share(app)}
            >
              <span
                aria-hidden="true"
                className="size-2.5 rounded-full"
                style={{ background: app.color }}
              />
              {app.name}
            </Button>
          ))}
        </div>
        <Button variant="ghost" className="mt-2 h-10 w-full" disabled={!ready} onClick={download}>
          <DownloadIcon />
          Tải về
        </Button>
      </div>

      {owner && (
        <form
          className="flex flex-col gap-4 border-t pt-4"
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
            <Button
              type="button"
              variant="destructive"
              size="lg"
              onClick={() => setAsking(true)}
            >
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

function Preview({ doc, file }: { doc: Doc; file: Loaded }) {
  if (!PREVIEW.includes(doc.type)) return null;
  if (doc.type === "text/plain")
    return (
      <pre className="max-h-48 overflow-auto rounded-lg bg-muted p-3 font-sans text-sm whitespace-pre-wrap">
        {file.text}
      </pre>
    );
  if (doc.type.startsWith("image/"))
    // Ảnh nằm trong máy (blob:), bộ tối ưu ảnh của Next không đọc được.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={file.url} alt={doc.name} className="max-h-64 w-full rounded-lg object-contain" />;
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
