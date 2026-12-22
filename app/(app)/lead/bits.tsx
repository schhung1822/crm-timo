"use client";

import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { LEAD_STATUS_LABEL, type LeadRun, type LeadStatus } from "@/lib/leads";
import { toast } from "@/lib/toast";

const VN_OFFSET_MS = 7 * 3600 * 1000;
const two = (n: number) => String(n).padStart(2, "0");

/** Giờ Việt Nam: "11:02" nếu là hôm nay, ngày khác thì "11:02 22/12". */
export function clock(iso: string, now: number) {
  const t = new Date(new Date(iso).getTime() + VN_OFFSET_MS);
  const today = new Date(now + VN_OFFSET_MS);
  const time = `${t.getUTCHours()}:${two(t.getUTCMinutes())}`;
  const sameDay =
    t.getUTCFullYear() === today.getUTCFullYear() &&
    t.getUTCMonth() === today.getUTCMonth() &&
    t.getUTCDate() === today.getUTCDate();
  return sameDay ? time : `${time} ${two(t.getUTCDate())}/${two(t.getUTCMonth() + 1)}`;
}

/** "5 phút trước", "3 giờ trước"; quá một tháng thì ghi ngày giờ. */
export function ago(iso: string | null, now: number) {
  if (!iso) return "";
  const mins = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return "vừa xong";
  if (mins < 60) return `${mins} phút trước`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days} ngày trước` : clock(iso, now);
}

export async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast("Không sao chép tự động được. Hãy bôi đen và chép tay.", "error");
  }
}

const STATUS_CLASS: Record<LeadStatus, string> = {
  new: "bg-warning-soft text-warning",
  contacted: "bg-secondary text-secondary-foreground",
  won: "bg-primary text-primary-foreground",
  lost: "bg-muted text-muted-foreground",
};

export const StatusBadge = ({ status }: { status: LeadStatus }) => (
  <Badge className={STATUS_CLASS[status]}>{LEAD_STATUS_LABEL[status]}</Badge>
);

/** Kiểu nút cho thẻ <a> (gọi điện, mở bài viết). */
export const linkButton = (className?: string) =>
  cn(buttonVariants({ variant: "outline" }), "h-9 bg-card", className);

/** Một câu tóm tắt kết quả của lượt quét. */
export function runSummary(run: LeadRun) {
  if (!run.finishedAt) return "đang chạy";
  return `${run.groups} nhóm, ${run.scanned} bài, ${run.fresh} bài chưa đọc, ${run.kept} lead mới`;
}

export const textarea =
  "w-full rounded-lg border border-input bg-card px-2.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm";
