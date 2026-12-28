"use client";

import { useState } from "react";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useReadOnly } from "@/components/app/access";
import { Confirm, Field, Picker, TextInput, useLast } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { num } from "@/lib/format";
import {
  branchOrders,
  deleteBranch,
  deleteWarehouse,
  saveBranch,
  saveWarehouse,
  warehouseUse,
} from "@/lib/places";
import { attempt, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Branch, Warehouse } from "@/lib/types";

/** Thứ đang mở trong hộp sửa: `item = null` là thêm mới. */
type Target = { kind: "branch"; item: Branch | null } | { kind: "warehouse"; item: Warehouse | null };

const NOUN = { branch: "chi nhánh", warehouse: "kho" } as const;

/** Danh sách kho và chi nhánh: thêm, đổi tên, gắn kho với chi nhánh, xoá cái chưa dùng. */
export function PlacesCard() {
  const data = useData();
  const readOnly = useReadOnly();
  const [target, setTarget] = useState<Target | null>(null);
  const shown = useLast(target);
  const [removing, setRemoving] = useState<Target | null>(null);
  const asked = useLast(removing);

  const remove = (t: Target) => {
    const item = t.item;
    if (!item) return;
    const gone = attempt((d) =>
      t.kind === "branch" ? deleteBranch(d, item.id) : deleteWarehouse(d, item.id),
    );
    if (gone) toast(`Đã xoá ${NOUN[t.kind]} ${gone.name}.`);
    setRemoving(null);
  };

  const rowButtons = (t: Target, name: string) =>
    !readOnly && (
      <span className="flex shrink-0">
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label={`Sửa ${NOUN[t.kind]} ${name}`}
          onClick={() => setTarget(t)}
        >
          <PencilIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label={`Xoá ${NOUN[t.kind]} ${name}`}
          onClick={() => setRemoving(t)}
        >
          <Trash2Icon />
        </Button>
      </span>
    );
  const first = (
    <span className="rounded-md bg-secondary px-1.5 py-0.5 text-xs font-medium text-secondary-foreground">
      Mặc định
    </span>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Kho và chi nhánh</CardTitle>
        <CardDescription>
          Nhập kho, xuất kho và tồn kho tính riêng theo từng kho. Mỗi đơn đặt hàng thuộc một chi
          nhánh. Cái đứng đầu mỗi danh sách là mặc định: hàng và đơn chưa ghi kho, chi nhánh được
          tính vào đó.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <section aria-label="Chi nhánh" className="flex flex-col gap-2">
          <h3 className="font-semibold">Chi nhánh</h3>
          {data.branches.length === 0 ? (
            <p className="text-muted-foreground">
              Chưa khai báo chi nhánh nào. Đơn đặt hàng chưa chia theo chi nhánh.
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {data.branches.map((b, i) => {
                const orders = branchOrders(data, b.id);
                return (
                  <li key={b.id} className="flex items-center gap-3 py-1 pr-1 pl-3">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 font-medium">
                        <span className="wrap-anywhere">{b.name}</span>
                        {i === 0 && data.branches.length > 1 && first}
                      </span>
                      <span className="block text-sm text-muted-foreground">
                        {orders ? `${num(orders)} đơn đặt hàng` : "Chưa có đơn nào"}
                      </span>
                    </span>
                    {rowButtons({ kind: "branch", item: b }, b.name)}
                  </li>
                );
              })}
            </ul>
          )}
          {!readOnly && (
            <Button
              variant="outline"
              className="h-10 self-start"
              onClick={() => setTarget({ kind: "branch", item: null })}
            >
              <PlusIcon />
              Thêm chi nhánh
            </Button>
          )}
        </section>

        <section aria-label="Kho" className="flex flex-col gap-2">
          <h3 className="font-semibold">Kho</h3>
          {data.warehouses.length === 0 ? (
            <p className="text-muted-foreground">
              Chưa khai báo kho nào. Cả sổ đang tính như một kho duy nhất.
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {data.warehouses.map((w, i) => {
                const use = warehouseUse(data, w.id);
                const branch = data.branches.find((b) => b.id === w.branchId)?.name;
                return (
                  <li key={w.id} className="flex items-center gap-3 py-1 pr-1 pl-3">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 font-medium">
                        <span className="wrap-anywhere">{w.name}</span>
                        {i === 0 && data.warehouses.length > 1 && first}
                      </span>
                      <span className="block text-sm text-muted-foreground">
                        {[
                          branch ? `Chi nhánh ${branch}` : "Kho dùng chung",
                          use.stock ? `còn ${num(use.stock)} cây` : "đang trống",
                        ].join(", ")}
                      </span>
                    </span>
                    {rowButtons({ kind: "warehouse", item: w }, w.name)}
                  </li>
                );
              })}
            </ul>
          )}
          {!readOnly && (
            <Button
              variant="outline"
              className="h-10 self-start"
              onClick={() => setTarget({ kind: "warehouse", item: null })}
            >
              <PlusIcon />
              Thêm kho
            </Button>
          )}
        </section>
      </CardContent>

      <Dialog open={target !== null} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent className="sm:max-w-md">
          {shown && (
            <PlaceForm
              key={`${shown.kind}-${shown.item?.id ?? "new"}`}
              target={shown}
              close={() => setTarget(null)}
            />
          )}
        </DialogContent>
      </Dialog>
      {asked?.item && (
        <Confirm
          open={removing !== null}
          onOpenChange={(open) => !open && setRemoving(null)}
          title={`Xoá ${NOUN[asked.kind]} ${asked.item.name}?`}
          body={
            asked.kind === "branch"
              ? "Chỉ xoá được chi nhánh chưa có đơn đặt hàng nào. Kho của chi nhánh này trở thành kho dùng chung."
              : "Chỉ xoá được kho đang trống và chưa có phiếu nhập, xuất, trả hàng nào."
          }
          action="Xoá"
          onConfirm={() => remove(asked)}
        />
      )}
    </Card>
  );
}

