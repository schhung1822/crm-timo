"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import { CameraIcon, ImagePlusIcon, ImageUpIcon, XIcon } from "lucide-react";
import { Empty, goldButton, Picker, Swatch } from "@/components/app/bits";
import { Chip } from "@/components/app/panel";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CLOSENESS,
  correctLight,
  paperProblem,
  sampleColor,
  similarColors,
  type ColorMatch,
} from "@/lib/color-match";
import { withColorCode } from "@/lib/fabrics";
import { num } from "@/lib/format";
import { pictureCanvas } from "@/lib/photos";
import { useData } from "@/lib/store";
import { toast } from "@/lib/toast";

/** Vị trí chạm, tính theo phần của bề ngang và bề cao ảnh (0 đến 1). */
type Point = { x: number; y: number };
type Spot = "fabric" | "paper";

/** Bán kính vùng lấy màu so với cạnh ngắn của ảnh. */
const RADIUS = 0.025;
/** Số dòng kết quả hiện mỗi lần. */
const STEP = 8;

const clamp = (v: number) => Math.min(1, Math.max(0, v));

function readSpot(picture: HTMLCanvasElement, at: Point) {
  const r = Math.max(4, Math.round(Math.min(picture.width, picture.height) * RADIUS));
  const left = (v: number, size: number) => Math.max(0, Math.min(size - 1, Math.round(v * size) - r));
  const [x, y] = [left(at.x, picture.width), left(at.y, picture.height)];
  const w = Math.min(2 * r, picture.width - x);
  const h = Math.min(2 * r, picture.height - y);
  const ctx = picture.getContext("2d", { willReadFrequently: true })!;
  return sampleColor(ctx.getImageData(x, y, w, h).data);
}

/**
 * Hộp Tìm màu bằng ảnh: chụp hoặc chọn một ảnh vải, chạm vào chỗ cần tìm, xem các mã vải có màu giống nhất. Ảnh chỉ
 * nằm trong trình duyệt. Đóng hộp rồi mở lại thì ảnh và chỗ chạm vẫn còn, tới khi rời trang hoặc đổi ảnh.
 */
