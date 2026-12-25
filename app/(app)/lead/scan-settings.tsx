"use client";

import { useEffect, useState } from "react";
import {
  CircleCheckIcon,
  LoaderCircleIcon,
  PlugZapIcon,
  RefreshCwIcon,
  SearchIcon,
  SendIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { Field, goldButton, Picker, TextInput } from "@/components/app/bits";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { asJson, call } from "@/lib/api";
import {
  APIFY_PRICE,
  KIE_USD_PER_CREDIT,
  leadNotice,
  scanSlots,
  settingsProblem,
  type LeadConfig,
  type LeadQuota,
  type LeadSettings,
  type ZaloChat,
} from "@/lib/leads";
import { messageOf } from "@/lib/session";
import { useStaff } from "@/lib/staff";
import { toast } from "@/lib/toast";
import { clock, runSummary, textarea } from "./bits";

const hours = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ value: from + i, label: `${from + i} giờ` }));
const START_HOURS = hours(0, 23);
const END_HOURS = hours(1, 24);
const INTERVALS = [
  { value: 30, label: "30 phút một lần" },
  { value: 60, label: "1 tiếng một lần" },
  { value: 120, label: "2 tiếng một lần" },
  { value: 180, label: "3 tiếng một lần" },
  { value: 240, label: "4 tiếng một lần" },
  { value: 360, label: "6 tiếng một lần" },
];
const POSTS = [10, 20, 30, 50].map((n) => ({ value: n, label: `${n} bài mới nhất` }));

const hhmm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
const usd = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

type Check = { ok: boolean; detail: string } | null;

/** Dưới ngần này credit kie.ai thì nhắc nạp thêm. */
const LOW_CREDITS = 100;
const DAY_MS = 86_400_000;

const resetDay = (iso: string) =>
  // Mốc kết thúc chu kỳ là cuối ngày theo giờ quốc tế; cộng 1 mili giây ra đúng lúc hạn mức làm mới.
  new Date(Date.parse(iso) + 1).toLocaleDateString("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
  });

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 font-medium text-warning">
      <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
      {children}
    </p>
  );
}

function QuotaError({ error }: { error: string }) {
  return (
    <p className="flex items-start gap-1.5 text-destructive">
      <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
      {error}
    </p>
  );
}