function PlaceForm({ target, close }: { target: Target; close: () => void }) {
  const data = useData();
  const [name, setName] = useState(target.item?.name ?? "");
  const [branchId, setBranchId] = useState(
    target.kind === "warehouse" ? (target.item?.branchId ?? null) : null,
  );
  const noun = NOUN[target.kind];
  const id = target.item?.id ?? null;

  const save = () => {
    const saved = attempt((d) =>
      target.kind === "branch"
        ? saveBranch(d, id, { name })
        : saveWarehouse(d, id, { name, branchId }),
    );
    if (!saved) return;
    toast(id === null ? `Đã thêm ${noun} ${saved.name}.` : `Đã lưu ${noun} ${saved.name}.`);
    close();
  };

  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <DialogHeader>
        <DialogTitle>{id === null ? `Thêm ${noun}` : `Sửa ${noun}`}</DialogTitle>
        <DialogDescription>
          {target.kind === "branch"
            ? "Tên chi nhánh in trên phiếu đặt hàng và dùng để lọc đơn."
            : "Tên kho hiện ở Nhập kho, Xuất kho, Tồn kho và in trên phiếu xuất."}
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4">
        <Field label={target.kind === "branch" ? "Tên chi nhánh" : "Tên kho"}>
          {(field) => (
            <TextInput
              id={field}
              autoFocus
              placeholder={target.kind === "branch" ? "Đà Nẵng" : "Kho Tân Bình"}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        {target.kind === "warehouse" && data.branches.length > 0 && (
          <Field
            label="Thuộc chi nhánh"
            hint="Hàng về cho đơn của chi nhánh nào thì điền sẵn kho của chi nhánh đó."
          >
            {(field) => (
              <Picker
                id={field}
                value={branchId ?? 0}
                onChange={(v) => setBranchId(v || null)}
                options={[
                  { value: 0, label: "Kho dùng chung, không gắn chi nhánh" },
                  ...data.branches.map((b) => ({ value: b.id, label: b.name })),
                ]}
              />
            )}
          </Field>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" size="lg" onClick={close}>
          Huỷ
        </Button>
        <Button type="submit" size="lg">
          {id === null ? "Thêm" : "Lưu"}
        </Button>
      </DialogFooter>
    </form>
  );
}
