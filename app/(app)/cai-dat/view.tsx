"use client";

import { useRef, useState } from "react";
import { DownloadIcon, UploadIcon } from "lucide-react";
import { Confirm, Field, PageTitle, TextInput } from "@/components/app/bits";
import { useReadOnly } from "@/components/app/access";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { today } from "@/lib/format";
import { exportFiles, importFiles, keepOnlyFiles } from "@/lib/files";
import { orderPhotoIds } from "@/lib/orders";
import { exportPhotos, importPhotos, keepOnlyPhotos } from "@/lib/photos";
import { emptyData, sampleData } from "@/lib/sample";
import { attempt, isData, replaceData, upgrade, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Data } from "@/lib/types";
import { OrderRulesCard } from "./order-rules";

type Pending = {
  title: string;
  body: string;
  action: string;
  done: string;
  next: () => Data;
  /** Ảnh phiếu, ảnh mã hàng và tệp tài liệu đi kèm bản sao lưu */
  photos?: unknown;
  files?: unknown;
};

export function SettingsView() {
  const data = useData();
  const readOnly = useReadOnly();
  const [form, setForm] = useState(data.settings);
  const [pending, setPending] = useState<Pending | null>(null);
  const [asking, setAsking] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const ask = (p: Pending) => {
    setPending(p);
    setAsking(true);
  };

  const download = async () => {
    let photos, files;
    try {
      photos = await exportPhotos();
      files = await exportFiles();
    } catch {
      return toast("Không đọc được ảnh phiếu hoặc tài liệu nên chưa tạo được bản sao lưu.", "error");
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ ...data, photos, files })], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `crm-timo-sao-luu-${today()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const restore = async (f: File) => {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(await f.text());
    } catch {
      // Không phải JSON: rơi xuống câu báo lỗi bên dưới.
    }
    if (!isData(parsed)) return toast("Tệp này không phải bản sao lưu của CRM TIMO.", "error");
    // Tách ảnh và tệp ra để không ghi vào sổ.
    const { photos, files, ...book } = parsed as Data & { photos?: unknown; files?: unknown };
    const next = upgrade(book);
    ask({
      title: "Thay toàn bộ sổ hiện tại?",
      body: `Bản sao lưu có ${next.rolls.length} cây vải, ${next.customers.length} khách, ${next.slips.length} phiếu xuất và ${next.orders.length} đơn đặt hàng. Sổ đang mở sẽ bị thay thế.`,
      action: "Khôi phục",
      done: "Đã khôi phục bản sao lưu.",
      next: () => next,
      photos,
      files,
    });
  };

  const apply = async ({ next: make, photos, files, done }: Pending) => {
    try {
      await importPhotos(photos);
      await importFiles(files);
    } catch {
      return toast("Không tải được ảnh phiếu hoặc tài liệu lên máy chủ nên sổ giữ nguyên.", "error");
    }
    // Vai trò là thiết lập của từng máy, khôi phục sổ không được đổi nó.
    const next = { ...make(), role: data.role };
    replaceData(next);
    setForm(next.settings);
    toast(done);
    // Dọn ảnh và tệp cũ không xong cũng không ảnh hưởng sổ mới.
    const used = [...next.orders.flatMap(orderPhotoIds), ...next.products.flatMap((p) => p.photos)];
    await keepOnlyPhotos(used).catch(() => {});
    await keepOnlyFiles(next.docs.map((x) => x.fileId)).catch(() => {});
  };

  return (
    <>
      <PageTitle title="Cài đặt" />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Thông tin cơ sở</CardTitle>
            <CardDescription>In ở đầu mỗi phiếu.</CardDescription>
          </CardHeader>
          <CardContent>
            {/* Chỉ được xem: khoá cả form, khung ứng dụng đã báo lý do. */}
            <fieldset disabled={readOnly} className="contents">
              <form
                className="flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  const ok = attempt((d) => {
                    if (!form.shopName.trim()) throw new Error("Chưa nhập tên cơ sở.");
                    d.settings = {
                      ...form,
                      shopName: form.shopName.trim(),
                      slipNote: form.slipNote.trim(),
                    };
                    return true;
                  });
                  if (ok) toast("Đã lưu cài đặt.");
                }}
              >
                <Field label="Tên cơ sở">
                  {(id) => (
                    <TextInput
                      id={id}
                      value={form.shopName}
                      onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                    />
                  )}
                </Field>
                <Field label="Điện thoại">
                  {(id) => (
                    <TextInput
                      id={id}
                      type="tel"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    />
                  )}
                </Field>
                <Field label="Địa chỉ">
                  {(id) => (
                    <TextInput
                      id={id}
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                    />
                  )}
                </Field>
                <Field
                  label="Lời dặn cuối phiếu"
                  hint="In trên phiếu xuất và phiếu trả hàng. Để trống nếu không cần."
                >
                  {(id) => (
                    <textarea
                      id={id}
                      rows={4}
                      value={form.slipNote}
                      onChange={(e) => setForm({ ...form, slipNote: e.target.value })}
                      className="w-full rounded-lg border border-input bg-card px-2.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
                    />
                  )}
                </Field>
                <Field label="Báo sắp hết khi còn (cây)" hint="Áp dụng cho cả mã hàng và từng màu.">
                  {(id) => (
                    <TextInput
                      id={id}
                      type="number"
                      min={0}
                      max={999}
                      className="w-28"
                      value={form.lowRolls}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          lowRolls: Math.max(0, Math.floor(Number(e.target.value))),
                        })
                      }
                    />
                  )}
                </Field>
                <Field
                  label="Trừ lõi chọn sẵn mỗi cây (kg)"
                  hint="Mức trừ lõi điền sẵn cho mỗi dòng phiếu xuất, vẫn đổi được trên từng phiếu."
                >
                  {(id) => (
                    <TextInput
                      id={id}
                      type="number"
                      min={0}
                      max={20}
                      step={0.1}
                      className="w-28"
                      value={form.core}
                      onChange={(e) =>
                        setForm({ ...form, core: Math.max(0, Number(e.target.value) || 0) })
                      }
                    />
                  )}
                </Field>
                <Button type="submit" className="h-10 self-start">
                  Lưu cài đặt
                </Button>
              </form>
            </fieldset>
          </CardContent>
        </Card>

        {data.role === "owner" && <OrderRulesCard />}
        {/* Sao lưu, khôi phục và xoá sổ ảnh hưởng mọi người nên chỉ chủ xưởng dùng. */}
        {data.role === "owner" && (
          <Card>
            <CardHeader>
              <CardTitle>Dữ liệu</CardTitle>
              <CardDescription>
                Sổ được lưu trong cơ sở dữ liệu trên máy chủ, mọi máy cùng mở một sổ. Vẫn nên tải
                bản sao lưu trước khi làm việc lớn như khôi phục hay xoá sổ.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" className="h-10" onClick={() => void download()}>
                  <DownloadIcon />
                  Tải bản sao lưu
                </Button>
                <Button variant="outline" className="h-10" onClick={() => file.current?.click()}>
                  <UploadIcon />
                  Khôi phục từ tệp
                </Button>
                <input
                  ref={file}
                  type="file"
                  accept="application/json,.json"
                  aria-label="Chọn tệp sao lưu"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void restore(f);
                  }}
                />
              </div>
              <div className="flex flex-wrap gap-2 border-t pt-5">
                <Button
                  variant="destructive"
                  className="h-10"
                  onClick={() =>
                    ask({
                      title: "Xoá hết và bắt đầu sổ mới?",
                      body: "Toàn bộ hàng, khách, phiếu, đơn đặt hàng kèm ảnh, tài liệu và công nợ sẽ mất. Thông tin cơ sở được giữ lại.",
                      action: "Xoá hết",
                      done: "Đã tạo sổ mới.",
                      next: () => ({ ...emptyData(), settings: data.settings }),
                    })
                  }
                >
                  Xoá hết, bắt đầu sổ mới
                </Button>
                <Button
                  variant="ghost"
                  className="h-10"
                  onClick={() =>
                    ask({
                      title: "Nạp lại dữ liệu mẫu?",
                      body: "Sổ đang mở sẽ bị thay bằng dữ liệu mẫu. Thông tin cơ sở được giữ lại.",
                      action: "Nạp dữ liệu mẫu",
                      done: "Đã nạp dữ liệu mẫu.",
                      next: () => ({ ...sampleData(), settings: data.settings }),
                    })
                  }
                >
                  Nạp lại dữ liệu mẫu
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={pending?.title ?? ""}
        body={pending?.body ?? ""}
        action={pending?.action ?? ""}
        onConfirm={() => {
          if (pending) void apply(pending);
        }}
      />
    </>
  );
}
