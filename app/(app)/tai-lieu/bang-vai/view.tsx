"use client";

import { useLayoutEffect, useMemo, useState } from "react";
import { cn } from "cn";
import { CameraIcon, PlusIcon } from "lucide-react";
import { useCanEdit, useSeesCost } from "@/components/app/access";
import { Empty, goldButton, PageTitle, SearchInput, Swatch } from "@/components/app/bits";
import { PdfDownload, PdfNotice, PdfShare, usePdfFile } from "@/components/app/pdf-actions";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fabricUsage } from "@/lib/fabrics";
import { date, kg, matches, num, toISODate } from "@/lib/format";
import { qtyNum } from "@/lib/orders";
import { useData } from "@/lib/store";
import type { Product } from "@/lib/types";
import { Crumbs } from "../crumbs";
import { ColorFinder } from "./color-finder";
import { FabricDialog, type FabricTarget } from "./fabric-dialog";
import { PaletteTab } from "./palette";

/** Số ô màu hiện trên mỗi dòng của bảng; còn lại gom thành "+n". */
const SWATCHES = 12;
const COLUMNS = "md:grid-cols-[7rem_minmax(0,1.3fr)_minmax(0,1fr)_8.5rem_minmax(0,1.2fr)]";

let opened = 0;

/**
 * Bảng thông tin vải (nằm trong mục Tài liệu): tab Vải liệt kê từng mã vải kèm bảng màu của nó,
 * tab Bảng màu là danh sách màu dùng chung. Lên đơn chọn vải và màu từ đây.
 */
