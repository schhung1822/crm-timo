"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "cn";
import {
  CopyIcon,
  ExternalLinkIcon,
  HandIcon,
  LoaderCircleIcon,
  MessageCircleIcon,
  PhoneIcon,
  RadarIcon,
  ShuffleIcon,
  Trash2Icon,
} from "lucide-react";
import { useCanEdit } from "@/components/app/access";
import {
  Confirm,
  Empty,
  Field,
  goldButton,
  Pager,
  Picker,
  SearchInput,
  useLast,
} from "@/components/app/bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, asJson, call } from "@/lib/api";
import {
  LEAD_STATUSES,
  LEAD_STATUS_LABEL,
  phoneLabel,
  safeFacebookUrl,
  type Lead,
  type LeadPage,
  type LeadStatus,
  type ScanState,
} from "@/lib/leads";
import { messageOf } from "@/lib/session";
import { staffName, staffOptions, useStaff } from "@/lib/staff";
import { useSessionUser } from "@/lib/store";
import { toast } from "@/lib/toast";
import { ago, clock, copyText, linkButton, runSummary, StatusBadge, textarea } from "./bits";

type StatusFilter = LeadStatus | "all";

const STATUS_OPTIONS = LEAD_STATUSES.map((s) => ({ value: s, label: LEAD_STATUS_LABEL[s] }));

/** Một trang lead theo bộ lọc. Tự hỏi lại mỗi phút, và mỗi 5 giây trong lúc máy chủ đang quét. */
function useLeadPage(query: string) {
  const [data, setData] = useState<LeadPage | null>(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    call(`/api/leads?${query}`)
      .then((res) => res.json() as Promise<LeadPage>)
      .then((body) => {
        if (!alive) return;
        setData(body);
        setNow(Date.now());
        setError("");
      })
      .catch((e: unknown) => alive && setError(messageOf(e, "Không tải được danh sách lead.")));
    return () => {
      alive = false;
    };
  }, [query, tick]);

  const running = data?.scan.running ?? false;
  useEffect(() => {
    const timer = setInterval(
      () => {
        if (!document.hidden) setTick((n) => n + 1);
      },
      running ? 5000 : 60_000,
    );
    return () => clearInterval(timer);
  }, [running]);

  return { data, error, now, reload: () => setTick((n) => n + 1) };
}

function ScanBar({
  scan,
  now,
  owner,
  unassigned,
  starting,
  sharing,
  onScan,
  onShare,
}: {
  scan: ScanState;
  now: number;
  owner: boolean;
  unassigned: number;
  starting: boolean;
  sharing: boolean;
  onScan: () => void;
  onShare: () => void;
}) {
  const last = scan.lastRun;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-card px-4 py-3 text-sm">
      <p className="min-w-0 flex-1 basis-64 text-muted-foreground" role="status">
        {scan.running ? (
          <span className="flex items-center gap-2 font-medium text-foreground">
            <LoaderCircleIcon className="size-4 shrink-0 animate-spin" />
            Đang quét các hội nhóm, thường mất vài phút.
          </span>
        ) : (
          <>
            {last?.finishedAt
              ? `Quét lần cuối ${clock(last.finishedAt, now)}: ${runSummary(last)}. `
              : "Chưa quét lần nào. "}
            {owner && last?.finishedAt && last.error && (
              <span className="text-destructive">{last.error} </span>
            )}
            {scan.nextAt
              ? `Lần tới ${clock(scan.nextAt, now)}.`
              : owner
                ? "Chưa bật quét tự động."
                : ""}
          </>
        )}
      </p>
      {owner && (
        <div className="flex flex-wrap gap-2">
          {unassigned > 0 && (
            <Button variant="outline" className="h-10 bg-card" disabled={sharing} onClick={onShare}>
              <ShuffleIcon />
              Chia đều {unassigned} lead chưa giao
            </Button>
          )}
          <Button
            className={cn(goldButton, "h-10")}
            disabled={scan.running || starting}
            onClick={onScan}
          >
            <RadarIcon />
            Quét ngay
          </Button>
        </div>
      )}
    </div>
  );
}

