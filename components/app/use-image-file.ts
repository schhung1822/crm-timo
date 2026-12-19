"use client";

import { useEffect, useState } from "react";

/**
 * Vẽ sẵn ảnh ngay khi mở popup, để bấm gửi là có tệp liền (trình duyệt chỉ cho chia sẻ
 * trong lúc bấm). `key` đổi thì vẽ lại.
 */
export function useImageFile(name: string, key: string, draw: () => Promise<Blob>) {
  const [made, setMade] = useState<{ key: string; file: File } | null>(null);
  useEffect(() => {
    let gone = false;
    draw().then(
      (blob) => !gone && setMade({ key, file: new File([blob], name, { type: "image/png" }) }),
      () => {},
    );
    return () => {
      gone = true;
    };
    // `draw` là hàm mới mỗi lần dựng; `key` đã đại diện cho nội dung của nó.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, name]);
  return made?.key === key ? made.file : null;
}
