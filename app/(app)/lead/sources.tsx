"use client";

import { useLayoutEffect, useState } from "react";
import { ExternalLinkIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Confirm, Empty, Field, goldButton, TextInput, useLast } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { asJson, call } from "@/lib/api";
import { parseGroupUrl, safeFacebookUrl, type LeadSource } from "@/lib/leads";
import { messageOf } from "@/lib/session";
import { toast } from "@/lib/toast";
import { clock } from "./bits";

function lastScan(s: LeadSource, now: number) {
  if (!s.lastScannedAt && s.lastFound === null) return "Chưa quét lần nào.";
  const when = s.lastScannedAt ? `Quét lần cuối ${clock(s.lastScannedAt, now)}` : "Lượt gần nhất";
  return `${when}: ${s.lastFound ?? 0} bài, ${s.lastKept ?? 0} lead.`;
}

/** Tab Hội nhóm: danh sách link nhóm Facebook được quét. Chỉ chủ xưởng thấy. */
export function Sources({
  sources,
  onChange,
}: {
  sources: LeadSource[];
  onChange: (sources: LeadSource[]) => void;
}) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [removeId, setRemoveId] = useState<number | null>(null);
  const [now] = useState(() => Date.now());
  useLayoutEffect(() => () => setRemoveId(null), []);
  const removing = useLast(sources.find((s) => s.id === removeId) ?? null);
  const parsed = url.trim() ? parseGroupUrl(url) : null;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!parsed) {
      toast("Link chưa đúng. Hãy dán link dạng https://www.facebook.com/groups/ten-nhom.", "error");
      return;
    }
    setBusy(true);
    try {
      const res = await call("/api/leads/sources", { method: "POST", ...asJson({ url, name }) });
      const { source } = (await res.json()) as { source: LeadSource };
      onChange([...sources, source]);
      setUrl("");
      setName("");
      toast("Đã thêm hội nhóm. Lượt quét tới sẽ lấy bài của nhóm này.");
    } catch (err) {
      toast(messageOf(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(s: LeadSource, active: boolean) {
    // Đổi ngay trên màn hình, lỗi thì trả lại.
    onChange(sources.map((x) => (x.id === s.id ? { ...x, active } : x)));
    try {
      await call(`/api/leads/sources/${s.id}`, { method: "PATCH", ...asJson({ active }) });
    } catch (err) {
      onChange(sources);
      toast(messageOf(err), "error");
    }
  }

  async function remove(id: number) {
    try {
      await call(`/api/leads/sources/${id}`, { method: "DELETE" });
      onChange(sources.filter((x) => x.id !== id));
      toast("Đã bỏ theo dõi hội nhóm.");
    } catch (err) {
      toast(messageOf(err), "error");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={add}
        className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_auto] sm:items-end"
      >
        <Field label="Link hội nhóm Facebook">
          {(id) => (
            <TextInput
              id={id}
              type="url"
              inputMode="url"
              placeholder="https://www.facebook.com/groups/..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={busy}
            />
          )}
        </Field>
        <Field label="Tên gợi nhớ (không bắt buộc)">
          {(id) => (
            <TextInput
              id={id}
              placeholder="Ví dụ: Hội vải sỉ Ninh Hiệp"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={busy}
            />
          )}
        </Field>
        <Button type="submit" className={`${goldButton} h-10`} disabled={busy || !url.trim()}>
          <PlusIcon />
          Thêm hội nhóm
        </Button>
        <p className="text-sm text-muted-foreground sm:col-span-3">
          Chỉ quét được hội nhóm công khai. Nhóm kín phải đăng nhập mới xem được bài nên công cụ quét
          không đọc được.
        </p>
      </form>

      {sources.length === 0 ? (
        <Empty>Chưa theo dõi hội nhóm nào. Dán link hội nhóm vào ô phía trên để bắt đầu.</Empty>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
          {sources.map((s) => {
            const link = safeFacebookUrl(s.url);
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="truncate font-medium">{s.name || s.url.split("/groups/")[1]}</p>
                  {link && (
                    <a
                      href={link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex max-w-full items-center gap-1 text-muted-foreground underline-offset-2 hover:underline"
                    >
                      <span className="truncate">{s.url.replace("https://www.", "")}</span>
                      <ExternalLinkIcon className="size-3.5 shrink-0" />
                    </a>
                  )}
                  <p className="text-muted-foreground">{lastScan(s, now)}</p>
                  {s.lastError && <p className="text-destructive">{s.lastError}</p>}
                </div>
                <label className="flex items-center gap-2 select-none">
                  <Checkbox checked={s.active} onCheckedChange={(on) => void toggle(s, on)} />
                  Đang quét
                </label>
                <Button
                  variant="outline"
                  size="icon-lg"
                  aria-label={`Bỏ theo dõi ${s.name || s.url}`}
                  onClick={() => setRemoveId(s.id)}
                >
                  <Trash2Icon />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <Confirm
        open={removeId !== null}
        onOpenChange={(next) => !next && setRemoveId(null)}
        title="Bỏ theo dõi hội nhóm này?"
        body={`"${removing?.name || removing?.url || ""}" sẽ không được quét nữa. Lead đã lấy từ nhóm này vẫn được giữ.`}
        action="Bỏ theo dõi"
        onConfirm={() => removeId !== null && void remove(removeId)}
      />
    </div>
  );
}
