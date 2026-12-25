"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "cn";
import { PencilIcon, PrinterIcon, Trash2Icon } from "lucide-react";
import { Confirm, Empty, Field, goldButton, TextInput } from "@/components/app/bits";
import {
  PdfDownload,
  PdfNotice,
  pdfName,
  PdfShare,
  usePdfFile,
} from "@/components/app/pdf-actions";
import { isEmptyHtml, RichEditor, RichText, sanitizeHtml } from "@/components/app/rich-text";
import { Button } from "@/components/ui/button";
import {
  accessOf,
  accessSummary,
  canEdit,
  canManage,
  canRead,
  deleteDoc,
  docImageIds,
  updateTextDoc,
  type Reader,
} from "@/lib/docs";
import { date } from "@/lib/format";
import { deletePhotos } from "@/lib/photos";
import { staffName, useStaff } from "@/lib/staff";
import { attempt, useData, whenSaved } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Doc } from "@/lib/types";
import { Crumbs } from "../crumbs";
import { AccessPicker, freshDoc, useAuthorName, useReader } from "../dialogs";

/**
 * Khung của trang tài liệu: nội dung nằm giữa trang. Màn hình rộng (xl) có thêm cột thông tin bên
 * phải, bám theo khi cuộn; màn hình hẹp hơn thì cột đó xuống dưới nội dung.
 */
const page = "mx-auto w-full max-w-3xl";
const pageWithSide = "xl:max-w-6xl";
const columns =
  "flex flex-col gap-4 xl:grid xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start xl:gap-6";
const side = "flex flex-col gap-4 rounded-xl border bg-card p-4 xl:sticky xl:top-8";
const sideTitle = "text-sm font-semibold";

/**
 * Trang của một tài liệu soạn trên web: ai được chia sẻ thì đọc; người tạo, chủ xưởng và người được cấp
 * quyền sửa thì sửa ngay tại đây.
 */
export function TextDocView() {
  const data = useData();
  const me = useReader();
  const { id } = useParams<{ id: string }>();
  const doc = me
    ? data.docs.find((d) => d.id === Number(id) && d.kind === "text" && canRead(d, me))
    : undefined;
  if (!doc || !me)
    return (
      <div className={page}>
        <Crumbs title="Không tìm thấy" />
        <Empty>Không có tài liệu này, hoặc tài liệu chưa được chia sẻ cho bạn.</Empty>
      </div>
    );
  return <TextDoc key={doc.id} doc={doc} me={me} />;
}

