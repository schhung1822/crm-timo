"use client";

import { useState } from "react";
import { CircleCheckIcon, LoaderCircleIcon, PlugZapIcon, TriangleAlertIcon } from "lucide-react";
import { Field, goldButton, Picker, TextInput } from "@/components/app/bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { asJson, call } from "@/lib/api";
import {
  APIFY_PRICE,
  scanSlots,
  settingsProblem,
  type LeadConfig,
  type LeadSettings,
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

function KeyRow({
  label,
  env,
  present,
  what,
  check,
  busy,
  onTest,
}: {
  label: string;
  env: string;
  present: boolean;
  what: string;
  check: Check;
  busy: boolean;
  onTest: () => void;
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

  const sales = (staff ?? []).filter((s) => s.active && s.role === "sales");
  const problem = settingsProblem(form);
  const dirty = JSON.stringify(form) !== JSON.stringify(config.settings);
  const slots = scanSlots(form);
  const activeGroups = config.sources.filter((s) => s.active).length;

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
    }
  }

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
          />
          <KeyRow
            label="AI trên kie.ai"
            env="KIE_API_KEY"
            present={config.keys.kie}
            what="Đọc và phân loại bài viết. Thử kết nối gửi hai bài mẫu, tốn một ít credit."
            check={checks.ai}
            busy={testing === "ai"}
            onTest={() => void test("ai")}
          />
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