function LeadCard({
  lead,
  now,
  holder,
  canAct,
  busy,
  onOpen,
  onPatch,
}: {
  lead: Lead;
  now: number;
  /** Tên người phụ trách; null nếu người xem chỉ thấy lead của mình */
  holder: string;
  canAct: boolean;
  busy: boolean;
  onOpen: () => void;
  onPatch: (body: Record<string, unknown>, done: string) => void;
}) {
  const post = safeFacebookUrl(lead.postUrl);
  return (
    <li className="flex flex-col gap-2.5 rounded-xl border bg-card p-3.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <StatusBadge status={lead.status} />
        {lead.groupName && <span className="max-w-full truncate">{lead.groupName}</span>}
        <span>{ago(lead.postedAt ?? lead.createdAt, now)}</span>
        <Badge variant="outline" className="ml-auto">
          {holder}
        </Badge>
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {lead.summary && <span className="block font-semibold">{lead.summary}</span>}
        <span className="mt-0.5 line-clamp-3 block text-sm whitespace-pre-line text-muted-foreground">
          {lead.content}
        </span>
        {lead.note && (
          <span className="mt-1.5 block truncate text-sm">
            <span className="font-medium">Ghi chú:</span> {lead.note}
          </span>
        )}
      </button>
      <div className="mt-auto flex flex-wrap items-center gap-2">
        {lead.phones.map((p) => (
          <a key={p} href={`tel:${p}`} className={linkButton()}>
            <PhoneIcon />
            {phoneLabel(p)}
          </a>
        ))}
        {post && (
          <a href={post} target="_blank" rel="noopener noreferrer" className={linkButton()}>
            <ExternalLinkIcon />
            Mở bài viết
          </a>
        )}
        {canAct && (
          <span className="ml-auto flex flex-wrap gap-2">
            {lead.staffId === null && (
              <Button
                className="h-9"
                disabled={busy}
                onClick={() => onPatch({ claim: true }, "Đã nhận lead về bạn.")}
              >
                <HandIcon />
                Nhận lead
              </Button>
            )}
            {lead.status === "new" && lead.staffId !== null && (
              <Button
                variant="outline"
                className="h-9 bg-card"
                disabled={busy}
                onClick={() => onPatch({ status: "contacted" }, "Đã ghi là đã liên hệ.")}
              >
                Đã liên hệ
              </Button>
            )}
          </span>
        )}
      </div>
    </li>
  );
}

