"use client";

import { useEffect, useState } from "react";
import { cn } from "cn";
import { LoaderCircleIcon, RotateCcwIcon, ShieldCheckIcon } from "lucide-react";
import { goldButton } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { asJson, call } from "@/lib/api";
import { ROLE_LABEL } from "@/lib/docs";
import {
  DEFAULTS,
  LEVEL_LABEL,
  LEVELS,
  lockedSection,
  MANAGED_ROLES,
  SECTIONS,
  type Level,
  type ManagedRole,
  type Permissions,
} from "@/lib/permissions";
import { messageOf } from "@/lib/session";
import { toast } from "@/lib/toast";

type Matrix = Record<ManagedRole, Permissions>;
const same = (a: Permissions, b: Permissions) => SECTIONS.every((s) => a[s.key] === b[s.key]);

const TONE: Record<Level, string> = {
  none: "has-checked:bg-muted-foreground has-checked:text-white",
  view: "has-checked:bg-secondary has-checked:text-secondary-foreground has-checked:ring-1 has-checked:ring-primary/40",
  edit: "has-checked:bg-primary has-checked:text-primary-foreground",
};

/** Ba nút Không / Xem / Sửa cho một mục; dùng radio thật nên đi được bằng phím mũi tên. */
function LevelPicker({
  name,
  label,
  value,
  editable,
  locked,
  onChange,
}: {
  name: string;
  label: string;
  value: Level;
  editable: boolean;
  /** Vai trò này không bao giờ được vào mục, chỉ chọn được Không */
  locked: boolean;
  onChange: (level: Level) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1 sm:w-60"
    >
      {LEVELS.map((level) => {
        const disabled = (level === "edit" && !editable) || (locked && level !== "none");
        return (
          <label
            key={level}
            title={
              !disabled
                ? undefined
                : locked
                  ? "Chỉ chủ xưởng và kế toán được vào mục này"
                  : "Mục này chỉ để xem"
            }
            className={cn(
              "relative flex h-8 cursor-pointer items-center justify-center rounded-md text-sm font-medium text-muted-foreground transition-colors select-none has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
              !disabled && "not-has-checked:hover:bg-card",
              TONE[level],
              disabled && "cursor-not-allowed opacity-40",
            )}
          >
            <input
              type="radio"
              name={name}
              value={level}
              checked={value === level}
              disabled={disabled}
              onChange={() => onChange(level)}
              className="sr-only"
            />
            {disabled ? "—" : LEVEL_LABEL[level]}
          </label>
        );
      })}
    </div>
  );
}