/** Đã dùng bao nhiêu trên trần tháng của Apify, và với lịch quét đang lưu thì còn chạy được bao lâu. */
function ApifyUsage({
  quota,
  dailyUsd,
}: {
  quota: NonNullable<LeadQuota["apify"]>;
  /** Mức tốn nhiều nhất một ngày theo lịch đã lưu; 0 nếu đang tắt hoặc chưa có nhóm */
  dailyUsd: number;
}) {
  const [now] = useState(() => Date.now());
  if (!quota.ok) return <QuotaError error={quota.error} />;
  const { usedUsd, limitUsd, resetAt } = quota;
  const left = Math.max(0, limitUsd - usedUsd);
  const share = limitUsd > 0 ? Math.min(1, usedUsd / limitUsd) : 1;
  const days = dailyUsd > 0 ? Math.floor(left / dailyUsd) : null;
  const untilReset = resetAt ? Math.ceil((Date.parse(resetAt) - now) / DAY_MS) : null;
  const enough = days !== null && untilReset !== null && days >= untilReset;
  const low = left <= limitUsd * 0.2 || (days !== null && !enough && days < 3);
  return (
    <div className="flex flex-col gap-1.5">
      <p>
        Còn <span className="font-semibold">{usd(left)} USD</span>
        <span className="text-muted-foreground">
          {" "}
          (đã dùng {usd(usedUsd)} / {usd(limitUsd)} USD
          {resetAt ? `, làm mới ngày ${resetDay(resetAt)}` : ""})
        </span>
      </p>
      <div
        role="progressbar"
        aria-label="Phần hạn mức Apify đã dùng"
        aria-valuenow={Math.round(share * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn("h-full rounded-full", low ? "bg-warning" : "bg-primary")}
          style={{ width: `${share * 100}%` }}
        />
      </div>
      {left <= 0 ? (
        <Warning>Đã hết hạn mức tháng này, lượt quét sẽ báo lỗi cho tới ngày làm mới.</Warning>
      ) : (
        <>
          {low && <Warning>Sắp hết hạn mức tháng này.</Warning>}
          {days !== null && (
            <p className="text-muted-foreground">
              {enough
                ? "Theo lịch quét đã lưu, phần còn lại đủ dùng đến ngày làm mới."
                : days === 0
                  ? "Theo lịch quét đã lưu, nếu nhóm nào cũng đủ bài mới thì phần còn lại không đủ cho trọn một ngày."
                  : `Theo lịch quét đã lưu, nếu nhóm nào cũng đủ bài mới thì còn chạy được ít nhất khoảng ${days} ngày.`}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function KieBalance({ quota }: { quota: NonNullable<LeadQuota["kie"]> }) {
  if (!quota.ok) return <QuotaError error={quota.error} />;
  const { credits } = quota;
  return (
    <div className="flex flex-col gap-1.5">
      <p>
        Còn <span className="font-semibold">{usd(credits)} credit</span>
        <span className="text-muted-foreground">
          {" "}
          (khoảng {usd(Math.max(0, credits) * KIE_USD_PER_CREDIT)} USD)
        </span>
      </p>
      {credits <= 0 ? (
        <Warning>Đã hết credit, AI sẽ không phân loại được bài. Nạp thêm trên kie.ai.</Warning>
      ) : (
        credits < LOW_CREDITS && <Warning>Sắp hết credit, hãy nạp thêm trên kie.ai.</Warning>
      )}
    </div>
  );
}

function KeyRow({
  label,
  env,
  present,
  what,
  check,
  busy,
  onTest,
  children,
}: {
  label: string;
  env: string;
  present: boolean;
  what: string;
  check: Check;
  busy: boolean;
  onTest: () => void;
  /** Hạn mức còn lại */
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="min-w-0 flex-1 basis-56">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          {label}
          {present ? (
            <Badge variant="secondary">Đã có khoá</Badge>
          ) : (
            <Badge variant="destructive">Thiếu khoá</Badge>
          )}
        </p>
        <p className="text-muted-foreground">
          {present ? what : `Điền ${env} vào tệp .env rồi khởi động lại ứng dụng.`}
        </p>
        {check && (
          <p
            role="status"
            className={`mt-1 flex items-start gap-1.5 ${check.ok ? "text-foreground" : "text-destructive"}`}
          >
            {check.ok ? (
              <CircleCheckIcon className="mt-0.5 size-4 shrink-0" />
            ) : (
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
            )}
            {check.detail}
          </p>
        )}
      </div>
      <Button variant="outline" className="h-9 bg-card" disabled={!present || busy} onClick={onTest}>
        {busy ? <LoaderCircleIcon className="animate-spin" /> : <PlugZapIcon />}
        Thử kết nối
      </Button>
      {present && children && <div className="basis-full">{children}</div>}
    </div>
  );
}

/** Tab Cài đặt quét: khoá API, lịch quét, AI, chia lead và nhật ký. Chỉ chủ xưởng thấy. */
export function ScanSettings({
  config,
  onSaved,
}: {
  config: LeadConfig;
  onSaved: (config: LeadConfig) => void;
}) {
  const staff = useStaff();
  const [form, setForm] = useState<LeadSettings>(config.settings);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState<"apify" | "ai" | null>(null);
  const [now] = useState(() => Date.now());
  const [checks, setChecks] = useState<{ apify: Check; ai: Check }>({ apify: null, ai: null });
  const set = (patch: Partial<LeadSettings>) => setForm((f) => ({ ...f, ...patch }));
  // Thông báo Zalo: việc đang chạy và kết quả của lần bấm gần nhất.
  const [zaloBusy, setZaloBusy] = useState<"test" | "find" | "send" | null>(null);
  const [zaloCheck, setZaloCheck] = useState<Check>(null);
  const [zaloNote, setZaloNote] = useState<(NonNullable<Check> & { warn?: boolean }) | null>(null);

  const sales = (staff ?? []).filter((s) => s.active && s.role === "sales");
  const problem = settingsProblem(form);
  const dirty = JSON.stringify(form) !== JSON.stringify(config.settings);
  const slots = scanSlots(form);
  const activeGroups = config.sources.filter((s) => s.active).length;
  // Hạn mức lấy mỗi lần mở tab, khi bấm Xem lại và sau mỗi lần thử kết nối (thử AI có tốn credit).
  const [quota, setQuota] = useState<LeadQuota | null>(null);
  const [quotaError, setQuotaError] = useState("");
  const [quotaRound, setQuotaRound] = useState(1);
  const [quotaDone, setQuotaDone] = useState(0);
  const loadingQuota = quotaDone !== quotaRound;
  useEffect(() => {
    let alive = true;
    call("/api/leads/quota")
      .then((res) => res.json() as Promise<LeadQuota>)
      .then((body) => {
        if (!alive) return;
        setQuota(body);
        setQuotaError("");
        setQuotaDone(quotaRound);
      })
      .catch((e) => {
        if (!alive) return;
        setQuotaError(messageOf(e));
        setQuotaDone(quotaRound);
      });
    return () => {
      alive = false;
    };
  }, [quotaRound]);
  // Ước tính theo lịch đang lưu chứ không theo ô đang chỉnh dở.
  const saved = config.settings;
  const dailyUsd =
    saved.enabled && activeGroups > 0
      ? scanSlots(saved).length *
        (APIFY_PRICE.run + activeGroups * saved.postsPerGroup * APIFY_PRICE.post)
      : 0;

  async function save() {
    if (busy || problem) return;
    setBusy(true);
    try {
      const res = await call("/api/leads/config", { method: "PUT", ...asJson(form) });
      const next = (await res.json()) as LeadConfig;
      onSaved(next);
      setForm(next.settings);
      toast("Đã lưu cài đặt quét.");
    } catch (e) {
      toast(messageOf(e), "error");
    } finally {
      setBusy(false);
    }
  }

  async function test(target: "apify" | "ai") {
    setTesting(target);
    setChecks((c) => ({ ...c, [target]: null }));
    try {
      const res = await call("/api/leads/test", {
        method: "POST",
        ...asJson({ target, model: form.model, criteria: form.criteria }),
      });
      const body = (await res.json()) as { ok: boolean; detail: string };
      setChecks((c) => ({ ...c, [target]: body }));
    } catch (e) {
      setChecks((c) => ({ ...c, [target]: { ok: false, detail: messageOf(e) } }));
    } finally {
      setTesting(null);
      setQuotaRound((n) => n + 1);
    }
  }

  async function zalo(action: "test" | "find" | "send") {
    setZaloBusy(action);
    const show = action === "test" ? setZaloCheck : setZaloNote;
    show(null);
    try {
      const res = await call("/api/leads/zalo", {
        method: "POST",
        ...asJson({ action, chatId: form.zaloChatId }),
      });
      if (action === "test") show((await res.json()) as { ok: boolean; detail: string });
      else if (action === "send")
        show({ ok: true, detail: "Đã gửi tin thử. Hãy mở Zalo xem tin đã tới đúng nhóm chưa." });
      else {
        const { chat } = (await res.json()) as { chat: ZaloChat | null };
        if (!chat)
          show({
            ok: false,
            detail:
              "Chưa thấy tin nhắn nào gửi tới bot. Hãy nhắc tên bot (@tên bot) trong nhóm một câu bất kỳ rồi bấm Tìm nhóm lại.",
          });
        else {
          set({ zaloChatId: chat.chatId });
          setZaloNote({
            ok: true,
            warn: !chat.group,
            detail: chat.group
              ? `Đã tìm thấy nhóm${chat.from ? ` (tin của ${chat.from})` : ""}. Bấm Gửi thử để kiểm tra, rồi Lưu cài đặt.`
              : `Chỉ thấy trò chuyện riêng${chat.from ? ` với ${chat.from}` : ""}, chưa thấy tin nào từ nhóm. Dùng mã này thì bot nhắn riêng cho người đó; muốn nhắn vào nhóm, hãy nhắc tên bot trong nhóm rồi tìm lại.`,
          });
        }
      }
    } catch (e) {
      show({ ok: false, detail: messageOf(e) });
    } finally {
      setZaloBusy(null);
    }
  }
  // Mẫu thông báo, lấy tên vài nhân viên Bán hàng thật cho dễ hình dung.
  const sample = leadNotice(
    (sales.length ? sales.slice(0, 3).map((s) => s.displayName) : ["Nguyễn Văn A", "Trần Thị B"]).map(
      (name, i) => ({ name, count: (i % 2) + 1 }),
    ),
  );

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Lịch quét</CardTitle>
          <CardDescription>
            Mỗi lượt lấy các bài mới nhất của từng hội nhóm đang bật, AI đọc rồi chỉ giữ bài cần mua
            hàng.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm">
          <label className="flex items-start gap-2.5 select-none">
            <Checkbox
              className="mt-0.5"
              checked={form.enabled}
              onCheckedChange={(on) => set({ enabled: on })}
              disabled={busy}
            />
            <span>
              <span className="block font-medium">Tự động quét theo lịch</span>
              <span className="block text-muted-foreground">
                Tắt thì chỉ quét khi bạn bấm Quét ngay ở tab Lead.
              </span>
            </span>
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Bắt đầu lúc">
              {(id) => (
                <Picker
                  id={id}
                  value={form.startHour}
                  options={START_HOURS}
                  onChange={(v) => set({ startHour: v })}
                  disabled={busy}
                />
              )}
            </Field>
            <Field label="Kết thúc lúc">
              {(id) => (
                <Picker
                  id={id}
                  value={form.endHour}
                  options={END_HOURS}
                  onChange={(v) => set({ endHour: v })}
                  disabled={busy}
                />
              )}
            </Field>
            <Field label="Quét">
              {(id) => (
                <Picker
                  id={id}
                  value={form.intervalMinutes}
                  options={INTERVALS}
                  onChange={(v) => set({ intervalMinutes: v })}
                  disabled={busy}
                />
              )}
            </Field>
          </div>
          <Field
            label="Mỗi nhóm lấy"
            hint="Chỉ lấy bài đăng sau lượt quét trước, nên nhóm ít bài mới sẽ tốn ít hơn con số này."
          >
            {(id) => (
              <Picker
                id={id}
                value={form.postsPerGroup}
                options={POSTS}
                onChange={(v) => set({ postsPerGroup: v })}
                disabled={busy}
                className="sm:w-56"
              />
            )}
          </Field>
          {!problem && (
            <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-muted-foreground">
              Mỗi ngày quét {slots.length} lần, vào lúc {slots.map(hhmm).join(", ")} (giờ Việt Nam).
              Với {activeGroups} hội nhóm đang bật, mỗi ngày lấy nhiều nhất khoảng{" "}
              {slots.length * activeGroups * form.postsPerGroup} bài. Apify và kie.ai tính phí theo
              số bài này; riêng Apify nhiều nhất khoảng{" "}
              {usd(
                slots.length *
                  (APIFY_PRICE.run + activeGroups * form.postsPerGroup * APIFY_PRICE.post),
              )}{" "}
              USD mỗi ngày.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Kết nối</CardTitle>
          <CardDescription>
            Khoá API chỉ nằm trong tệp .env ở máy chủ, không lưu vào cơ sở dữ liệu và không hiện ở
            đây.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm">
          <KeyRow
            label="Apify"
            env="APIFY_TOKEN"
            present={config.keys.apify}
            what="Lấy bài viết mới của hội nhóm."
            check={checks.apify}
            busy={testing === "apify"}
            onTest={() => void test("apify")}
          >
            {quota?.apify && <ApifyUsage quota={quota.apify} dailyUsd={dailyUsd} />}
          </KeyRow>
          <KeyRow
            label="AI trên kie.ai"
            env="KIE_API_KEY"
            present={config.keys.kie}
            what="Đọc và phân loại bài viết. Thử kết nối gửi hai bài mẫu, tốn một ít credit."
            check={checks.ai}
            busy={testing === "ai"}
            onTest={() => void test("ai")}
          >
            {quota?.kie && <KieBalance quota={quota.kie} />}
          </KeyRow>
          {(config.keys.apify || config.keys.kie) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-3">
              <p role="status" className="min-w-0 flex-1 basis-56 text-muted-foreground">
                {loadingQuota
                  ? "Đang xem hạn mức…"
                  : quotaError
                    ? `Chưa xem được hạn mức: ${quotaError}`
                    : quota && `Hạn mức xem lúc ${clock(quota.checkedAt, Date.parse(quota.checkedAt))}.`}
              </p>
              <Button
                variant="outline"
                className="h-9 bg-card"
                disabled={loadingQuota}
                onClick={() => setQuotaRound((n) => n + 1)}
              >
                <RefreshCwIcon className={cn(loadingQuota && "animate-spin")} />
                Xem lại
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>AI lọc bài</CardTitle>
          <CardDescription>
            Bài quảng cáo, chào bán, mời hàng, tuyển dụng bị bỏ qua. Chỉ bài đang cần mua mới thành
            lead.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm">
          <Field
            label="Cơ sở bán gì"
            hint="AI dựa vào mô tả này để biết bài nào là khách cần mua đúng mặt hàng của bạn."
          >
            {(id) => (
              <textarea
                id={id}
                rows={3}
                maxLength={1000}
                value={form.criteria}
                onChange={(e) => set({ criteria: e.target.value })}
                disabled={busy}
                className={textarea}
              />
            )}
          </Field>
          <Field
            label="Model trên kie.ai"
            hint="Tên model đúng như trong đường dẫn API của kie.ai, ví dụ gpt-5-2. Đổi model xong hãy bấm Thử kết nối."
          >
            {(id) => (
              <TextInput
                id={id}
                value={form.model}
                onChange={(e) => set({ model: e.target.value.trim() })}
                maxLength={64}
                spellCheck={false}
                autoCapitalize="none"
                disabled={busy}
                className="sm:w-72"
              />
            )}
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Chia lead</CardTitle>
          <CardDescription>
            Tắt thì lead mới để chung, nhân viên Bán hàng tự bấm Nhận lead hoặc bạn giao tay.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm">
          <label className="flex items-start gap-2.5 select-none">
            <Checkbox
              className="mt-0.5"
              checked={form.autoAssign}
              onCheckedChange={(on) => set({ autoAssign: on })}
              disabled={busy}
            />
            <span>
              <span className="block font-medium">Tự động chia đều lead mới cho nhân viên Bán hàng</span>
              <span className="block text-muted-foreground">
                Mỗi lead vào tay người đang có ít lead nhận trong ngày nhất. Nhân viên chỉ thấy lead
                của mình.
              </span>
            </span>
          </label>
          {form.autoAssign && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 font-medium">Chia cho</legend>
              {sales.length === 0 ? (
                <p className="text-destructive">
                  Chưa có tài khoản vai trò Bán hàng nào đang hoạt động. Hãy tạo ở mục Tài khoản.
                </p>
              ) : (
                <>
                  {sales.map((s) => (
                    <label key={s.id} className="flex items-center gap-2.5 select-none">
                      <Checkbox
                        checked={form.assignTo.length === 0 || form.assignTo.includes(s.id)}
                        onCheckedChange={(on) => {
                          // Chưa chọn ai nghĩa là chia cho tất cả; bỏ tích một người thì chuyển sang danh sách cụ thể.
                          const current = form.assignTo.length ? form.assignTo : sales.map((x) => x.id);
                          const next = on ? [...current, s.id] : current.filter((x) => x !== s.id);
                          const all = sales.every((x) => next.includes(x.id));
                          set({ assignTo: all ? [] : [...new Set(next)] });
                        }}
                        disabled={busy}
                      />
                      {s.displayName}
                    </label>
                  ))}
                  {form.assignTo.length > 0 &&
                    !sales.some((s) => form.assignTo.includes(s.id)) && (
                      <p className="text-destructive">Hãy chọn ít nhất một người để chia lead.</p>
                    )}
                </>
              )}
            </fieldset>
          )}
        </CardContent>
      </Card>

      <Card className="xl:col-span-2">
        <CardHeader>
          <CardTitle>Thông báo Zalo</CardTitle>
          <CardDescription>
            Khi lượt quét có lead mới, hoặc khi bạn bấm Chia đều, bot nhắn vào nhóm Zalo số lead của
            từng người. Tin nhắn không kèm link bài viết hay số điện thoại.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-x-8 gap-y-4 text-sm lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-4">
            <KeyRow
              label="Zalo Bot"
              env="ZALO_BOT_TOKEN"
              present={config.keys.zalo}
              what="Bot đứng tên gửi thông báo. Thử kết nối không tốn tin nhắn."
              check={zaloCheck}
              busy={zaloBusy === "test"}
              onTest={() => void zalo("test")}
            />
            <label className="flex items-start gap-2.5 select-none">
              <Checkbox
                className="mt-0.5"
                checked={form.zaloNotify}
                onCheckedChange={(on) => set({ zaloNotify: on })}
                disabled={busy}
              />
              <span>
                <span className="block font-medium">Báo lead mới vào nhóm Zalo</span>
                <span className="block text-muted-foreground">
                  Mỗi lượt quét có lead mới gửi một tin. Lượt không có lead mới thì không gửi.
                </span>
              </span>
            </label>
            {form.zaloNotify && !config.keys.zalo && (
              <Warning>Chưa có ZALO_BOT_TOKEN nên chưa gửi được thông báo.</Warning>
            )}
            <Field
              label="Mã nhóm nhận thông báo"
              hint="Zalo chỉ cho biết mã nhóm qua tin nhắn bot nhận được: nhắc tên bot (@tên bot) trong nhóm một câu bất kỳ rồi bấm Tìm nhóm."
            >
              {(id) => (
                <div className="flex flex-wrap gap-2">
                  <TextInput
                    id={id}
                    value={form.zaloChatId}
                    onChange={(e) => set({ zaloChatId: e.target.value.trim() })}
                    maxLength={64}
                    spellCheck={false}
                    autoCapitalize="none"
                    autoComplete="off"
                    placeholder="Chưa chọn nhóm"
                    disabled={busy}
                    className="min-w-0 flex-1 basis-48"
                  />
                  <Button
                    variant="outline"
                    className="h-10 bg-card"
                    disabled={!config.keys.zalo || zaloBusy !== null}
                    onClick={() => void zalo("find")}
                  >
                    {zaloBusy === "find" ? <LoaderCircleIcon className="animate-spin" /> : <SearchIcon />}
                    {zaloBusy === "find" ? "Đang chờ tin nhắn…" : "Tìm nhóm"}
                  </Button>
                  <Button
                    variant="outline"
                    className="h-10 bg-card"
                    disabled={!config.keys.zalo || !form.zaloChatId || zaloBusy !== null}
                    onClick={() => void zalo("send")}
                  >
                    {zaloBusy === "send" ? <LoaderCircleIcon className="animate-spin" /> : <SendIcon />}
                    Gửi thử
                  </Button>
                </div>
              )}
            </Field>
            {zaloNote && (
              <p
                role="status"
                className={cn(
                  "flex items-start gap-1.5",
                  !zaloNote.ok ? "text-destructive" : zaloNote.warn && "text-warning",
                )}
              >
                {zaloNote.ok && !zaloNote.warn ? (
                  <CircleCheckIcon className="mt-0.5 size-4 shrink-0" />
                ) : (
                  <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
                )}
                {zaloNote.detail}
              </p>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <div>
              <p className="mb-1.5 font-medium">Mẫu thông báo</p>
              <p className="rounded-lg bg-muted/60 px-3 py-2.5 whitespace-pre-line">{sample}</p>
            </div>
            <div>
              <p className="mb-1.5 font-medium">Cách kết nối</p>
              <ol className="flex list-decimal flex-col gap-1 pl-5 text-muted-foreground">
                <li>
                  Trên Zalo, mở tài khoản Zalo Bot Manager, chọn Tạo bot. Zalo gửi khoá của bot (Bot
                  Token) qua tin nhắn.
                </li>
                <li>Điền khoá vào ZALO_BOT_TOKEN trong tệp .env rồi khởi động lại ứng dụng.</li>
                <li>
                  Trong Zalo Bot Creator, chọn bot, lấy link Mời Bot vào nhóm và gửi vào nhóm. Trưởng
                  nhóm bấm link để thêm bot.
                </li>
                <li>Nhắc tên bot trong nhóm, bấm Tìm nhóm, Gửi thử, rồi bật thông báo và Lưu cài đặt.</li>
              </ol>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-3 xl:col-span-2">
        <Button
          size="lg"
          className={goldButton}
          disabled={busy || !dirty || !!problem}
          onClick={() => void save()}
        >
          {busy && <LoaderCircleIcon className="animate-spin" />}
          Lưu cài đặt
        </Button>
        {problem && <p className="text-sm text-destructive">{problem}</p>}
        {!problem && dirty && <p className="text-sm text-muted-foreground">Có thay đổi chưa lưu.</p>}
      </div>

      <Card className="xl:col-span-2">
        <CardHeader>
          <CardTitle>Nhật ký quét</CardTitle>
          <CardDescription>10 lượt gần nhất.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm">
          {config.runs.length === 0 ? (
            <p className="text-muted-foreground">Chưa có lượt quét nào.</p>
          ) : (
            <ul className="divide-y">
              {config.runs.map((r) => (
                <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
                  <span className="w-28 shrink-0 font-medium">{clock(r.startedAt, now)}</span>
                  <Badge variant="outline">{r.trigger === "manual" ? "Bấm tay" : "Theo lịch"}</Badge>
                  <span className="text-muted-foreground">{runSummary(r)}</span>
                  {r.error && <span className="basis-full text-destructive">{r.error}</span>}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
