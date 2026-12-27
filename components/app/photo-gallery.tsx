"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import {
  CameraIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  ImagePlusIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { Photo } from "@/app/(app)/dat-hang/photos";
import { Confirm, DetailDialog, useLast } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { deletePhotos, photoAsJpeg, preparePhoto, savePhotos, type Picture } from "@/lib/photos";
import { downloadFile } from "@/lib/share";
import { attempt } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Data } from "@/lib/types";

/** Thu nhỏ rồi cất vào kho ảnh, trả về mã ảnh; null nếu không lưu được tấm nào (đã báo lỗi). */
export async function uploadPhotos(files: File[]) {
  const pictures: Picture[] = [];
  for (const f of files)
    try {
      pictures.push(await preparePhoto(f));
    } catch {
      toast(`Không đọc được ảnh “${f.name}”. Hãy thử ảnh JPG hoặc PNG.`, "error");
    }
  if (!pictures.length) return null;
  try {
    return await savePhotos(pictures);
  } catch {
    toast("Không lưu được ảnh. Kiểm tra dung lượng còn trống của máy.", "error");
    return null;
  }
}

/** Thu nhỏ, cất vào kho ảnh rồi gắn mã ảnh vào sổ. */
export async function addPhotos(files: File[], attach: (d: Data, ids: string[]) => void) {
  const ids = await uploadPhotos(files);
  if (!ids) return;
  const ok = attempt((d) => {
    attach(d, ids);
    return true;
  });
  if (!ok) return void deletePhotos(ids).catch(() => {});
  toast(`Đã thêm ${ids.length} ảnh.`);
}

const tile =
  "flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-input text-xs text-muted-foreground outline-none hover:border-ring hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60";

const grid = "grid grid-cols-4 gap-2";

/** Ô chụp ảnh (chỉ trên điện thoại) và ô chọn ảnh có sẵn. */
function AddTiles({ busy, onFiles }: { busy?: boolean; onFiles: (files: File[]) => void }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const input = (ref: typeof camera, label: string, capture: boolean) => (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      capture={capture ? "environment" : undefined}
      multiple={!capture}
      aria-label={label}
      className="hidden"
      onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = "";
        if (files.length) onFiles(files);
      }}
    />
  );
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => camera.current?.click()}
        className={cn(tile, "md:hidden")}
      >
        <CameraIcon className="size-5" />
        Chụp ảnh
      </button>
      <button type="button" disabled={busy} onClick={() => gallery.current?.click()} className={tile}>
        <ImagePlusIcon className="size-5" />
        {busy ? "Đang lưu" : "Chọn ảnh"}
      </button>
      {input(camera, "Chụp ảnh", true)}
      {input(gallery, "Chọn ảnh từ máy", false)}
    </>
  );
}

/** Ảnh mới chọn, chưa lưu: dùng trong hộp xác nhận, bấm lưu mới ghi. */
export function PhotoDrafts({
  files,
  onChange,
  className,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  className?: string;
}) {
  return (
    <div className={cn(grid, className)}>
      {files.map((f, i) => (
        <div key={`${f.name}-${i}`} className="relative aspect-square">
          <Draft file={f} />
          <Button
            type="button"
            variant="secondary"
            size="icon-sm"
            aria-label="Bỏ ảnh này"
            className="absolute top-1 right-1 shadow-sm"
            onClick={() => onChange(files.filter((x) => x !== f))}
          >
            <XIcon />
          </Button>
        </div>
      ))}
      <AddTiles onFiles={(added) => onChange([...files, ...added])} />
    </div>
  );
}

function Draft({ file }: { file: File }) {
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (img.current) img.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // Ảnh nằm trong máy (blob:), bộ tối ưu ảnh của Next không đọc được.
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={img} alt="Ảnh vừa chọn" className="size-full rounded-lg border object-cover" />;
}

/**
 * Ảnh đã lưu, bấm để xem lớn. Có `onAdd` thì thêm được ảnh, có `onRemove` thì xoá được. `onPicked` nhận các
 * tệp người dùng vừa chọn, ngay lúc bắt đầu lưu (ví dụ để AI đọc ảnh song song với việc lưu).
 */
