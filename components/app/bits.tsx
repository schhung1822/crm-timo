"use client";

import { createPortal } from "react-dom";
import { useHeaderSlot } from "./header-slot";
import { useId, useState } from "react";
import { cn } from "cn";
import { ChevronLeftIcon, ChevronRightIcon, SearchIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { num } from "@/lib/format";
import type { Level } from "@/lib/queries";

/** Tên trang không hiện ra, chỉ để trình đọc màn hình; nút của trang nằm một hàng riêng. */
export function PageTitle({ title, children }: { title: string; children?: React.ReactNode }) {
  // Trên điện thoại nút của trang nằm ngay trên thanh đầu, khỏi tốn thêm một hàng.
  const header = useHeaderSlot();
  return (
    <>
      <h1 className="sr-only">{title}</h1>
      {children &&
        (header ? (
          createPortal(children, header)
        ) : (
          <div className="mb-5 flex flex-wrap items-center justify-end gap-3">{children}</div>
        ))}
    </>
  );
}

/** Nhãn + ô nhập. `children` nhận id để gắn đúng nhãn dù trang cũ vẫn còn trong DOM. */
export function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  className?: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function TextInput({ className, ...props }: React.ComponentProps<typeof Input>) {
  return <Input autoComplete="off" className={cn("h-10 bg-card", className)} {...props} />;
}

export function MoneyInput({
  value,
  onChange,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <TextInput
      inputMode="numeric"
      placeholder="0"
      value={value ? num(value) : ""}
      onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "").slice(0, 12)))}
      {...props}
      className={cn("text-right", props.className)}
    />
  );
}

export function SearchInput({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      <SearchIcon className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
      <TextInput
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="pl-9"
      />
    </div>
  );
}

export function Picker<T extends string | number>({
  id,
  label,
  value,
  options,
  placeholder,
  onChange,
  className,
  disabled,
}: {
  id?: string;
  label?: string;
  value: T | null;
  /** `dot`: lớp màu nền của chấm tròn đứng trước nhãn (vd. màu trạng thái đơn) */
  options: { value: T; label: string; dot?: string }[];
  placeholder?: string;
  onChange: (value: T) => void;
  className?: string;
  disabled?: boolean;
}) {
  const dot = options.find((o) => o.value === value)?.dot;
  return (
    <Select
      items={options}
      value={value}
      disabled={disabled}
      onValueChange={(v) => v !== null && onChange(v as T)}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        className={cn("w-full bg-card data-[size=default]:h-10", className)}
      >
        {dot ? (
          <span className="flex min-w-0 items-center gap-2">
            <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", dot)} />
            <span className="truncate">
              <SelectValue placeholder={placeholder} />
            </span>
          </span>
        ) : (
          <SelectValue placeholder={placeholder} />
        )}
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start" className="p-1">
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="min-h-9">
            {o.dot && <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", o.dot)} />}
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function Swatch({ hex, className }: { hex: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-4 shrink-0 rounded-sm ring-1 ring-foreground/20 ring-inset",
        className,
      )}
      style={{ background: hex }}
    />
  );
}

const LEVELS: Record<Level, { label: string; className: string }> = {
  ok: { label: "Còn hàng", className: "bg-secondary text-secondary-foreground" },
  low: { label: "Sắp hết", className: "bg-warning-soft text-warning" },
  out: { label: "Hết hàng", className: "bg-destructive/10 text-destructive" },
};

export const LevelBadge = ({ level }: { level: Level }) => (
  <Badge className={LEVELS[level].className}>{LEVELS[level].label}</Badge>
);

/** Nút chính của mỗi trang, dùng màu vàng để nổi trên nền chàm và trắng. */
export const goldButton = "bg-gold font-semibold text-navy hover:bg-gold/85";

/** Dải số liệu tổng ở đầu trang hoặc đầu hồ sơ. */
export function Figures({
  items,
  className,
}: {
  items: { label: string; value: string; note?: string }[];
  className?: string;
}) {
  return (
    <dl
      className={cn(
        "grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-4",
        className,
      )}
    >
      {items.map((i) => (
        <div key={i.label} className="flex min-w-0 flex-col bg-card px-4 py-2 sm:py-3">
          <dt className="text-sm text-muted-foreground">{i.label}</dt>
          <dd className="text-lg font-semibold text-primary">{i.value}</dd>
          {i.note && <dd className="text-sm text-muted-foreground">{i.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

export function Pager({
  page,
  pages,
  children,
  onChange,
}: {
  page: number;
  pages: number;
  children: React.ReactNode;
  onChange: (page: number) => void;
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="text-muted-foreground">{children}</p>
      {pages > 1 && (
        <nav aria-label="Phân trang" className="flex items-center gap-2">
          <Button
            variant="outline"
            className="h-10"
            disabled={page === 1}
            onClick={() => onChange(page - 1)}
          >
            <ChevronLeftIcon />
            Trước
          </Button>
          <span className="px-1">
            {page}/{pages}
          </span>
          <Button
            variant="outline"
            className="h-10"
            disabled={page === pages}
            onClick={() => onChange(page + 1)}
          >
            Sau
            <ChevronRightIcon />
          </Button>
        </nav>
      )}
    </div>
  );
}

/** Giữ giá trị cuối cùng để popup còn nội dung trong lúc trượt đi. Giá trị phải giữ nguyên tham chiếu. */
export function useLast<T>(value: T | null | undefined) {
  const [last, setLast] = useState(value);
  if (value != null && value !== last) setLast(value);
  return value ?? last;
}

/** Popup chi tiết: phần đầu đứng yên, nội dung dài thì cuộn bên trong. */
export function DetailDialog({
  open,
  onClose,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className={className}
        bodyClassName="flex flex-col gap-0 overflow-hidden p-0 max-md:pt-0"
      >
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

export function Confirm({
  open,
  onOpenChange,
  title,
  body,
  action,
  cancel = "Giữ lại",
  variant = "destructive",
  onConfirm,
  children,
  disabled,
  busy,
  keepOpen,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: string;
  action: string;
  cancel?: string;
  variant?: "default" | "destructive";
  onConfirm: () => void;
  /** Phần nhập thêm đi kèm câu hỏi */
  children?: React.ReactNode;
  /** Chưa đủ điều kiện để đồng ý */
  disabled?: boolean;
  /** Đang lưu: khoá cả hai nút */
  busy?: boolean;
  /** Không tự đóng khi đồng ý; nơi gọi đóng sau khi lưu xong */
  keepOpen?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        {children}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" size="lg" />} disabled={busy}>
            {cancel}
          </DialogClose>
          <Button
            variant={variant}
            size="lg"
            disabled={disabled || busy}
            onClick={() => {
              if (!keepOpen) onOpenChange(false);
              onConfirm();
            }}
          >
            {busy ? "Đang lưu…" : action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
