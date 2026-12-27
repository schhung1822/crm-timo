"use client";

import { useRef, useState } from "react";
import { ImageUpIcon } from "lucide-react";
import { Field, MoneyInput, PageTitle, Picker, TextInput } from "@/components/app/bits";
import { useReadOnly } from "@/components/app/access";
import { DocLogo } from "@/components/app/doc-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { deletePhotos, preparePhoto, savePhotos } from "@/lib/photos";
import { attempt, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import { BANKS, bankOf } from "@/lib/vietqr";
import { DataCard } from "./data-card";
import { OrderRulesCard } from "./order-rules";
import { PlacesCard } from "./places-card";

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
  const [form, setForm] = useState(data.settings);
  const [bank, setBank] = useState({
    bin: data.settings.bankBin,
    account: data.settings.bankAccount,
    holder: data.settings.bankHolder,
  });
  // Ngân hàng không có trong danh sách: gõ mã BIN bằng tay.
  const [other, setOther] = useState(!!data.settings.bankBin && !bankOf(data.settings.bankBin));
  const [logoBusy, setLogoBusy] = useState(false);
  const logoFile = useRef<HTMLInputElement>(null);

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
          <PlacesCard />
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
          {/* Sao lưu, khôi phục, nhập xuất CSV và xoá sổ ảnh hưởng mọi người nên chỉ chủ xưởng dùng. */}
          {data.role === "owner" && (
            <DataCard
              onReplaced={(next) => {
                // Sổ vừa bị thay: các form trên trang này lấy lại thông tin cơ sở của sổ mới.
                setForm(next.settings);
                setBank({
                  bin: next.settings.bankBin,
                  account: next.settings.bankAccount,
                  holder: next.settings.bankHolder,
                });
                setOther(!!next.settings.bankBin && !bankOf(next.settings.bankBin));
              }}
            />
          )}
        </div>
      </div>
    </>
  );
}