export function PhotoGallery({
  title,
  photos,
  onAdd,
  onRemove,
  onPicked,
  className,
}: {
  title: string;
  photos: string[];
  onAdd?: (d: Data, ids: string[]) => void;
  onRemove?: (d: Data, id: string) => void;
  onPicked?: (files: File[]) => void;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const shown = useLast(open);

  const remove = (id: string, at: number) => {
    const ok = attempt((d) => {
      onRemove?.(d, id);
      return true;
    });
    if (!ok) return;
    // Còn ảnh thì ở lại xem tấm kế bên, hết thì đóng.
    setOpen(photos.length > 1 ? Math.min(at, photos.length - 2) : null);
    void deletePhotos([id]).catch(() => {});
    toast("Đã xoá ảnh.");
  };

  return (
    <>
      <div className={cn(grid, className)}>
        {photos.map((id, i) => (
          <button
            key={id}
            type="button"
            onClick={() => setOpen(i)}
            aria-label={`Xem ảnh ${i + 1}`}
            className="aspect-square cursor-zoom-in overflow-hidden rounded-lg border outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Photo id={id} alt={`${title}, ảnh ${i + 1}`} className="size-full object-cover" />
          </button>
        ))}
        {onAdd && (
          <AddTiles
            busy={busy}
            onFiles={async (files) => {
              setBusy(true);
              onPicked?.(files);
              await addPhotos(files, onAdd);
              setBusy(false);
            }}
          />
        )}
      </div>

      <DetailDialog open={open !== null} onClose={() => setOpen(null)} className="sm:max-w-5xl">
        {shown != null && photos[shown] && (
          <Viewer
            title={title}
            photos={photos}
            index={shown}
            onIndex={setOpen}
            onRemove={onRemove && ((id) => remove(id, shown))}
          />
        )}
      </DetailDialog>
    </>
  );
}

function Viewer({
  title,
  photos,
  index,
  onIndex,
  onRemove,
}: {
  title: string;
  photos: string[];
  index: number;
  onIndex: (index: number) => void;
  onRemove?: (id: string) => void;
}) {
  const id = photos[index];
  const many = photos.length > 1;
  // Nhớ tấm đang phóng to theo mã, nên chuyển ảnh là tự về cỡ vừa khung.
  const [zoomed, setZoomed] = useState<string | null>(null);
  const zoom = zoomed === id;
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);

  // Ảnh lưu trên máy chủ ở dạng WebP; tải về thì đổi sang JPG, loại ảnh máy nào cũng mở được.
  const download = async () => {
    setSaving(true);
    try {
      const jpeg = await photoAsJpeg(id);
      if (!jpeg) return toast("Ảnh không còn trên máy chủ.", "error");
      const name = `${title}${many ? ` ${index + 1}` : ""}`.replace(/[\\/:*?"<>|]+/g, "-").trim();
      downloadFile(jpeg, `${name || "anh"}.jpg`);
    } catch {
      toast("Chưa tải được ảnh. Thử lại.", "error");
    } finally {
      setSaving(false);
    }
  };

  const step = (by: number) => onIndex((index + by + photos.length) % photos.length);

  const latest = useRef(step);
  useEffect(() => {
    latest.current = step;
  });
  useEffect(() => {
    if (!many || asking) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") latest.current(-1);
      if (e.key === "ArrowRight") latest.current(1);
    };
    // Popup chặn phím mũi tên lan ra ngoài, nên phải bắt ngay từ lượt đi xuống.
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [many, asking]);

  const arrow = "absolute top-1/2 size-10 -translate-y-1/2 rounded-full shadow-sm";

  return (
    <>
      <DialogHeader className="gap-1 border-b p-4 pr-12 max-md:pt-2">
        <DialogTitle className="leading-snug">{title}</DialogTitle>
        <DialogDescription>
          Ảnh {index + 1}/{photos.length}. Bấm vào ảnh để phóng to hoặc thu nhỏ.
        </DialogDescription>
      </DialogHeader>

      <div className="relative min-h-0">
        <div
          className="h-[60dvh] overflow-auto overscroll-contain bg-muted md:h-[70dvh]"
          // Vuốt ngang để đổi ảnh. Đang phóng to thì vuốt là để kéo ảnh.
          onTouchStart={(e) => {
            const t = e.touches[0];
            touch.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
          }}
          onTouchEnd={(e) => {
            const from = touch.current;
            touch.current = null;
            if (!from || !many || zoom) return;
            const dx = e.changedTouches[0].clientX - from.x;
            const dy = e.changedTouches[0].clientY - from.y;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
          }}
        >
          <button
            type="button"
            onClick={() => setZoomed(zoom ? null : id)}
            aria-label={zoom ? "Thu nhỏ ảnh" : "Phóng to ảnh"}
            className={cn(
              "block outline-none",
              zoom ? "w-[220%] cursor-zoom-out" : "size-full cursor-zoom-in",
            )}
          >
            <Photo
              key={id}
              id={id}
              size="full"
              alt={`${title}, ảnh ${index + 1}`}
              className={zoom ? "w-full" : "size-full object-contain"}
            />
          </button>
        </div>
        {many && (
          <>
            <Button
              variant="secondary"
              size="icon-lg"
              aria-label="Ảnh trước"
              className={cn(arrow, "left-2")}
              onClick={() => step(-1)}
            >
              <ChevronLeftIcon />
            </Button>
            <Button
              variant="secondary"
              size="icon-lg"
              aria-label="Ảnh sau"
              className={cn(arrow, "right-2")}
              onClick={() => step(1)}
            >
              <ChevronRightIcon />
            </Button>
          </>
        )}
      </div>

      <div className="flex justify-end gap-2 border-t p-3">
        <Button variant="outline" size="lg" disabled={saving} onClick={download}>
          <DownloadIcon />
          {saving ? "Đang tải…" : "Tải ảnh (JPG)"}
        </Button>
        {onRemove && (
          <Button variant="destructive" size="lg" onClick={() => setAsking(true)}>
            <Trash2Icon />
            Xoá ảnh
          </Button>
        )}
      </div>
      {onRemove && (
        <>
          <Confirm
            open={asking}
            onOpenChange={setAsking}
            title="Xoá ảnh này?"
            body="Ảnh sẽ bị xoá khỏi CRM, không lấy lại được."
            action="Xoá"
            onConfirm={() => onRemove(id)}
          />
        </>
      )}
    </>
  );
}
