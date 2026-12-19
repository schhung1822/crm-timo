"use client";

import { useLayoutEffect, useState } from "react";
import { cn } from "cn";
import { FileIcon, FileTextIcon, ImageIcon, Share2Icon, UploadIcon } from "lucide-react";
import { Empty, goldButton, PageTitle, Picker, SearchInput, useLast } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { canRead, fileSize, GRANTABLE, ROLE_LABEL, ROLES } from "@/lib/docs";
import { date, matches } from "@/lib/format";
import { mutate, useData } from "@/lib/store";
import type { Doc } from "@/lib/types";
import { DocDialog, UploadDialog } from "./dialogs";

const iconOf = (type: string) =>
  type.startsWith("image/") ? ImageIcon : type.startsWith("text/") ? FileTextIcon : FileIcon;

const readers = (doc: Doc) =>
  doc.shared
    ? "Tài liệu chung"
    : doc.roles.length === 0
      ? "Chỉ chủ xưởng"
      : GRANTABLE.filter((r) => doc.roles.includes(r))
        .map((r) => ROLE_LABEL[r])
        .join(", ");

export function DocsView() {
  const data = useData();
  const [query, setQuery] = useState("");
  const [uploading, setUploading] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  // Next giữ lại trang cũ khi chuyển trang, nên tự đóng popup lúc rời đi.
  useLayoutEffect(
    () => () => {
      setUploading(false);
      setOpenId(null);
    },
    [],
  );

  const { role } = data;
  const owner = role === "owner";
  const allowed = data.docs.filter((d) => canRead(d, role)).reverse();
  const shown = allowed.filter((d) => matches(query, d.name, d.fileName, d.note));
  const open = allowed.find((d) => d.id === openId) ?? null;
  const last = useLast(open);

  return (
    <>
      <PageTitle title="Tài liệu" />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Vai trò</span>
        <Picker
          label="Vai trò đang xem"
          value={role}
          onChange={(next) => {
            setOpenId(null);
            mutate((d) => {
              d.role = next;
            });
          }}
          options={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
          className="w-36"
        />
        {owner && (
          <Button className={cn(goldButton, "ml-auto h-10")} onClick={() => setUploading(true)}>
            <UploadIcon />
            Tải lên
          </Button>
        )}
      </div>
      <SearchInput
        label="Tìm tài liệu"
        value={query}
        onChange={setQuery}
        className="mb-3 sm:max-w-sm"
      />

      {shown.length === 0 ? (
        <Empty>
          {allowed.length
            ? "Không có tài liệu nào khớp."
            : owner
              ? "Chưa có tài liệu. Bấm “Tải lên” để thêm."
              : `Chưa có tài liệu nào cho vai trò ${ROLE_LABEL[role]}.`}
        </Empty>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
          {shown.map((doc) => {
            const Icon = iconOf(doc.type);
            return (
              <li key={doc.id} className="flex items-center gap-1 pr-2">
                <button
                  type="button"
                  onClick={() => setOpenId(doc.id)}
                  className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-3.5 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
                    <Icon className="size-4.5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{doc.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {fileSize(doc.size)}, {date(doc.date)}
                      {owner && `. ${readers(doc)}`}
                    </span>
                  </span>
                </button>
                <Button
                  variant="ghost"
                  size="icon-lg"
                  aria-label={`Chia sẻ ${doc.name}`}
                  onClick={() => setOpenId(doc.id)}
                >
                  <Share2Icon />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <UploadDialog open={uploading} onClose={() => setUploading(false)} />
      <DocDialog doc={last ?? null} open={!!open} owner={owner} onClose={() => setOpenId(null)} />
    </>
  );
}