export function ColorFinder({
  open,
  onClose,
  onFabric,
}: {
  open: boolean;
  onClose: () => void;
  /** Bấm một kết quả: mở mã vải đó */
  onFabric: (productId: number) => void;
}) {
  const data = useData();
  const [picture, setPicture] = useState<HTMLCanvasElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [fabric, setFabric] = useState<Point>({ x: 0.5, y: 0.5 });
  const [paper, setPaper] = useState<Point | null>(null);
  /** Lần chạm kế tiếp là vào vải hay vào giấy trắng */
  const [spot, setSpot] = useState<Spot>("fabric");
  const [productId, setProductId] = useState(0);
  const [inStock, setInStock] = useState(false);
  const [limit, setLimit] = useState(STEP);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  const load = async (file: File) => {
    setBusy(true);
    try {
      setPicture(await pictureCanvas(file, 1200));
      setFabric({ x: 0.5, y: 0.5 });
      setPaper(null);
      setSpot("fabric");
      setLimit(STEP);
    } catch {
      toast(`Không đọc được ảnh “${file.name}”. Hãy thử ảnh JPG hoặc PNG.`, "error");
    } finally {
      setBusy(false);
    }
  };

  const raw = useMemo(() => picture && readSpot(picture, fabric), [picture, fabric]);
  const white = useMemo(() => picture && paper && readSpot(picture, paper).hex, [picture, paper]);
  const hex = raw && (white ? correctLight(raw.hex, white) : raw.hex);
  const picked = data.products.some((p) => p.id === productId) ? productId : 0;
  const found = useMemo(
    () => (hex ? similarColors(data, hex, { productId: picked, inStock }) : []),
    [data, hex, picked, inStock],
  );

  const touch = (at: Point) => {
    if (!picture) return;
    const p = { x: clamp(at.x), y: clamp(at.y) };
    if (spot === "paper") {
      const problem = paperProblem(readSpot(picture, p).hex);
      if (problem) return void toast(`${problem} Hãy chạm vào giữa tờ giấy.`, "error");
      setPaper(p);
      toast("Đã chỉnh ánh sáng theo tờ giấy trắng.");
      // Chọn giấy xong thì lần chạm sau lại là chọn vải.
      setSpot("fabric");
    } else setFabric(p);
    setLimit(STEP);
  };

  const input = (ref: typeof camera, label: string, capture: boolean) => (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      capture={capture ? "environment" : undefined}
      aria-label={label}
      className="hidden"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) void load(file);
      }}
    />
  );

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={picture ? "sm:max-w-5xl" : "sm:max-w-lg"}>
        <DialogHeader>
          <DialogTitle>Tìm màu bằng ảnh</DialogTitle>
          <DialogDescription>
            {picture
              ? spot === "paper"
                ? "Chạm vào giữa tờ giấy trắng trong ảnh để chỉnh lại ánh sáng."
                : "Chạm vào chỗ vải cần tìm trên ảnh. Kết quả là gợi ý, hãy so lại với thẻ màu thật trước khi chốt."
              : "Chụp hoặc chọn ảnh vải, hệ thống tìm các mã vải có màu giống nhất. Nên chụp nơi đủ sáng, đặt một tờ giấy trắng cạnh vải để chỉnh ánh sáng. Ảnh không được lưu lại."}
          </DialogDescription>
        </DialogHeader>
        {input(camera, "Chụp ảnh vải", true)}
        {input(gallery, "Chọn ảnh vải từ máy", false)}

        {!picture || !raw || !hex ? (
          <div className="flex flex-wrap gap-2">
            <Button
              className={cn(goldButton, "h-11 flex-1 md:hidden")}
              disabled={busy}
              onClick={() => camera.current?.click()}
            >
              <CameraIcon />
              Chụp ảnh
            </Button>
            <Button
              variant="outline"
              className="h-11 flex-1"
              disabled={busy}
              onClick={() => gallery.current?.click()}
            >
              <ImagePlusIcon />
              {busy ? "Đang đọc ảnh" : "Chọn ảnh"}
            </Button>
          </div>
        ) : (
          <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div role="group" aria-label="Lần chạm tiếp theo là chọn" className="flex gap-1.5">
                  {(
                    [
                      ["fabric", "Chọn vải"],
                      ["paper", "Chọn giấy trắng"],
                    ] as const
                  ).map(([key, label]) => (
                    <Button
                      key={key}
                      variant={spot === key ? "default" : "outline"}
                      className="h-10"
                      aria-pressed={spot === key}
                      onClick={() => setSpot(key)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
                <Button
                  variant="ghost"
                  className="ml-auto h-10 text-primary"
                  disabled={busy}
                  onClick={() => gallery.current?.click()}
                >
                  <ImageUpIcon />
                  {busy ? "Đang đọc" : "Đổi ảnh"}
                </Button>
              </div>
              <PictureView
                picture={picture}
                fabric={fabric}
                paper={paper}
                spot={spot}
                onTouch={touch}
              />
              <div className="flex items-center gap-3 rounded-lg border p-3">
                <Swatch hex={hex} className="size-12 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    Màu đo được <span className="font-normal text-muted-foreground">{hex}</span>
                  </p>
                  <p className="text-muted-foreground">
                    {white
                      ? "Đã chỉnh ánh sáng theo tờ giấy trắng."
                      : "Chưa chỉnh ánh sáng. Ảnh có giấy trắng thì bấm “Chọn giấy trắng” rồi chạm vào giấy."}
                  </p>
                </div>
                {white && (
                  <Button variant="ghost" className="h-10 shrink-0" onClick={() => setPaper(null)}>
                    <XIcon />
                    Bỏ chỉnh
                  </Button>
                )}
              </div>
              {raw.mixed && (
                <p role="note" className="rounded-lg bg-warning-soft px-3 py-2 text-warning">
                  Chỗ vừa chạm có nhiều màu lẫn nhau. Hãy chạm vào mảng màu đều hơn; vải hoa, vải kẻ thì tìm
                  từng màu một.
                </p>
              )}
            </div>

            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Picker
                  label="Tìm trong mã vải"
                  value={picked}
                  onChange={(id) => {
                    setProductId(id);
                    setLimit(STEP);
                  }}
                  options={[
                    { value: 0, label: "Mọi mã vải" },
                    ...[...data.products]
                      .sort((a, b) => a.code.localeCompare(b.code, "vi", { numeric: true }))
                      .map((p) => ({ value: p.id, label: p.code })),
                  ]}
                  className="w-44"
                />
                <label className="flex min-h-10 cursor-pointer items-center gap-2">
                  <Checkbox
                    checked={inStock}
                    onCheckedChange={(v) => {
                      setInStock(v);
                      setLimit(STEP);
                    }}
                  />
                  Chỉ màu còn hàng
                </label>
              </div>
              {found.length === 0 ? (
                <Empty>
                  {data.products.some((p) => p.colors.length)
                    ? "Không có màu nào đủ giống. Thử chạm chỗ khác, chỉnh theo giấy trắng, hoặc bỏ bớt điều kiện lọc."
                    : "Chưa mã vải nào có bảng màu để so."}
                </Empty>
              ) : (
                <>
                  <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                    {found.slice(0, limit).map((m) => (
                      <li key={`${m.product.id}-${m.color.name}`}>
                        <MatchRow match={m} hex={hex} onOpen={() => onFabric(m.product.id)} />
                      </li>
                    ))}
                  </ul>
                  {found.length > limit && (
                    <Button
                      variant="outline"
                      className="h-10"
                      onClick={() => setLimit((n) => n + STEP)}
                    >
                      Xem thêm {Math.min(STEP, found.length - limit)} màu
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Ảnh kèm hai dấu chỗ đã chạm. Bàn phím: dùng phím mũi tên để dời dấu đang chọn. */
function PictureView({
  picture,
  fabric,
  paper,
  spot,
  onTouch,
}: {
  picture: HTMLCanvasElement;
  fabric: Point;
  paper: Point | null;
  spot: Spot;
  onTouch: (at: Point) => void;
}) {
  const view = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    el.width = picture.width;
    el.height = picture.height;
    el.getContext("2d")!.drawImage(picture, 0, 0);
  }, [picture]);
  const mark = (at: Point, label: string, className: string) => (
    <span
      aria-hidden
      style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
    >
      <span
        className={cn(
          "block size-7 rounded-full border-3 shadow-[0_0_0_1.5px_rgb(0_0_0/0.55),inset_0_0_0_1.5px_rgb(0_0_0/0.55)]",
          className,
        )}
      />
      <span className="absolute top-full left-1/2 mt-1 -translate-x-1/2 rounded bg-black/70 px-1.5 text-xs font-medium whitespace-nowrap text-white">
        {label}
      </span>
    </span>
  );
  return (
    <div className="flex justify-center rounded-lg bg-muted">
      <div
        role="application"
        tabIndex={0}
        aria-label={
          spot === "paper"
            ? "Ảnh vải. Chạm vào tờ giấy trắng"
            : "Ảnh vải. Chạm vào chỗ cần tìm màu, hoặc dùng phím mũi tên để dời dấu"
        }
        className="relative cursor-crosshair overflow-hidden rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          onTouch({ x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height });
        }}
        onKeyDown={(e) => {
          const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
            e.key
          ];
          if (!by || spot === "paper") return;
          e.preventDefault();
          onTouch({ x: fabric.x + by[0] * 0.02, y: fabric.y + by[1] * 0.02 });
        }}
      >
        <canvas ref={view} className="block h-auto max-h-[38dvh] w-auto max-w-full md:max-h-[55dvh]" />
        {paper && mark(paper, "Giấy", "border-sky-300")}
        {mark(fabric, "Vải", "border-white")}
      </div>
    </div>
  );
}

/** Một màu giống: hai ô màu cạnh nhau để so (ảnh bên trái, màu đã lưu bên phải), mã vải và mã màu đứng trước. */
function MatchRow({ match, hex, onOpen }: { match: ColorMatch; hex: string; onOpen: () => void }) {
  const { product: p, color: c, level, rolls, held } = match;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 px-3 py-2.5 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted"
    >
      <span
        aria-hidden
        className="flex shrink-0 overflow-hidden rounded-md ring-1 ring-foreground/20"
      >
        <span className="h-10 w-7" style={{ background: hex }} />
        <span className="h-10 w-7" style={{ background: c.hex }} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium wrap-anywhere">
          <span className="font-semibold text-primary">{p.code}</span>{" "}
          {withColorCode(c.code ?? "", c.name)}
        </span>
        <span className="block text-muted-foreground">
          {[p.fabric, p.price ? `${num(p.price)} đ/${p.per}` : "Chưa có giá"]
            .filter(Boolean)
            .join(", ")}
        </span>
        <span className={cn("block", rolls ? "text-primary" : "text-muted-foreground")}>
          {rolls ? `Kho còn ${rolls} cây${held ? `, ${held} cây đang giữ cho đơn` : ""}` : "Hết hàng"}
        </span>
      </span>
      <Chip
        tone={level === "same" ? "good" : level === "near" ? "info" : "plain"}
        className="shrink-0"
      >
        {CLOSENESS[level]}
      </Chip>
    </button>
  );
}
