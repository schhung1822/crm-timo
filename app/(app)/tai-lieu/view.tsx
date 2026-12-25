"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useState } from "react";
import { cn } from "cn";
import {
  ChevronRightIcon,
  FileIcon,
  FilePenLineIcon,
  FileTextIcon,
  ImageIcon,
  PenLineIcon,
  Share2Icon,
  SwatchBookIcon,
  UploadIcon,
} from "lucide-react";
import { useCanSee } from "@/components/app/access";
import { Empty, goldButton, PageTitle, SearchInput, useLast } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { DOC_TEMPLATES } from "@/lib/doc-templates";
import {
  accessSummary,
  canEdit,
  canManage,
  canRead,
  fileSize,
  grantedPeople,
  ROLE_LABEL,
} from "@/lib/docs";
import { date, fold, matches, num } from "@/lib/format";
import { staffName, useStaff } from "@/lib/staff";
import { useData } from "@/lib/store";
import type { Doc } from "@/lib/types";
import {
  ComposeDialog,
  DocDialog,
  freshDoc,
  UploadDialog,
  useAuthorName,
  useReader,
} from "./dialogs";

const iconOf = (doc: Doc) =>
  doc.kind === "text"
    ? FilePenLineIcon
    : doc.type.startsWith("image/")
      ? ImageIcon
      : doc.type.startsWith("text/")
        ? FileTextIcon
        : FileIcon;

const row =
  "flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-3.5 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted";
const tile =
  "flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground";

