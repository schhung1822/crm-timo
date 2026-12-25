"use client";

import { useEffect, useState } from "react";
import { cn } from "cn";
import { DownloadIcon, ExternalLinkIcon, Trash2Icon, XIcon } from "lucide-react";
import { Confirm, Field, Picker, TextInput } from "@/components/app/bits";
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
  accessOf,
  accessSummary,
  addDocs,
  addTextDoc,
  canEdit,
  canManage,
  deleteDoc,
  fileSize,
  GRANT_LABEL,
  GRANTABLE,
  grantedPeople,
  PRIVATE,
  ROLE_LABEL,
  roleGrant,
  updateDoc,
  userGrant,
  withRoleGrant,
  withUserGrant,
  type Access,
  type Grant,
  type Reader,
} from "@/lib/docs";
import { deleteFiles, MAX_FILE, readFile, saveFiles } from "@/lib/files";
import { date } from "@/lib/format";
import { CHAT_APPS, downloadFile, shareFile, type ChatApp } from "@/lib/share";
import { staffName, useStaff } from "@/lib/staff";
import { attempt, useSessionUser, whenSaved } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Doc } from "@/lib/types";

/**
 * Tài liệu vừa tạo, cần mở thẳng ở chế độ sửa. Trang của tài liệu dựng lần đầu khi địa chỉ trên thanh trình duyệt
 * chưa kịp đổi (địa chỉ chỉ đổi sau khi trang dựng xong), nên lần dựng đó chưa thấy đuôi #sua; ghi nhớ ở đây
 * để trang biết. Đuôi #sua vẫn giữ trên địa chỉ, để tải lại trang thì vẫn ở chế độ sửa.
 */
let fresh: number | null = null;
export const freshDoc = {
  mark: (id: number) => void (fresh = id),
  is: (id: number) => fresh === id,
  clear: () => void (fresh = null),
};

/** Người đang đăng nhập dưới dạng dùng để xét quyền trên tài liệu; null khi chưa đọc được tài khoản. */
export function useReader(): Reader | null {
  const user = useSessionUser();
  return user ? { id: user.id, role: user.role } : null;
}

/** Tên người tạo để hiện; tài liệu có từ trước khi ghi người tạo đều do chủ xưởng soạn. */
export function useAuthorName() {
  const staff = useStaff();
  return (doc: Pick<Doc, "authorId">) =>
    doc.authorId === null ? ROLE_LABEL.owner : staffName(staff, doc.authorId);
}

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

/** Chọn một mức quyền: các nút nằm liền nhau, bấm là đổi. */
function GrantPicker({
  label,
  value,
  options,
  locked = [],
  onChange,
}: {
  label: string;
  value: Grant;
  options: Grant[];
  /** Mức không chọn được lúc này (vd. "Không" khi tài liệu đang là tài liệu chung) */
  locked?: Grant[];
  onChange: (grant: Grant) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex shrink-0 overflow-hidden rounded-lg border bg-card"
    >
      {options.map((grant) => (
        <button
          key={grant}
          type="button"
          role="radio"
          aria-checked={value === grant}
          disabled={locked.includes(grant)}
          onClick={() => onChange(grant)}
          className={cn(
            "h-9 min-w-11 px-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset disabled:opacity-40 [&+&]:border-l",
            value === grant
              ? "bg-primary font-medium text-primary-foreground"
              : "enabled:hover:bg-muted",
          )}
        >
          {GRANT_LABEL[grant]}
        </button>
      ))}
    </div>
  );
}

const grantRow = "flex min-h-9 items-center gap-2 text-sm";

/**
 * Hộp phân quyền của một tài liệu: tài liệu chung, mức Xem hoặc Sửa cho từng nhóm (vai trò) và cho từng người.
 * `authorId` là người tạo (đang tạo mới thì là chính mình): họ vốn toàn quyền nên không nằm trong danh sách.
 */