function TextDoc({ doc, me }: { doc: Doc; me: Reader }) {
  const router = useRouter();
  const staff = useStaff();
  const authorName = useAuthorName();
  /** Sửa được nội dung; đổi quyền và xoá thì phải là người tạo hoặc chủ xưởng (`manager`). */
  const editable = canEdit(doc, me);
  const manager = canManage(doc, me);
  // Vừa tạo xong thì mở thẳng chế độ sửa: lúc chuyển từ trang danh sách sang thì dựa vào `freshDoc` (địa chỉ
  // chưa kịp đổi), lúc tải lại trang thì dựa vào đuôi #sua trên địa chỉ.
  const [editing, setEditing] = useState(
    () => editable && (freshDoc.is(doc.id) || location.hash === "#sua"),
  );
  // Rời trang mà chưa lưu hay huỷ thì cũng thôi nhớ, để lần sau mở lại tài liệu này là chế độ xem.
  useEffect(() => freshDoc.clear, []);
  const shop = useData().settings.shopName;
  const empty = isEmptyHtml(doc.body);
  // Tải về và gửi đi đều là tệp PDF, dựng sẵn khi đang xem; lúc đang sửa hay tài liệu trống thì thôi.
  const pdf = usePdfFile(
    pdfName(doc.name),
    editing || empty ? null : JSON.stringify([doc.name, doc.note, doc.date, doc.body, shop]),
    (make) => make.textDoc(doc, sanitizeHtml(doc.body), shop),
  );

  // Đang sửa mà bị thu quyền sửa thì trở về chế độ xem.
  if (editing && editable)
    return (
      <Editor
        doc={doc}
        me={me}
        onDone={() => {
          freshDoc.clear();
          history.replaceState(null, "", location.pathname);
          setEditing(false);
        }}
        onDeleted={() => router.replace("/tai-lieu")}
      />
    );

  return (
    // Người sửa được có cột thông tin bên phải, cùng chỗ với cột tuỳ chọn lúc sửa, nên bấm "Sửa" nội
    // dung không nhảy chỗ. Người chỉ đọc thì chỉ có tài liệu nằm giữa trang.
    <div className={cn(page, editable && pageWithSide)}>
      <Crumbs title={doc.name}>
        <PdfDownload pdf={pdf} off={empty} />
        <Button
          variant="outline"
          className="h-10 bg-card"
          disabled={empty}
          onClick={() => window.print()}
        >
          <PrinterIcon />
          <span className="max-sm:sr-only">In</span>
        </Button>
        <PdfShare pdf={pdf} />
        {editable && (
          <Button className={cn(goldButton, "h-10")} onClick={() => setEditing(true)}>
            <PencilIcon />
            Sửa
          </Button>
        )}
      </Crumbs>
      <PdfNotice pdf={pdf} className="mb-4" />

      <div className={cn(editable && columns)}>
        <article className="min-w-0 rounded-xl border bg-card px-5 py-6 md:px-10 md:py-9">
          <h1 className="text-2xl leading-tight font-bold">{doc.name}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Sửa lần cuối {date(doc.date)}
            {!editable && `. Người tạo: ${authorName(doc)}`}
          </p>
          {doc.note && <p className="mt-1 text-sm text-muted-foreground">{doc.note}</p>}
          <hr className="my-5" />
          {empty ? (
            <p className="text-muted-foreground">
              Tài liệu chưa có nội dung.{editable && " Bấm “Sửa” để bắt đầu soạn."}
            </p>
          ) : (
            <RichText html={doc.body} />
          )}
        </article>

        {editable && (
          <aside className={side} aria-label="Thông tin tài liệu">
            <h2 className={sideTitle}>Thông tin tài liệu</h2>
            <dl className="flex flex-col gap-3 text-sm">
              <div>
                <dt className="text-muted-foreground">Người tạo</dt>
                <dd className="font-medium">{authorName(doc)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Phân quyền</dt>
                <dd className="font-medium">
                  {accessSummary(doc, (id) => staffName(staff, id))}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Ghi chú</dt>
                <dd className={cn(doc.note ? "font-medium" : "text-muted-foreground")}>
                  {doc.note || "Chưa có"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Sửa lần cuối</dt>
                <dd className="font-medium">{date(doc.date)}</dd>
              </div>
            </dl>
            <p className="border-t pt-3 text-sm text-muted-foreground">
              {manager
                ? "Bấm “Sửa” để đổi tên, nội dung, ghi chú hoặc phân quyền."
                : "Bạn được sửa tên, nội dung và ghi chú. Đổi quyền và xoá tài liệu là việc của người tạo và chủ xưởng."}
            </p>
          </aside>
        )}
      </div>

      {createPortal(
        <div className="print-root print-doc">
          <h1 className="mb-4 text-2xl font-bold">{doc.name}</h1>
          <RichText html={doc.body} />
        </div>,
        document.body,
      )}
    </div>
  );
}

function Editor({
  doc,
  me,
  onDone,
  onDeleted,
}: {
  doc: Doc;
  me: Reader;
  onDone: () => void;
  onDeleted: () => void;
}) {
  const staff = useStaff();
  const manager = canManage(doc, me);
  const [form, setForm] = useState({ name: doc.name, note: doc.note, ...accessOf(doc) });
  /** HTML thô của khung soạn; null khi chưa gõ gì. */
  const [html, setHtml] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const dirty =
    html !== null ||
    form.name !== doc.name ||
    form.note !== doc.note ||
    JSON.stringify(accessOf(form)) !== JSON.stringify(accessOf(doc));

  /** Ảnh có trong tài liệu lúc mở, và ảnh tải lên trong lần sửa này: để dọn ảnh không còn dùng khỏi kho ảnh. */
  const had = useRef(docImageIds(doc.body));
  const uploads = useRef<string[]>([]);
  /** Đã lưu, huỷ hoặc xoá: phần dọn ảnh đã có nơi lo. */
  const settled = useRef(false);
  const unsaved = () => uploads.current.filter((id) => !had.current.includes(id));
  const dropPhotos = (ids: string[]) => {
    if (ids.length) void deletePhotos(ids).catch(() => {});
  };
  /** Dọn sau khi máy chủ đã nhận bản mới: lỡ lưu không được thì tài liệu cũ vẫn còn đủ ảnh. */
  const dropWhenSaved = (ids: string[]) => {
    if (ids.length)
      void whenSaved().then((saved) => {
        if (saved) dropPhotos(ids);
      });
  };

  // Rời trang giữa chừng (bấm sang mục khác) thì ảnh vừa tải lên mà chưa lưu vào đâu được xoá đi.
  // Chỉ chạy lúc gỡ khung sửa; các hàm dùng ở đây chỉ đọc ref.
  useEffect(
    () => () => {
      if (!settled.current) dropPhotos(unsaved());
    },
    [],
  );

  // Đóng tab hay tải lại trang lúc đang sửa dở thì trình duyệt hỏi lại.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = () => {
    const body = html === null ? doc.body : sanitizeHtml(html);
    const ok = attempt((d) => {
      updateTextDoc(d, me, doc.id, { ...form, body });
      return true;
    });
    if (!ok) return;
    toast("Đã lưu tài liệu.");
    settled.current = true;
    const kept = docImageIds(body);
    dropWhenSaved(
      [...new Set([...had.current, ...uploads.current])].filter((id) => !kept.includes(id)),
    );
    onDone();
  };

  const leave = () => {
    settled.current = true;
    dropPhotos(unsaved());
    onDone();
  };

  return (
    <form
      className={cn(page, pageWithSide)}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Crumbs title={`Đang sửa: ${doc.name}`}>
        <Button
          type="button"
          variant="outline"
          className="h-10 bg-card"
          onClick={() => (dirty ? setLeaving(true) : leave())}
        >
          Huỷ
        </Button>
        <Button type="submit" className={cn(goldButton, "h-10")}>
          Lưu tài liệu
        </Button>
      </Crumbs>

      <div className={columns}>
        <div className="flex min-w-0 flex-col gap-3">
          <TextInput
            aria-label="Tên tài liệu"
            placeholder="Tên tài liệu"
            className="h-12 px-4 text-lg font-bold md:text-xl"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <RichEditor
            initial={doc.body}
            label="Nội dung tài liệu"
            onChange={setHtml}
            onImage={(id) => uploads.current.push(id)}
          />
          <p className="text-sm text-muted-foreground">
            Dán được nội dung từ Word hay Google Docs; chữ đậm, tiêu đề, danh sách và bảng được giữ
            lại. Ảnh thì bấm nút Chèn ảnh trên thanh công cụ, dán ảnh chụp màn hình, hoặc kéo thả
            tệp ảnh vào khung soạn.
          </p>
        </div>

        <aside className={side} aria-label="Tuỳ chọn tài liệu">
          <h2 className={sideTitle}>Tuỳ chọn tài liệu</h2>
          {manager ? (
            <AccessPicker
              value={accessOf(form)}
              authorId={doc.authorId}
              onChange={(access) => setForm({ ...form, ...access })}
            />
          ) : (
            <div className="text-sm">
              <p className="mb-1 font-medium">Phân quyền</p>
              <p className="text-muted-foreground">
                {accessSummary(doc, (id) => staffName(staff, id))}. Chỉ người tạo và chủ xưởng đổi
                được quyền hoặc xoá tài liệu.
              </p>
            </div>
          )}
          <Field label="Ghi chú" hint="Hiện dưới tên tài liệu, ví dụ “Áp dụng từ 01/01”.">
            {(id) => (
              <TextInput
                id={id}
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            )}
          </Field>
          <div className="flex flex-col gap-2 border-t pt-3">
            <p className="text-sm text-muted-foreground">Sửa lần cuối {date(doc.date)}</p>
            {manager && (
              <Button
                type="button"
                variant="ghost"
                className="-ml-2.5 h-10 self-start text-destructive"
                onClick={() => setRemoving(true)}
              >
                <Trash2Icon />
                Xoá tài liệu này
              </Button>
            )}
          </div>
        </aside>
      </div>

      <Confirm
        open={leaving}
        onOpenChange={setLeaving}
        title="Bỏ phần vừa sửa?"
        body="Những thay đổi chưa lưu sẽ mất."
        action="Bỏ, không lưu"
        cancel="Sửa tiếp"
        onConfirm={leave}
      />
      <Confirm
        open={removing}
        onOpenChange={setRemoving}
        title="Xoá tài liệu này?"
        body={`“${doc.name}” sẽ bị xoá khỏi CRM, không lấy lại được.`}
        action="Xoá"
        onConfirm={() => {
          const ok = attempt((d) => {
            deleteDoc(d, me, doc.id);
            return true;
          });
          if (!ok) return;
          toast("Đã xoá tài liệu.");
          settled.current = true;
          dropWhenSaved([...new Set([...had.current, ...uploads.current])]);
          onDeleted();
        }}
      />
    </form>
  );
}