function LeadBody({
  lead,
  now,
  scope,
  meId,
  owner,
  canEdit,
  onClose,
  onChanged,
}: {
  lead: Lead;
  now: number;
  scope: LeadPage["scope"];
  meId: number | null;
  owner: boolean;
  canEdit: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const staff = useStaff();
  const [status, setStatus] = useState(lead.status);
  const [staffId, setStaffId] = useState(lead.staffId ?? 0);
  const [note, setNote] = useState(lead.note);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const post = safeFacebookUrl(lead.postUrl);
  const author = safeFacebookUrl(lead.authorUrl);
  const mine = lead.staffId !== null && lead.staffId === meId;
  // Nhân viên Bán hàng chỉ sửa lead của mình hoặc lead chưa ai nhận (sửa là nhận luôn).
  const editable = canEdit && (scope === "all" || mine || lead.staffId === null);
  const dirty = status !== lead.status || note.trim() !== lead.note || staffId !== (lead.staffId ?? 0);

  async function send(method: "PATCH" | "DELETE", body: Record<string, unknown> | null, done: string) {
    if (busy) return;
    setBusy(true);
    try {
      await call(`/api/leads/${lead.id}`, { method, ...(body ? asJson(body) : {}) });
      toast(done);
      onChanged();
      onClose();
    } catch (e) {
      toast(messageOf(e), "error");
      // Lead đã bị người khác nhận hoặc đã xoá: tải lại để danh sách đúng với máy chủ.
      if (e instanceof ApiError && (e.status === 403 || e.status === 404)) onChanged();
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    send(
      "PATCH",
      {
        ...(status !== lead.status ? { status } : {}),
        ...(note.trim() !== lead.note ? { note } : {}),
        ...(scope === "all" && staffId !== (lead.staffId ?? 0) ? { staffId: staffId || null } : {}),
      },
      "Đã lưu lead.",
    );

  return (
    <>
      <DialogHeader>
        <DialogTitle>{lead.summary || "Bài viết cần mua hàng"}</DialogTitle>
        <DialogDescription>
          {[lead.groupName, ago(lead.postedAt ?? lead.createdAt, now)].filter(Boolean).join(", ")}
          {lead.author && (
            <>
              . Người đăng:{" "}
              {author ? (
                <a
                  href={author}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary underline-offset-2 hover:underline"
                >
                  {lead.author}
                </a>
              ) : (
                lead.author
              )}
            </>
          )}
        </DialogDescription>
      </DialogHeader>

      <p className="max-h-56 overflow-y-auto rounded-lg bg-muted/60 p-3 text-sm whitespace-pre-line">
        {lead.content}
      </p>

      <div className="flex flex-col gap-2">
        {lead.phones.map((p) => (
          <div key={p} className="flex flex-wrap items-center gap-2">
            <span className="mr-auto text-base font-semibold">{phoneLabel(p)}</span>
            <a href={`tel:${p}`} className={linkButton()}>
              <PhoneIcon />
              Gọi
            </a>
            <a
              href={`https://zalo.me/${p}`}
              target="_blank"
              rel="noopener noreferrer"
              className={linkButton()}
            >
              <MessageCircleIcon />
              Zalo
            </a>
            <Button
              variant="outline"
              className="h-9 bg-card"
              onClick={() => void copyText(p, "Đã sao chép số điện thoại.")}
            >
              <CopyIcon />
              Chép
            </Button>
          </div>
        ))}
        {!lead.phones.length && (
          <p className="text-sm text-muted-foreground">
            Bài không ghi số điện thoại. Hãy mở bài viết để nhắn tin hoặc bình luận.
          </p>
        )}
        {post && (
          <a href={post} target="_blank" rel="noopener noreferrer" className={linkButton("self-start")}>
            <ExternalLinkIcon />
            Mở bài viết trên Facebook
          </a>
        )}
      </div>

      {editable ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Trạng thái">
            {(id) => (
              <Picker id={id} value={status} options={STATUS_OPTIONS} onChange={setStatus} disabled={busy} />
            )}
          </Field>
          {scope === "all" ? (
            <Field label="Người phụ trách">
              {(id) => (
                <Picker
                  id={id}
                  value={staffId}
                  options={staffOptions(staff, lead.staffId)}
                  onChange={setStaffId}
                  disabled={busy}
                />
              )}
            </Field>
          ) : (
            <div className="flex flex-col justify-end gap-1.5 text-sm">
              {mine ? (
                <Button
                  variant="outline"
                  className="h-10 bg-card"
                  disabled={busy}
                  onClick={() => void send("PATCH", { staffId: null }, "Đã trả lại lead.")}
                >
                  Trả lại lead này
                </Button>
              ) : (
                <p className="text-muted-foreground">
                  Chưa ai nhận lead này. Lưu thay đổi là bạn nhận lead về mình.
                </p>
              )}
            </div>
          )}
          <Field label="Ghi chú" className="sm:col-span-2">
            {(id) => (
              <textarea
                id={id}
                rows={3}
                maxLength={2000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={busy}
                placeholder="Ví dụ: đã gọi, khách hẹn gửi mẫu thứ Sáu"
                className={textarea}
              />
            )}
          </Field>
        </div>
      ) : (
        lead.note && (
          <p className="text-sm">
            <span className="font-medium">Ghi chú:</span> {lead.note}
          </p>
        )
      )}

      <DialogFooter>
        {owner && (
          <Button
            variant="outline"
            size="lg"
            className="text-destructive sm:mr-auto"
            disabled={busy}
            onClick={() => setAsking(true)}
          >
            <Trash2Icon />
            Xoá lead
          </Button>
        )}
        <Button variant="outline" size="lg" onClick={onClose}>
          Đóng
        </Button>
        {editable && (
          <Button size="lg" className={goldButton} disabled={busy || !dirty} onClick={() => void save()}>
            Lưu
          </Button>
        )}
      </DialogFooter>

      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title="Xoá lead này?"
        body="Lead sẽ mất khỏi danh sách của mọi người. Bài viết này sẽ không được quét lại."
        action="Xoá lead"
        onConfirm={() => void send("DELETE", null, "Đã xoá lead.")}
      />
    </>
  );
}

export function LeadList({ owner, onGoTo }: { owner: boolean; onGoTo?: (tab: string) => void }) {
  const me = useSessionUser();
  const staff = useStaff();
  const canEdit = useCanEdit()("leads");
  const [status, setStatus] = useState<StatusFilter>("new");
  const [holder, setHolder] = useState("all");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const [sharing, setSharing] = useState(false);
  // Next giữ lại trang cũ khi chuyển trang, nên tự đóng popup lúc rời đi.
  useLayoutEffect(() => () => setOpenId(null), []);

  // Gõ xong một nhịp mới tìm, để không hỏi máy chủ theo từng phím.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(text.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [text]);

  const query = new URLSearchParams({
    status: status === "all" ? "" : status,
    staff: holder === "all" ? "" : holder,
    q,
    page: String(page),
  }).toString();
  const { data, error, now, reload } = useLeadPage(query);

  // Lượt quét vừa xong thì báo kết quả.
  const wasRunning = useRef(false);
  const scan = data?.scan;
  useEffect(() => {
    if (!scan) return;
    if (wasRunning.current && !scan.running && scan.lastRun?.finishedAt)
      toast(
        scan.lastRun.error
          ? `Quét xong nhưng có lỗi: ${scan.lastRun.error}`
          : `Quét xong: ${scan.lastRun.kept} lead mới.`,
        scan.lastRun.error ? "error" : "ok",
      );
    wasRunning.current = scan.running;
  }, [scan]);

  const open = data?.leads.find((l) => l.id === openId) ?? null;
  const last = useLast(open);
  const scope = data?.scope ?? "own";
  const meId = me?.id ?? null;

  async function patch(lead: Lead, body: Record<string, unknown>, done: string) {
    if (busyId !== null) return;
    setBusyId(lead.id);
    try {
      // "Nhận lead": với Bán hàng, máy chủ tự gán khi sửa lead chưa giao; vai trò khác thì gán thẳng cho mình.
      const payload = body.claim ? { staffId: meId } : body;
      await call(`/api/leads/${lead.id}`, { method: "PATCH", ...asJson(payload) });
      toast(done);
    } catch (e) {
      toast(messageOf(e), "error");
    } finally {
      setBusyId(null);
      reload();
    }
  }

  async function scanNow() {
    setStarting(true);
    try {
      await call("/api/leads/scan", { method: "POST" });
      toast("Đã bắt đầu quét. Lead mới sẽ hiện ở đây khi quét xong.");
    } catch (e) {
      toast(messageOf(e), "error");
    } finally {
      setStarting(false);
      reload();
    }
  }

  async function shareOut() {
    setSharing(true);
    try {
      const res = await call("/api/leads/assign", { method: "POST" });
      const body = (await res.json()) as {
        assigned: number;
        staff: number;
        zaloError?: string | null;
      };
      if (!body.staff) toast("Chưa có tài khoản Bán hàng nào đang hoạt động để chia lead.", "error");
      else if (body.zaloError)
        toast(`Đã chia ${body.assigned} lead cho ${body.staff} nhân viên Bán hàng. ${body.zaloError}`, "error");
      else toast(`Đã chia ${body.assigned} lead cho ${body.staff} nhân viên Bán hàng.`);
    } catch (e) {
      toast(messageOf(e), "error");
    } finally {
      setSharing(false);
      reload();
    }
  }

  const holderOptions =
    scope === "all"
      ? [
          { value: "all", label: "Mọi người phụ trách" },
          { value: "none", label: "Chưa giao cho ai" },
          ...(staff ?? [])
            .filter((s) => s.active && (s.role === "sales" || s.role === "owner"))
            .map((s) => ({ value: String(s.id), label: s.displayName })),
        ]
      : [
          { value: "all", label: "Của tôi và chưa ai nhận" },
          { value: "me", label: "Của tôi" },
          { value: "none", label: "Chưa ai nhận" },
        ];

  const counts = data?.counts;
  const everything = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : 0;
  const filters: { value: StatusFilter; label: string; count: number | null }[] = [
    ...LEAD_STATUSES.map((s) => ({
      value: s,
      label: LEAD_STATUS_LABEL[s],
      count: counts ? counts[s] : null,
    })),
    { value: "all", label: "Tất cả", count: counts ? everything : null },
  ];
  const untouched = !q && holder === "all";

  return (
    <>
      {data && (
        <ScanBar
          scan={data.scan}
          now={now}
          owner={owner}
          unassigned={scope === "all" ? data.unassigned : 0}
          starting={starting}
          sharing={sharing}
          onScan={() => void scanNow()}
          onShare={() => void shareOut()}
        />
      )}

      <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-center">
        <div
          role="group"
          aria-label="Lọc theo trạng thái"
          className="-mx-1 flex gap-1.5 overflow-x-auto px-1 py-1 xl:shrink-0"
        >
          {filters.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={status === f.value}
              onClick={() => {
                setStatus(f.value);
                setPage(1);
              }}
              className={cn(
                "flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                status === f.value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card hover:bg-muted",
              )}
            >
              {f.label}
              {f.count !== null && <span className="opacity-70">{f.count}</span>}
            </button>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row xl:justify-end">
          <Picker
            label="Lọc theo người phụ trách"
            value={holder}
            options={holderOptions}
            onChange={(v) => {
              setHolder(v);
              setPage(1);
            }}
            className="sm:w-52"
          />
          <SearchInput
            label="Tìm nội dung, tên, số điện thoại"
            value={text}
            onChange={setText}
            className="sm:flex-1 xl:w-64 xl:flex-none"
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4 text-sm"
        >
          <span className="text-destructive">{error}</span>
          <Button variant="outline" className="h-9" onClick={reload}>
            Thử lại
          </Button>
        </div>
      )}

      {!data && !error && (
        <div role="status" aria-label="Đang tải danh sách lead" className="grid gap-3 xl:grid-cols-2">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
      )}

      {data && data.leads.length === 0 && (
        <Empty>
          {everything === 0 && untouched ? (
            owner ? (
              <span className="flex flex-col items-center gap-3">
                <span>
                  Chưa có lead nào. Hãy thêm link hội nhóm cần theo dõi, rồi bật lịch quét hoặc bấm
                  Quét ngay.
                </span>
                <span className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" className="h-9 bg-card" onClick={() => onGoTo?.("sources")}>
                    Thêm hội nhóm
                  </Button>
                  <Button variant="outline" className="h-9 bg-card" onClick={() => onGoTo?.("settings")}>
                    Cài đặt quét
                  </Button>
                </span>
              </span>
            ) : (
              "Chưa có lead nào. Lead mới sẽ hiện ở đây sau mỗi lượt quét hội nhóm."
            )
          ) : (
            "Không có lead nào khớp bộ lọc đang chọn."
          )}
        </Empty>
      )}

      {data && data.leads.length > 0 && (
        <>
          <ul className="grid gap-3 xl:grid-cols-2">
            {data.leads.map((lead) => (
              <LeadCard
                key={lead.id}
                lead={lead}
                now={now}
                holder={
                  lead.staffId === null
                    ? "Chưa giao"
                    : lead.staffId === meId
                      ? "Của bạn"
                      : staffName(staff, lead.staffId) || "Đã giao"
                }
                canAct={canEdit && (scope === "all" || lead.staffId === null || lead.staffId === meId)}
                busy={busyId === lead.id}
                onOpen={() => setOpenId(lead.id)}
                onPatch={(body, done) => void patch(lead, body, done)}
              />
            ))}
          </ul>
          <Pager page={data.page} pages={data.pages} onChange={setPage}>
            {data.total} lead
          </Pager>
        </>
      )}

      <Dialog open={!!open} onOpenChange={(next) => !next && setOpenId(null)}>
        <DialogContent className="sm:max-w-xl">
          {last && (
            <LeadBody
              key={`${last.id}:${last.status}:${last.staffId}:${last.note}`}
              lead={last}
              now={now}
              scope={scope}
              meId={meId}
              owner={owner}
              canEdit={canEdit}
              onClose={() => setOpenId(null)}
              onChanged={reload}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
