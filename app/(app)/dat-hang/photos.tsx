"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { CameraIcon, ImageOffIcon, ImagePlusIcon, XIcon } from "lucide-react";
import { DetailDialog, useLast } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { photoUrl, preparePhoto, type Picture } from "@/lib/photos";
import { toast } from "@/lib/toast";

export function Photo({
  id,
  size = "thumb",
  alt,
  className,
}: {
  id: string;
  size?: keyof Picture;
  alt: string;
  className?: string;
}) {
  const [found, setFound] = useState<{ id: string; url: string | null } | null>(null);
  useEffect(() => {
    let live = true;
    photoUrl(id, size)
      .catch(() => null)
      .then((url) => live && setFound({ id, url }));
    return () => {
      live = false;
    };
  }, [id, size]);
  const url = found?.id === id ? found.url : undefined;
  const missing = () => setFound({ id, url: null });

  if (url === null)
    return (
      <span
        className={cn(
          "flex items-center justify-center gap-2 bg-muted p-4 text-sm text-muted-foreground",
          className,
        )}
      >
        <ImageOffIcon className="size-4 shrink-0" />
        Không tìm thấy ảnh
      </span>
    );
  if (!url) return <span className={cn("block bg-muted", className)} />;
  // Ảnh do máy chủ trả về từ cơ sở dữ liệu, next/image không tối ưu được.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} draggable={false} onError={missing} className={cn("block", className)} />;
}

/** Xem ảnh lớn; bấm vào ảnh để phóng to đọc chữ. */
export function PhotoViewer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const shown = useLast(id);
  return (
    <DetailDialog open={id !== null} onClose={onClose} className="sm:max-w-6xl">
      <DialogHeader className="border-b p-4 pr-12 max-md:pt-2">
        <DialogTitle>Ảnh phiếu</DialogTitle>
      </DialogHeader>
      {shown && <Zoomable key={shown} id={shown} />}
    </DetailDialog>
  );
}

function Zoomable({ id }: { id: string }) {
  const [zoom, setZoom] = useState(false);
  return (
    <div className="min-h-0 overflow-auto overscroll-contain">
      <button
        type="button"
        onClick={() => setZoom(!zoom)}
        aria-label={zoom ? "Thu nhỏ ảnh" : "Phóng to ảnh"}
        className={cn(
          "block outline-none",
          zoom ? "w-[220%] cursor-zoom-out" : "w-full cursor-zoom-in",
        )}
      >
        <Photo
          id={id}
          size="full"
          alt="Ảnh phiếu đặt hàng"
          className={cn("w-full", !zoom && "max-h-[calc(100dvh-8rem)] object-contain")}
        />
      </button>
    </div>
  );
}

/** Ảnh trong form: `id` là ảnh đã lưu, `picture` là ảnh mới chọn và chưa lưu. */
export type DraftPhoto = { key: string; id?: string; picture?: Picture; url?: string };

let draftKey = 0;

export function PhotoPicker({
  photos,
  onAdd,
  onRemove,
}: {
  photos: DraftPhoto[];
  onAdd: (photos: DraftPhoto[]) => void;
  onRemove: (key: string) => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  const add = async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length) {
      if (files.length) toast("Tệp vừa chọn không phải ảnh.", "error");
      return;
    }
    setBusy(true);
    const done: DraftPhoto[] = [];
    for (const f of images)
      try {
        const picture = await preparePhoto(f);
        done.push({ key: `moi-${++draftKey}`, picture, url: URL.createObjectURL(picture.full) });
      } catch {
        toast("Không đọc được ảnh này. Hãy thử ảnh JPG hoặc PNG.", "error");
      }
    setBusy(false);
    onAdd(done);
  };

  // Dán ảnh chụp màn hình từ Zalo bằng Ctrl+V.
  const latest = useRef(add);
  useEffect(() => {
    latest.current = add;
  });
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (!files.length) return;
      e.preventDefault();
      void latest.current(files);
    };
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  }, []);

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
        void add(files);
      }}
    />
  );

  return (
    <div
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void add([...e.dataTransfer.files]);
      }}
      className="flex flex-col gap-3"
    >
      {photos.map((p) => (
        <div key={p.key} className="relative overflow-hidden rounded-xl border bg-muted">
          {p.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={p.url}
              alt="Ảnh phiếu vừa chọn"
              className="max-h-[60dvh] w-full object-contain"
            />
          ) : (
            <Photo
              id={p.id!}
              size="full"
              alt="Ảnh phiếu"
              className="max-h-[60dvh] w-full object-contain"
            />
          )}
          <Button
            type="button"
            variant="secondary"
            size="icon-lg"
            aria-label="Bỏ ảnh này"
            className="absolute top-2 right-2 shadow-sm"
            onClick={() => onRemove(p.key)}
          >
            <XIcon />
          </Button>
        </div>
      ))}
      <div
        className={cn(
          "flex flex-col items-center gap-3 rounded-xl border border-dashed border-input p-4 text-center",
          photos.length === 0 && "py-8 md:py-16",
          over && "border-primary bg-secondary",
        )}
      >
        {photos.length === 0 && (
          <div>
            <p className="font-medium">Ảnh phiếu đặt hàng</p>
            <p className="hidden text-muted-foreground md:block">
              Kéo ảnh vào đây, hoặc dán bằng Ctrl+V
            </p>
          </div>
        )}
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            type="button"
            className="h-10 md:hidden"
            disabled={busy}
            onClick={() => camera.current?.click()}
          >
            <CameraIcon />
            {photos.length ? "Chụp thêm" : "Chụp phiếu"}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-10"
            disabled={busy}
            onClick={() => gallery.current?.click()}
          >
            <ImagePlusIcon />
            {busy ? "Đang xử lý ảnh" : "Chọn ảnh có sẵn"}
          </Button>
        </div>
      </div>
      {input(camera, "Chụp ảnh phiếu", true)}
      {input(gallery, "Chọn ảnh phiếu", false)}
    </div>
  );
}
