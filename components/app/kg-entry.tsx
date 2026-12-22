"use client";

import { XIcon } from "lucide-react";
import { kgNum, parseKg, sumKg } from "@/lib/format";
import { Field, TextInput } from "./bits";

export type KgDraft = { kgs: number[]; pending: string };

/**
 * Nhập số cân nhiều cây trong một ô. Chữ đang gõ dở nằm ở `pending`
 * để form cha chặn lưu khi còn số chưa đọc được.
 */
export function KgEntry({
  value,
  onChange,
  total = true,
}: {
  value: KgDraft;
  onChange: (v: KgDraft) => void;
  /** Hiện tổng số cây và số ký sau dãy số; tắt khi form cha đã có chỗ hiện tổng */
  total?: boolean;
}) {
  const { kgs, pending } = value;
  const parsed = parseKg(pending);

  const commit = () => {
    if (!parsed.values.length && !parsed.bad.length) return;
    onChange({ kgs: [...kgs, ...parsed.values], pending: parsed.bad.join(" ") });
  };

  return (
    <div className="flex flex-col gap-2">
      <Field
        label="Số ký từng cây"
        hint={
          parsed.bad.length ? (
            <span className="text-destructive">
              Không đọc được: {parsed.bad.join(", ")}. Mỗi cây phải từ 0,1 đến 200 kg.
            </span>
          ) : parsed.values.length ? (
            `Sẽ thêm ${parsed.values.map(kgNum).join(" · ")} kg`
          ) : (
            "Gõ liền rồi Enter: 190-192-198 là 19 · 19,2 · 19,8 kg"
          )
        }
      >
        {(id) => (
          <TextInput
            id={id}
            inputMode="tel"
            placeholder="190-192-198"
            value={pending}
            aria-invalid={parsed.bad.length > 0 || undefined}
            onChange={(e) => onChange({ kgs, pending: e.target.value })}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              commit();
            }}
          />
        )}
      </Field>
      {kgs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {kgs.map((v, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Bỏ cây ${kgNum(v)} kg`}
              onClick={() => onChange({ pending, kgs: kgs.filter((_, j) => j !== i) })}
              className="inline-flex h-8 items-center gap-1 rounded-md border bg-card px-2 text-sm font-medium outline-none hover:border-destructive hover:text-destructive focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {kgNum(v)}
              <XIcon className="size-3.5 opacity-60" />
            </button>
          ))}
          {total && (
            <span className="ml-1 text-sm text-muted-foreground">
              {kgs.length} cây, {kgNum(sumKg(kgs))} kg
            </span>
          )}
        </div>
      )}
    </div>
  );
}
