"use client";

import { useRef, useState } from "react";
import { DownloadIcon, ImageUpIcon, UploadIcon } from "lucide-react";
import { Confirm, Field, MoneyInput, PageTitle, Picker, TextInput } from "@/components/app/bits";
import { useReadOnly } from "@/components/app/access";
import { DocLogo } from "@/components/app/doc-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { today } from "@/lib/format";
import { exportFiles, importFiles, keepOnlyFiles } from "@/lib/files";
import { orderPhotoIds } from "@/lib/orders";
import {
  deletePhotos,
  exportPhotos,
  importPhotos,
  keepOnlyPhotos,
  preparePhoto,
  savePhotos,
} from "@/lib/photos";
import { emptyData, sampleData } from "@/lib/sample";
import { useStaff } from "@/lib/staff";
import { attempt, isData, replaceData, upgrade, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Data } from "@/lib/types";
import { BANKS, bankOf } from "@/lib/vietqr";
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

const textarea =
  "w-full rounded-lg border border-input bg-card px-2.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm";

const BANK_OPTIONS = [
  { value: "", label: "Không in mã QR" },
  ...BANKS.map((b) => ({ value: b.bin, label: `${b.name} (${b.code})` })),
  { value: "other", label: "Ngân hàng khác, nhập mã BIN" },
];