/** Mục "Phân quyền" trong trang Tài khoản: chủ xưởng chọn mỗi vai trò được xem/sửa những mục nào. */
export function PermissionsEditor() {
  const [saved, setSaved] = useState<Matrix | null>(null);
  const [draft, setDraft] = useState<Matrix | null>(null);
  const [role, setRole] = useState<ManagedRole>("accountant");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    call("/api/permissions")
      .then((res) => res.json() as Promise<{ roles: Matrix }>)
      .then(({ roles }) => {
        if (!alive) return;
        setSaved(roles);
        setDraft(roles);
        setError("");
      })
      .catch((e: unknown) => alive && setError(messageOf(e, "Không tải được bảng quyền.")));
    return () => {
      alive = false;
    };
  }, [attempt]);

  if (error && !draft)
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4 text-sm"
      >
        <span className="text-destructive">{error}</span>
        <Button variant="outline" className="h-9" onClick={() => setAttempt((n) => n + 1)}>
          Thử lại
        </Button>
      </div>
    );

  if (!draft || !saved)
    return (
      <div role="status" aria-label="Đang tải bảng quyền" className="flex flex-col gap-2">
        <Skeleton className="h-10 w-full max-w-md" />
        <Skeleton className="h-96 w-full" />
      </div>
    );

  const current = draft[role];
  const dirty = !same(current, saved[role]);
  const isDefault = same(current, DEFAULTS[role]);
  const changedRoles = MANAGED_ROLES.filter((r) => !same(draft[r], saved[r]));
  const set = (patch: Partial<Permissions>) =>
    setDraft({ ...draft, [role]: { ...current, ...patch } });

  async function save() {
    setBusy(true);
    try {
      const res = await call("/api/permissions", {
        method: "PUT",
        ...asJson({ role, permissions: current }),
      });
      const { permissions } = (await res.json()) as {
        permissions: Permissions;
      };
      setSaved((s) => (s ? { ...s, [role]: permissions } : s));
      setDraft((d) => (d ? { ...d, [role]: permissions } : d));
      toast(
        `Đã lưu quyền của ${ROLE_LABEL[role]}. Người đang dùng sẽ thấy thay đổi trong khoảng 15 giây.`,
      );
    } catch (e) {
      toast(messageOf(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-primary" />
        <span>
          Chủ xưởng luôn toàn quyền. <b className="font-medium text-foreground">Không</b>: mục bị ẩn
          khỏi menu. <b className="font-medium text-foreground">Xem</b>: mở được nhưng không thêm,
          sửa, xoá. <b className="font-medium text-foreground">Sửa</b>: làm được mọi việc của mục
          đó. Máy chủ kiểm tra lại mỗi lần lưu nên không vượt quyền được.
        </span>
      </p>

      <Tabs value={role} onValueChange={(v) => setRole(v as ManagedRole)}>
        <TabsList className="w-full sm:w-auto group-data-horizontal/tabs:h-10">
          {MANAGED_ROLES.map((r) => (
            <TabsTrigger key={r} value={r} className="px-4">
              {ROLE_LABEL[r]}
              {changedRoles.includes(r) && (
                <span aria-label="chưa lưu" className="size-1.5 rounded-full bg-gold" />
              )}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {SECTIONS.map((s) => (
          <li
            key={s.key}
            className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4"
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {s.label}
                {current[s.key] !== saved[role][s.key] && (
                  <span className="ml-2 text-xs font-normal text-warning">đã đổi</span>
                )}
              </p>
              <p className="text-xs text-muted-foreground">{s.hint}</p>
            </div>
            <LevelPicker
              name={`${role}-${s.key}`}
              label={`Quyền ${ROLE_LABEL[role]} với ${s.label}`}
              value={current[s.key]}
              editable={s.editable}
              locked={lockedSection(role, s.key)}
              onChange={(level) => set({ [s.key]: level })}
            />
          </li>
        ))}
      </ul>

      <p className="text-xs text-muted-foreground">
        Một số việc chạm tới nhiều mục: thu tiền hay nhận trả hàng cần quyền Sửa ở Công nợ, trả tiền
        nhà cung cấp cần quyền Sửa ở Nhà cung cấp, dù bấm từ trang nào. Tài khoản và tải lên tài
        liệu luôn chỉ chủ xưởng.
      </p>

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] flex flex-wrap items-center gap-2 rounded-xl border bg-card/95 p-3 shadow-sm backdrop-blur md:bottom-4">
        <span className="mr-auto text-sm text-muted-foreground">
          {dirty
            ? `Quyền của ${ROLE_LABEL[role]} có thay đổi chưa lưu.`
            : `Quyền của ${ROLE_LABEL[role]} đã lưu.`}
        </span>
        <Button
          variant="ghost"
          className="h-10"
          disabled={isDefault || busy}
          onClick={() => set(DEFAULTS[role])}
        >
          <RotateCcwIcon />
          Mặc định
        </Button>
        <Button
          variant="outline"
          className="h-10"
          disabled={!dirty || busy}
          onClick={() => set(saved[role])}
        >
          Bỏ thay đổi
        </Button>
        <Button
          className={cn(goldButton, "h-10")}
          disabled={!dirty || busy}
          onClick={() => void save()}
        >
          {busy && <LoaderCircleIcon className="animate-spin" />}
          Lưu quyền {ROLE_LABEL[role]}
        </Button>
      </div>
    </div>
  );
}