export function AccessPicker({
  value,
  authorId,
  onChange,
}: {
  value: Access;
  authorId: number | null;
  onChange: (access: Access) => void;
}) {
  const staff = useStaff();
  const people = grantedPeople(value);
  // Chỉ gợi ý người mở được tài liệu: đang hoạt động và vai trò của họ vào được mục Tài liệu.
  const candidates = (staff ?? []).filter(
    (s) =>
      s.active && s.seesDocs && s.role !== "owner" && s.id !== authorId && !people.includes(s.id),
  );
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-1.5 text-sm font-medium">Phân quyền</legend>
      <label className="flex min-h-10 items-center gap-2.5 rounded-lg bg-muted px-3 py-1.5 text-sm">
        <Checkbox
          checked={value.shared}
          onCheckedChange={(on) => onChange({ ...value, shared: on })}
        />
        <span className="font-medium">Tài liệu chung</span>
        <span className="ml-auto text-xs text-muted-foreground">ai cũng xem được</span>
      </label>

      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-medium text-muted-foreground">Theo nhóm</p>
        {GRANTABLE.map((role) => (
          <div key={role} className={grantRow}>
            <span className="min-w-0 flex-1 truncate">{ROLE_LABEL[role]}</span>
            <GrantPicker
              label={`Quyền của nhóm ${ROLE_LABEL[role]}`}
              value={roleGrant(value, role)}
              options={["none", "view", "edit"]}
              locked={value.shared ? ["none"] : []}
              onChange={(grant) => onChange(withRoleGrant(value, role, grant))}
            />
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-medium text-muted-foreground">Theo người</p>
        {people.map((id) => {
          const person = staff?.find((s) => s.id === id);
          const name = staffName(staff, id);
          return (
            <div key={id} className={grantRow}>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{name}</span>
                {person && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {ROLE_LABEL[person.role]}
                    {!person.active
                      ? ", tài khoản đã khoá"
                      : !person.seesDocs
                        ? ", chưa vào được mục Tài liệu"
                        : ""}
                  </span>
                )}
              </span>
              <GrantPicker
                label={`Quyền của ${name}`}
                value={userGrant(value, id)}
                options={["view", "edit"]}
                onChange={(grant) => onChange(withUserGrant(value, id, grant))}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-9 shrink-0"
                aria-label={`Bỏ quyền của ${name}`}
                onClick={() => onChange(withUserGrant(value, id, "none"))}
              >
                <XIcon />
              </Button>
            </div>
          );
        })}
        {candidates.length > 0 ? (
          <Picker
            label="Thêm người được xem hoặc sửa"
            placeholder="Thêm người…"
            value={null}
            options={candidates.map((s) => ({
              value: s.id,
              label: `${s.displayName} (${ROLE_LABEL[s.role]})`,
            }))}
            onChange={(id) => onChange(withUserGrant(value, id, "view"))}
          />
        ) : (
          !people.length && (
            <p className="text-sm text-muted-foreground">
              {staff ? "Chưa có tài khoản nào khác để cấp quyền riêng." : "Đang tải danh sách…"}
            </p>
          )
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        Người tạo và chủ xưởng luôn xem, sửa, đổi quyền và xoá được tài liệu.
      </p>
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
  const me = useReader();
  const [template, setTemplate] = useState(() => docTemplate(initial).key);
  const [name, setName] = useState(() => (template === "blank" ? "" : docTemplate(template).name));
  const [access, setAccess] = useState<Access>(PRIVATE);

  const pick = (key: string) => {
    // Tên chưa gõ tay (trống hoặc đang là tên của mẫu) thì đổi theo mẫu vừa chọn.
    const untouched = !name.trim() || DOC_TEMPLATES.some((t) => t.name === name);
    setTemplate(key);
    if (untouched) setName(key === "blank" ? "" : docTemplate(key).name);
  };

  const save = () => {
    if (!me) return;
    const doc = attempt((d) =>
      addTextDoc(d, me, {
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
      <AccessPicker value={access} authorId={me?.id ?? null} onChange={setAccess} />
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
  const me = useReader();
  const [note, setNote] = useState("");
  const [access, setAccess] = useState<Access>(PRIVATE);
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
    if (!me) return;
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
        me,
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
      <AccessPicker value={access} authorId={me?.id ?? null} onChange={setAccess} />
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
  onClose,
}: {
  doc: Doc | null;
  open: boolean;
  onClose: () => void;
}) {
  const me = useReader();
  const editable = !!doc && !!me && canEdit(doc, me);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      {/* Máy tính: người sửa được thấy hai cột, xem và chia sẻ bên trái, sửa thông tin bên phải. */}
      <DialogContent
        className={editable ? "md:max-w-3xl" : "md:max-w-lg"}
        bodyClassName={cn("gap-3", editable && "md:grid-cols-2 md:items-start md:gap-x-5")}
      >
        {doc && me && <DocBody key={doc.id} doc={doc} me={me} onClose={onClose} />}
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

function DocBody({ doc, me, onClose }: { doc: Doc; me: Reader; onClose: () => void }) {
  const file = useFile(doc);
  const staff = useStaff();
  const authorName = useAuthorName();
  /** Sửa được tên và ghi chú; đổi quyền và xoá thì phải là người tạo hoặc chủ xưởng. */
  const editable = canEdit(doc, me);
  const manager = canManage(doc, me);
  const [form, setForm] = useState({ name: doc.name, note: doc.note, ...accessOf(doc) });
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
      <DialogHeader className={cn("gap-1", editable && "md:col-span-2")}>
        <DialogTitle className="line-clamp-2 pr-8 leading-snug">{doc.name}</DialogTitle>
        <DialogDescription>
          <span className="flex">
            <span className="truncate">{doc.fileName}</span>
            <span className="shrink-0">
              &nbsp;· {fileSize(doc.size)} · {date(doc.date)}
            </span>
          </span>
          {!manager && <span className="block">Người tạo: {authorName(doc)}</span>}
          {!editable && doc.note && <span className="block">{doc.note}</span>}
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

      {editable && (
        <form
          className="flex min-w-0 flex-col gap-3 border-t pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-5"
          onSubmit={(e) => {
            e.preventDefault();
            const ok = attempt((d) => {
              updateDoc(d, me, doc.id, form);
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
          {manager ? (
            <AccessPicker
              value={accessOf(form)}
              authorId={doc.authorId}
              onChange={(access) => setForm({ ...form, ...access })}
            />
          ) : (
            <p className="rounded-lg bg-muted px-3 py-2 text-sm">
              <span className="font-medium">Phân quyền:</span>{" "}
              {accessSummary(doc, (id) => staffName(staff, id))}. Chỉ người tạo và chủ xưởng đổi
              được quyền hoặc xoá tài liệu.
            </p>
          )}
          <div className="flex justify-between gap-2">
            {manager && (
              <Button type="button" variant="destructive" size="lg" onClick={() => setAsking(true)}>
                <Trash2Icon />
                Xoá
              </Button>
            )}
            <Button type="submit" size="lg" className="ml-auto">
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
                deleteDoc(d, me, doc.id);
                return true;
              });
              if (!ok) return;
              onClose();
              toast("Đã xoá tài liệu.");
              // Chờ máy chủ nhận việc xoá rồi mới xoá tệp: lỡ lưu không được thì tài liệu vẫn còn tệp.
              void whenSaved().then((saved) => {
                if (saved) void deleteFiles([doc.fileId]).catch(() => {});
              });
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