export function SettingsView() {
  const data = useData();
  const readOnly = useReadOnly();
  // Đơn mẫu được chia cho các tài khoản Bán hàng đang có, để bảng xếp hạng bán hàng có số liệu.
  const sellers = (useStaff() ?? []).filter((s) => s.active && s.role === "sales").map((s) => s.id);
  const [form, setForm] = useState(data.settings);
  const [bank, setBank] = useState({
    bin: data.settings.bankBin,
    account: data.settings.bankAccount,
    holder: data.settings.bankHolder,
  });
  // Ngân hàng không có trong danh sách: gõ mã BIN bằng tay.
  const [other, setOther] = useState(!!data.settings.bankBin && !bankOf(data.settings.bankBin));
  const [pending, setPending] = useState<Pending | null>(null);
  const [asking, setAsking] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const logoFile = useRef<HTMLInputElement>(null);

  const ask = (p: Pending) => {
    setPending(p);
    setAsking(true);
  };

  /** Đổi logo trên phiếu ngay, không chờ bấm lưu; `id` rỗng là dùng lại logo TIMO. */
  const setLogo = (id: string) => {
    const old = data.settings.logo;
    const ok = attempt((d) => {
      d.settings = { ...d.settings, logo: id };
      return true;
    });
    if (!ok) return void (id && deletePhotos([id]).catch(() => {}));
    if (old) void deletePhotos([old]).catch(() => {});
    toast(id ? "Đã đổi logo trên phiếu." : "Đã dùng lại logo TIMO.");
  };
  const uploadLogo = async (f: File) => {
    setLogoBusy(true);
    try {
      const [id] = await savePhotos([await preparePhoto(f)]);
      setLogo(id);
    } catch {
      toast("Không tải được logo. Hãy thử ảnh JPG hoặc PNG.", "error");
    } finally {
      setLogoBusy(false);
    }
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
    setBank({
      bin: next.settings.bankBin,
      account: next.settings.bankAccount,
      holder: next.settings.bankHolder,
    });
    toast(done);
    // Dọn ảnh và tệp cũ không xong cũng không ảnh hưởng sổ mới.
    const used = [
      ...next.orders.flatMap(orderPhotoIds),
      ...next.products.flatMap((p) => p.photos),
      ...(next.settings.logo ? [next.settings.logo] : []),
    ];
    await keepOnlyPhotos(used).catch(() => {});
    await keepOnlyFiles(next.docs.map((x) => x.fileId)).catch(() => {});
  };

  const saveBank = () => {
    const bin = bank.bin.trim();
    const account = bank.account.replace(/\s/g, "");
    const ok = attempt((d) => {
      if (bin && !/^\d{6}$/.test(bin)) throw new Error("Mã BIN ngân hàng gồm đúng 6 chữ số.");
      if (bin && !account) throw new Error("Chưa nhập số tài khoản.");
      if (account && !bin) throw new Error("Chưa chọn ngân hàng.");
      d.settings = {
        ...d.settings,
        bankBin: bin,
        bankAccount: account,
        bankHolder: bank.holder.trim().toUpperCase(),
      };
      return true;
    });
    if (ok) toast(bin ? "Đã lưu tài khoản nhận tiền." : "Đã tắt mã QR trên phiếu.");
  };

  return (
    <>
      <PageTitle title="Cài đặt" />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Thông tin cơ sở</CardTitle>
            <CardDescription>In ở đầu mỗi phiếu, giống phiếu giấy đang dùng.</CardDescription>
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
                    if (!(form.fxRate > 0)) throw new Error("Chưa nhập tỷ giá mặc định đồng/¥.");
                    // Chỉ ghi các ô của form này; logo và tài khoản ngân hàng lưu riêng.
                    d.settings = {
                      ...d.settings,
                      shopName: form.shopName.trim(),
                      tagline: form.tagline.trim(),
                      phone: form.phone.trim(),
                      address: form.address.trim(),
                      phone2: form.phone2.trim(),
                      address2: form.address2.trim(),
                      slipNote: form.slipNote.trim(),
                      lowRolls: form.lowRolls,
                      core: form.core,
                      fxRate: form.fxRate,
                    };
                    return true;
                  });
                  if (ok) toast("Đã lưu cài đặt.");
                }}
              >
                <Field label="Logo trên phiếu" hint="Ảnh nền trắng hoặc trong suốt. Chưa tải thì dùng logo TIMO.">
                  {(id) => (
                    <div className="flex flex-wrap items-center gap-3">
                      <DocLogo className="h-14 w-24 rounded-md border bg-white p-1" />
                      <Button
                        id={id}
                        type="button"
                        variant="outline"
                        className="h-10"
                        disabled={logoBusy}
                        onClick={() => logoFile.current?.click()}
                      >
                        <ImageUpIcon />
                        {logoBusy ? "Đang tải lên" : "Tải logo lên"}
                      </Button>
                      {data.settings.logo && (
                        <Button type="button" variant="ghost" className="h-10" onClick={() => setLogo("")}>
                          Dùng logo TIMO
                        </Button>
                      )}
                      <input
                        ref={logoFile}
                        type="file"
                        accept="image/*"
                        aria-label="Chọn tệp logo"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) void uploadLogo(f);
                        }}
                      />
                    </div>
                  )}
                </Field>
                <Field label="Tên cơ sở">
                  {(id) => (
                    <TextInput
                      id={id}
                      value={form.shopName}
                      onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                    />
                  )}
                </Field>
                <Field
                  label="Dòng giới thiệu"
                  hint="In đậm dưới tên cơ sở, mỗi dòng một ý. Ví dụ: TƯ VẤN - CUNG CẤP CÁC LOẠI VẢI THỂ THAO CAO CẤP."
                >
                  {(id) => (
                    <textarea
                      id={id}
                      rows={2}
                      value={form.tagline}
                      onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                      className={textarea}
                    />
                  )}
                </Field>
                <div className="grid gap-4 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                  <Field label="Địa chỉ cơ sở 1">
                    {(id) => (
                      <TextInput
                        id={id}
                        value={form.address}
                        onChange={(e) => setForm({ ...form, address: e.target.value })}
                      />
                    )}
                  </Field>
                  <Field label="Điện thoại cơ sở 1" hint="Nhiều số thì cách nhau bằng dấu gạch.">
                    {(id) => (
                      <TextInput
                        id={id}
                        type="tel"
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      />
                    )}
                  </Field>
                  <Field label="Địa chỉ cơ sở 2" hint="Để trống nếu chỉ có một cơ sở.">
                    {(id) => (
                      <TextInput
                        id={id}
                        value={form.address2}
                        onChange={(e) => setForm({ ...form, address2: e.target.value })}
                      />
                    )}
                  </Field>
                  <Field label="Điện thoại cơ sở 2">
                    {(id) => (
                      <TextInput
                        id={id}
                        type="tel"
                        value={form.phone2}
                        onChange={(e) => setForm({ ...form, phone2: e.target.value })}
                      />
                    )}
                  </Field>
                </div>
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
                      className={textarea}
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
                <Field
                  label="Tỷ giá mặc định (đồng cho 1 ¥)"
                  hint="Dùng để tính giá vốn và lãi tạm tính khi đơn chưa có tỷ giá riêng. Mỗi đơn khi chốt giá nhập sẽ điền sẵn tỷ giá của đơn gần nhất và vẫn sửa được."
                >
                  {(id) => (
                    <MoneyInput
                      id={id}
                      className="w-28"
                      value={form.fxRate}
                      onChange={(fxRate) => setForm({ ...form, fxRate })}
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

        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader>
              <CardTitle>Tài khoản nhận tiền</CardTitle>
              <CardDescription>
                In mã QR chuyển khoản trên phiếu đặt hàng để khách quét là trả được tiền cọc. Để
                trống nếu không in.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <fieldset disabled={readOnly} className="contents">
                <form
                  className="flex flex-col gap-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveBank();
                  }}
                >
                  <Field label="Ngân hàng">
                    {(id) => (
                      <Picker
                        id={id}
                        value={other ? "other" : bank.bin}
                        options={BANK_OPTIONS}
                        onChange={(v) => {
                          setOther(v === "other");
                          setBank({ ...bank, bin: v === "other" ? "" : v });
                        }}
                      />
                    )}
                  </Field>
                  {other && (
                    <Field label="Mã BIN" hint="6 chữ số do NAPAS cấp cho ngân hàng, ví dụ 970436.">
                      {(id) => (
                        <TextInput
                          id={id}
                          inputMode="numeric"
                          className="w-40"
                          value={bank.bin}
                          onChange={(e) => setBank({ ...bank, bin: e.target.value })}
                        />
                      )}
                    </Field>
                  )}
                  <Field label="Số tài khoản">
                    {(id) => (
                      <TextInput
                        id={id}
                        inputMode="numeric"
                        value={bank.account}
                        onChange={(e) => setBank({ ...bank, account: e.target.value })}
                      />
                    )}
                  </Field>
                  <Field label="Tên chủ tài khoản" hint="In hoa không dấu như ngân hàng ghi.">
                    {(id) => (
                      <TextInput
                        id={id}
                        value={bank.holder}
                        onChange={(e) => setBank({ ...bank, holder: e.target.value })}
                      />
                    )}
                  </Field>
                  <Button type="submit" className="h-10 self-start">
                    Lưu tài khoản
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
                        body: `Sổ đang mở sẽ bị thay bằng dữ liệu mẫu. Thông tin cơ sở được giữ lại. ${
                          sellers.length
                            ? "Đơn mẫu được chia cho các tài khoản Bán hàng đang có."
                            : "Chưa có tài khoản Bán hàng nào nên đơn mẫu để ở Chưa giao."
                        }`,
                        action: "Nạp dữ liệu mẫu",
                        done: "Đã nạp dữ liệu mẫu.",
                        next: () => ({ ...sampleData(sellers), settings: data.settings }),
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
