"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "cn";
import { DownloadIcon, PencilIcon, PrinterIcon, Trash2Icon } from "lucide-react";
import { Confirm, Empty, Field, goldButton, TextInput } from "@/components/app/bits";
import { BrandIcon } from "@/components/app/brand-icon";
import {
  htmlPage,
  isEmptyHtml,
  RichEditor,
  RichText,
  sanitizeHtml,
} from "@/components/app/rich-text";
import { Button } from "@/components/ui/button";
import { canRead, deleteDoc, readers, updateTextDoc } from "@/lib/docs";
import { date } from "@/lib/format";
import { downloadFile, shareFile, ZALO } from "@/lib/share";
import { attempt, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Doc } from "@/lib/types";
import { Crumbs } from "../crumbs";
import { AccessPicker } from "../dialogs";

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

/** Trang của một tài liệu soạn trên web: ai được chia sẻ thì đọc, chủ xưởng sửa ngay tại đây. */
export function TextDocView() {
  const data = useData();
  const { id } = useParams<{ id: string }>();
  const doc = data.docs.find(
    (d) => d.id === Number(id) && d.kind === "text" && canRead(d, data.role),
  );
  if (!doc)
    return (
      <div className={page}>
        <Crumbs title="Không tìm thấy" />
        <Empty>Không có tài liệu này, hoặc tài liệu chưa được chia sẻ cho vai trò của bạn.</Empty>
      </div>
    );
  return <TextDoc key={doc.id} doc={doc} owner={data.role === "owner"} />;
}

/** Tên tệp tải về: bỏ các ký tự hệ điều hành không cho đặt. */
const fileName = (name: string) =>
  `${name.replace(/[\\/:*?"<>|]+/g, "-").trim() || "tai-lieu"}.doc`;

function TextDoc({ doc, owner }: { doc: Doc; owner: boolean }) {
  const router = useRouter();
  // Vừa tạo xong (đường dẫn kết thúc bằng #sua) thì mở thẳng chế độ sửa.
  const [editing, setEditing] = useState(() => owner && location.hash === "#sua");

  const file = () =>
    new File([htmlPage(doc.name, doc.body)], fileName(doc.name), { type: "application/msword" });

  if (editing)
    return (
      <Editor
        doc={doc}
        onDone={() => {
          history.replaceState(null, "", location.pathname);
          setEditing(false);
        }}
        onDeleted={() => router.replace("/tai-lieu")}
      />
    );

  const empty = isEmptyHtml(doc.body);
  return (
    // Chủ xưởng có cột thông tin bên phải, cùng chỗ với cột tuỳ chọn lúc sửa, nên bấm "Sửa" nội
    // dung không nhảy chỗ. Người đọc khác chỉ có tài liệu nằm giữa trang.
    <div className={cn(page, owner && pageWithSide)}>
      <Crumbs title={doc.name}>
        <Button
          variant="ghost"
          className="h-10"
          disabled={empty}
          onClick={() => downloadFile(file(), fileName(doc.name))}
        >
          <DownloadIcon />
          <span className="max-sm:sr-only">Tải về</span>
        </Button>
        <Button
          variant="outline"
          className="h-10 bg-card"
          disabled={empty}
          onClick={() => window.print()}
        >
          <PrinterIcon />
          <span className="max-sm:sr-only">In</span>
        </Button>
        <Button
          variant="outline"
          className="h-10 bg-card"
          disabled={empty}
          onClick={() => void shareFile(file(), ZALO)}
        >
          <BrandIcon app={ZALO} className="size-5 rounded-md" />
          <span className="max-sm:sr-only">Gửi Zalo</span>
        </Button>
        {owner && (
          <Button className={cn(goldButton, "h-10")} onClick={() => setEditing(true)}>
            <PencilIcon />
            Sửa
          </Button>
        )}
      </Crumbs>

      <div className={cn(owner && columns)}>
        <article className="min-w-0 rounded-xl border bg-card px-5 py-6 md:px-10 md:py-9">
          <h1 className="text-2xl leading-tight font-bold">{doc.name}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Sửa lần cuối {date(doc.date)}</p>
          {doc.note && <p className="mt-1 text-sm text-muted-foreground">{doc.note}</p>}
          <hr className="my-5" />
          {empty ? (
            <p className="text-muted-foreground">
              Tài liệu chưa có nội dung.{owner && " Bấm “Sửa” để bắt đầu soạn."}
            </p>
          ) : (
            <RichText html={doc.body} />
          )}
        </article>

        {owner && (
          <aside className={side} aria-label="Thông tin tài liệu">
            <h2 className={sideTitle}>Thông tin tài liệu</h2>
            <dl className="flex flex-col gap-3 text-sm">
              <div>
                <dt className="text-muted-foreground">Quyền xem</dt>
                <dd className="font-medium">{readers(doc)}</dd>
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
              Bấm “Sửa” để đổi tên, nội dung, ghi chú hoặc quyền xem.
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
  onDone,
  onDeleted,
}: {
  doc: Doc;
  onDone: () => void;
  onDeleted: () => void;
}) {
  const [form, setForm] = useState({
    name: doc.name,
    note: doc.note,
    shared: doc.shared,
    roles: doc.roles,
  });
  /** HTML thô của khung soạn; null khi chưa gõ gì. */
  const [html, setHtml] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const dirty =
    html !== null ||
    form.name !== doc.name ||
    form.note !== doc.note ||
    form.shared !== doc.shared ||
    form.roles.join() !== doc.roles.join();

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
    const ok = attempt((d) => {
      updateTextDoc(d, doc.id, { ...form, body: html === null ? doc.body : sanitizeHtml(html) });
      return true;
    });
    if (!ok) return;
    toast("Đã lưu tài liệu.");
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
          onClick={() => (dirty ? setLeaving(true) : onDone())}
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
          <RichEditor initial={doc.body} label="Nội dung tài liệu" onChange={setHtml} />
          <p className="text-sm text-muted-foreground">
            Dán được nội dung từ Word hay Google Docs; chữ đậm, tiêu đề, danh sách và bảng được giữ
            lại.
          </p>
        </div>

        <aside className={side} aria-label="Tuỳ chọn tài liệu">
          <h2 className={sideTitle}>Tuỳ chọn tài liệu</h2>
          <AccessPicker value={form} onChange={(access) => setForm({ ...form, ...access })} />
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
            <Button
              type="button"
              variant="ghost"
              className="-ml-2.5 h-10 self-start text-destructive"
              onClick={() => setRemoving(true)}
            >
              <Trash2Icon />
              Xoá tài liệu này
            </Button>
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
        onConfirm={onDone}
      />
      <Confirm
        open={removing}
        onOpenChange={setRemoving}
        title="Xoá tài liệu này?"
        body={`“${doc.name}” sẽ bị xoá khỏi CRM, không lấy lại được.`}
        action="Xoá"
        onConfirm={() => {
          const ok = attempt((d) => {
            deleteDoc(d, doc.id);
            return true;
          });
          if (!ok) return;
          toast("Đã xoá tài liệu.");
          onDeleted();
        }}
      />
    </form>
  );
}
