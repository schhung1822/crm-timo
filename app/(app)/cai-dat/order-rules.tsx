"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LoaderCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import type { AccessRules } from "@/lib/account";
import { asJson, call } from "@/lib/api";
import { num } from "@/lib/format";
import { messageOf } from "@/lib/session";
import { useData } from "@/lib/store";
import { toast } from "@/lib/toast";

/** Thẻ "Đơn đặt hàng" ở Cài đặt (chỉ chủ xưởng): nhân viên Bán hàng chỉ thấy đơn mình phụ trách. */
export function OrderRulesCard() {
  const data = useData();
  const [rules, setRules] = useState<AccessRules | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    call("/api/rules")
      .then((res) => res.json() as Promise<{ rules: AccessRules }>)
      .then((body) => {
        if (!alive) return;
        setRules(body.rules);
        setError("");
      })
      .catch((e: unknown) => alive && setError(messageOf(e, "Không tải được cài đặt này.")));
    return () => {
      alive = false;
    };
  }, [attempt]);

  const unassigned = data.orders.filter((o) => o.staffId === null).length;

  async function change(salesOwnOrders: boolean) {
    setBusy(true);
    try {
      const res = await call("/api/rules", { method: "PUT", ...asJson({ salesOwnOrders }) });
      setRules((await res.json()).rules);
      toast(
        salesOwnOrders
          ? "Đã bật: nhân viên Bán hàng chỉ thấy đơn mình phụ trách. Máy đang mở sẽ đổi theo trong khoảng 15 giây."
          : "Đã tắt: nhân viên Bán hàng thấy lại mọi đơn.",
      );
    } catch (e) {
      toast(messageOf(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Đơn đặt hàng</CardTitle>
        <CardDescription>Ai được thấy đơn nào. Chỉ chủ xưởng chỉnh được.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error && !rules ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-destructive">{error}</span>
            <Button variant="outline" className="h-9" onClick={() => setAttempt((n) => n + 1)}>
              Thử lại
            </Button>
          </div>
        ) : !rules ? (
          <Skeleton className="h-12 w-full" />
        ) : (
          <label className="flex items-start gap-2.5 text-sm select-none">
            <Checkbox
              className="mt-0.5"
              checked={rules.salesOwnOrders}
              onCheckedChange={(on) => void change(on)}
              disabled={busy}
            />
            <span>
              <span className="flex items-center gap-2 font-medium">
                Nhân viên bán hàng chỉ thấy đơn của mình
                {busy && <LoaderCircleIcon className="size-4 animate-spin" aria-label="Đang lưu" />}
              </span>
              <span className="block text-muted-foreground">
                Khi bật, tài khoản vai trò Bán hàng chỉ thấy và chỉ sửa được những đơn mình phụ
                trách; đơn của người khác được ẩn ngay từ máy chủ. Mục Công nợ cũng chỉ còn những
                khách đang có công nợ với đơn của họ. Chủ xưởng, kế toán, thủ kho vẫn thấy tất cả.
              </span>
            </span>
          </label>
        )}
        <p className="text-sm text-muted-foreground">
          Người lên đơn là người phụ trách đơn đó. Muốn giao lại, mở đơn ở{" "}
          <Link
            href="/dat-hang"
            className="font-medium text-primary underline-offset-2 hover:underline"
          >
            Đặt hàng
          </Link>
          , bấm Sửa đơn và chọn Người phụ trách.
          {unassigned > 0 &&
            ` Hiện có ${num(unassigned)} đơn chưa giao cho ai: khi bật, nhân viên bán hàng không thấy các đơn này.`}
        </p>
      </CardContent>
    </Card>
  );
}