export function DocsView() {
  const data = useData();
  const router = useRouter();
  const canSeeFabrics = useCanSee()("colors");
  const [query, setQuery] = useState("");
  const [uploading, setUploading] = useState(false);
  /** Mẫu đang chọn để soạn tài liệu mới; null là hộp đang đóng */
  const [composing, setComposing] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  // Next giữ lại trang cũ khi chuyển trang, nên tự đóng popup lúc rời đi.
  useLayoutEffect(
    () => () => {
      setUploading(false);
      setComposing(null);
      setOpenId(null);
    },
    [],
  );

  const me = useReader();
  const authorName = useAuthorName();
  const staff = useStaff();
  const { role } = data;
  const owner = role === "owner";
  const allowed = me ? data.docs.filter((d) => canRead(d, me)).reverse() : [];
  /** Dòng nhỏ dưới tên: ai tạo (nếu không phải mình), và mình có quyền gì với tài liệu đó. */
  const standing = (doc: Doc) => {
    if (!me) return "";
    const mine = doc.authorId === me.id || (doc.authorId === null && owner);
    const parts = mine ? [] : [`Người tạo: ${authorName(doc)}`];
    // Dòng này ngắn: cấp riêng cho tới hai người thì ghi tên, nhiều hơn thì ghi số người.
    if (canManage(doc, me))
      parts.push(
        accessSummary(
          doc,
          grantedPeople(doc).length <= 2 ? (id) => staffName(staff, id) : undefined,
        ),
      );
    else if (canEdit(doc, me)) parts.push("Bạn được sửa");
    return parts.join(". ");
  };
  const shown = allowed.filter((d) => matches(query, d.name, d.fileName, d.note));
  const open = allowed.find((d) => d.id === openId && d.kind === "file") ?? null;
  const last = useLast(open);
  const lastTemplate = useLast(composing);
  // Mẫu có sẵn mà xưởng chưa soạn: gợi ý cho chủ xưởng ngay dưới danh sách.
  const suggested = owner
    ? DOC_TEMPLATES.filter(
        (t) =>
          t.key !== "blank" &&
          !data.docs.some((d) => fold(d.name) === fold(t.name)) &&
          matches(query, t.name),
      )
    : [];
  const fabricMatches = matches(query, "Bảng thông tin vải", "bảng màu", "màu sắc");

  return (
    <>
      <PageTitle title="Tài liệu" />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">
          {owner
            ? "Bạn là chủ xưởng nên thấy và sửa được mọi tài liệu."
            : `Bạn thấy tài liệu mình tạo và tài liệu được chia sẻ cho bạn hoặc cho nhóm ${ROLE_LABEL[role]}.`}
        </p>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" className="h-10 bg-card" onClick={() => setUploading(true)}>
            <UploadIcon />
            Tải tệp lên
          </Button>
          <Button className={cn(goldButton, "h-10")} onClick={() => setComposing("blank")}>
            <PenLineIcon />
            Soạn tài liệu
          </Button>
        </div>
      </div>
      <SearchInput
        label="Tìm tài liệu"
        value={query}
        onChange={setQuery}
        className="mb-3 sm:max-w-sm"
      />

      {canSeeFabrics && fabricMatches && (
        <Link
          href="/tai-lieu/bang-vai"
          className="mb-3 flex items-center gap-3 rounded-xl border border-gold/60 bg-card py-3 pr-3 pl-3.5 text-sm outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gold text-navy">
            <SwatchBookIcon className="size-4.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Bảng thông tin vải</span>
            <span className="block text-xs text-muted-foreground">
              {num(data.products.length)} mã vải, {num(data.palette.length)} màu. Lên đơn chọn vải
              và màu từ bảng này.
            </span>
          </span>
          <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        </Link>
      )}

      {shown.length === 0 && suggested.length > 0 && !allowed.length ? null : shown.length === 0 ? (
        <Empty>
          {allowed.length
            ? "Không có tài liệu nào khớp."
            : owner
              ? "Chưa có tài liệu. Bấm “Soạn tài liệu” để viết ngay trên web, hoặc “Tải tệp lên”."
              : "Chưa có tài liệu nào của bạn hay được chia sẻ cho bạn. Bấm “Soạn tài liệu” để viết ngay trên web, hoặc “Tải tệp lên”."}
        </Empty>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
          {shown.map((doc) => {
            const Icon = iconOf(doc);
            const text = doc.kind === "text";
            const who = standing(doc);
            const body = (
              <>
                <span className={tile}>
                  <Icon className="size-4.5" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium">{doc.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {text
                      ? `Soạn trên web, sửa lần cuối ${date(doc.date)}`
                      : `${fileSize(doc.size)}, ${date(doc.date)}`}
                    {who && `. ${who}`}
                  </span>
                </span>
              </>
            );
            return (
              <li key={doc.id} className="flex items-center gap-1 pr-2">
                {text ? (
                  <Link href={`/tai-lieu/${doc.id}`} className={row}>
                    {body}
                  </Link>
                ) : (
                  <button type="button" onClick={() => setOpenId(doc.id)} className={row}>
                    {body}
                  </button>
                )}
                {text ? (
                  <ChevronRightIcon
                    aria-hidden
                    className="mx-2.5 size-5 shrink-0 text-muted-foreground"
                  />
                ) : (
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    aria-label={`Chia sẻ ${doc.name}`}
                    onClick={() => setOpenId(doc.id)}
                  >
                    <Share2Icon />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {suggested.length > 0 && (
        <section className="mt-5">
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Mẫu có sẵn, chưa soạn</h2>
          <ul className="divide-y overflow-hidden rounded-xl border border-dashed bg-card text-sm">
            {suggested.map((t) => (
              <li key={t.key}>
                <button
                  type="button"
                  onClick={() => setComposing(t.key)}
                  className={cn(row, "w-full pr-3")}
                >
                  <span className={tile}>
                    <FilePenLineIcon className="size-4.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{t.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{t.hint}</span>
                  </span>
                  <span className="shrink-0 font-medium text-primary">Soạn từ mẫu</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <UploadDialog open={uploading} onClose={() => setUploading(false)} />
      <ComposeDialog
        open={composing !== null}
        template={lastTemplate ?? undefined}
        onClose={() => setComposing(null)}
        // Tạo xong thì mở ngay tài liệu ở chế độ sửa.
        onCreated={(id) => {
          freshDoc.mark(id);
          router.push(`/tai-lieu/${id}#sua`);
        }}
      />
      <DocDialog doc={last ?? null} open={!!open} onClose={() => setOpenId(null)} />
    </>
  );
}