export function FabricsView() {
  const data = useData();
  const canEdit = useCanEdit()("colors");
  const seesCost = useSeesCost();
  // Đường dẫn kết thúc bằng #mau thì mở thẳng tab Bảng màu.
  const [tab, setTab] = useState(() => (location.hash === "#mau" ? "colors" : "fabrics"));
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState<FabricTarget | null>(null);
  const [finding, setFinding] = useState(false);
  // Next giữ lại trang cũ khi chuyển trang, nên tự đóng popup lúc rời đi.
  useLayoutEffect(
    () => () => {
      setTarget(null);
      setFinding(false);
    },
    [],
  );

  const rows = [...data.products]
    .sort((a, b) => a.code.localeCompare(b.code, "vi", { numeric: true }))
    .map((product) => ({ product, use: fabricUsage(data, product) }));
  // Nhà cung cấp của mã vải chỉ quản lý và kế toán thấy (vai trò khác nhận về chưa chọn), nên tìm theo tên
  // nhà cung cấp cũng chỉ ra kết quả với họ.
  const supplierName = (p: Product) =>
    (seesCost && data.suppliers.find((s) => s.id === p.supplierId)?.name) || "";
  const shown = rows.filter(({ product: p }) =>
    matches(
      query,
      p.code,
      p.fabric,
      p.composition,
      p.note,
      supplierName(p),
      ...p.colors.map((c) => c.name),
    ),
  );

  // Tải về và gửi đi là tệp PDF của cả bảng (không theo ô tìm kiếm), dựng sẵn và dựng lại khi bảng đổi.
  // Ảnh chi tiết không nằm trong tệp, nên thêm hay xoá ảnh thì không dựng lại.
  const pdfKey = useMemo(
    () =>
      JSON.stringify([
        data.products.map((p) => ({ ...p, photos: undefined })),
        data.palette,
        data.settings,
      ]),
    [data.products, data.palette, data.settings],
  );
  const pdf = usePdfFile("Bảng thông tin vải.pdf", rows.length ? pdfKey : null, (make) =>
    make.fabrics(data),
  );

  return (
    <>
      <PageTitle title="Bảng thông tin vải" />
      <Crumbs title="Bảng thông tin vải">
        <PdfDownload pdf={pdf} off={!rows.length} />
        <PdfShare pdf={pdf} />
      </Crumbs>
      <PdfNotice pdf={pdf} className="mb-4" />

      <Tabs value={tab} onValueChange={(next) => setTab(next as string)} className="gap-4">
        <TabsList className="w-full group-data-horizontal/tabs:h-10 sm:w-fit sm:self-start">
          <TabsTrigger value="fabrics" className="px-4">
            Vải ({data.products.length})
          </TabsTrigger>
          <TabsTrigger value="colors" className="px-4">
            Bảng màu ({data.palette.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="fabrics">
          <p className="mb-4 max-w-3xl text-muted-foreground">
            Thông tin và bảng màu của từng loại vải xưởng đang bán. Khi lên đơn, mọi người chọn vải
            và màu trong bảng này.
          </p>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <SearchInput
              label="Tìm theo mã, tên vải, thành phần hoặc màu"
              value={query}
              onChange={setQuery}
              className="min-w-0 flex-1 max-sm:basis-full sm:max-w-sm"
            />
            <div className="flex gap-2 max-sm:w-full sm:ml-auto">
              <Button
                variant="outline"
                className="h-10 bg-card max-sm:flex-1"
                onClick={() => setFinding(true)}
              >
                <CameraIcon />
                Tìm màu bằng ảnh
              </Button>
              {canEdit && (
                <Button
                  className={cn(goldButton, "h-10 max-sm:flex-1")}
                  onClick={() => setTarget({ key: ++opened, id: null })}
                >
                  <PlusIcon />
                  Thêm vải
                </Button>
              )}
            </div>
          </div>

          {shown.length === 0 ? (
            <Empty>
              {rows.length
                ? "Không có vải nào khớp."
                : canEdit
                  ? "Bảng còn trống. Bấm “Thêm vải” để nhập mã vải đầu tiên cùng bảng màu của nó."
                  : "Bảng thông tin vải còn trống."}
            </Empty>
          ) : (
            <div className="overflow-hidden rounded-xl border bg-card">
              <div
                aria-hidden
                className={cn(
                  "hidden gap-x-4 border-b bg-muted/60 px-4 py-2 text-sm font-medium text-muted-foreground md:grid",
                  COLUMNS,
                )}
              >
                <span>Mã vải</span>
                <span>Tên vải, thành phần</span>
                <span>Khổ, định lượng</span>
                <span>{seesCost ? "Giá bán, giá nhập" : "Giá bán"}</span>
                <span>Bảng màu</span>
              </div>
              <ul className="divide-y">
                {shown.map(({ product: p, use }) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => setTarget({ key: ++opened, id: p.id })}
                      className={cn(
                        "grid w-full grid-cols-1 gap-x-4 gap-y-1 px-4 py-3 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted md:items-start",
                        COLUMNS,
                      )}
                    >
                      <span className="font-semibold text-primary">{p.code}</span>
                      <span className="min-w-0">
                        {/* Mã tự thêm lúc nhập kho thì chưa có tên, nhắc để bổ sung. */}
                        <span className={cn("block font-medium", !p.fabric && "text-warning")}>
                          {p.fabric || "Chưa có tên vải"}
                        </span>
                        {p.composition && (
                          <span className="block text-sm text-muted-foreground">
                            {p.composition}
                          </span>
                        )}
                        {/* Nhà cung cấp: chỉ quản lý và kế toán thấy. */}
                        {supplierName(p) && (
                          <span className="block text-sm text-muted-foreground">
                            Nhà cung cấp: {supplierName(p)}
                          </span>
                        )}
                        {use.stockRolls > 0 && (
                          <span className="block text-sm text-primary">
                            Kho còn {use.stockRolls} cây, {kg(use.stockKg)}
                          </span>
                        )}
                      </span>
                      <span className="text-sm text-muted-foreground md:text-foreground">
                        {[p.width && `Khổ ${p.width}`, p.weight].filter(Boolean).join(", ") || "—"}
                      </span>
                      <span className="text-sm whitespace-nowrap">
                        {p.price ? (
                          <>
                            <span className="font-medium">
                              {num(p.price)} đ/{p.per}
                            </span>
                            {p.prices.length > 0 && (
                              <span className="block text-xs text-muted-foreground">
                                từ {date(toISODate(new Date(p.prices.at(-1)!.at)))}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-muted-foreground">Chưa có giá</span>
                        )}
                        {/* Giá nhập tệ: chỉ quản lý và kế toán thấy. */}
                        {seesCost && p.costCny > 0 && (
                          <span className="block text-xs text-muted-foreground">
                            nhập ¥{qtyNum(p.costCny)}/{p.per}
                          </span>
                        )}
                      </span>
                      <span className="flex min-w-0 flex-wrap items-center gap-1">
                        {p.colors.length === 0 ? (
                          <span className="text-sm text-muted-foreground">Chưa có màu</span>
                        ) : (
                          <>
                            {p.colors.slice(0, SWATCHES).map((c) => (
                              <span key={c.name} title={c.code ? `${c.code} ${c.name}` : c.name}>
                                <Swatch hex={c.hex} className="size-5 rounded-md align-middle" />
                              </span>
                            ))}
                            <span className="ml-1 text-sm text-muted-foreground">
                              {p.colors.length > SWATCHES && `+${p.colors.length - SWATCHES}, `}
                              {p.colors.length} màu
                            </span>
                          </>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </TabsContent>

        <TabsContent value="colors">
          <PaletteTab onFind={() => setFinding(true)} />
        </TabsContent>
      </Tabs>

      <ColorFinder
        open={finding}
        onClose={() => setFinding(false)}
        onFabric={(id) => {
          setFinding(false);
          setTarget({ key: ++opened, id });
        }}
      />
      <FabricDialog
        target={target}
        canEdit={canEdit}
        onClose={() => setTarget(null)}
        onOpen={(id, scan) => setTarget({ key: ++opened, id, scan })}
      />
    </>
  );
}
