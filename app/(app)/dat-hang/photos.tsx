"use client";

import { useEffect, useState } from "react";
import { cn } from "cn";
import { ImageOffIcon } from "lucide-react";
import { photoUrl, type Picture } from "@/lib/photos";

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
