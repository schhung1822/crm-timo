import { createReceipt, createReturn, createSlip, importRolls, saveCustomer } from "./actions";
import { saveColor } from "./colors";
import { addSampleDocs } from "./docs";
import { blankFabric, saveFabric } from "./fabrics";
import { toISODate } from "./format";
import {
  createOrder,
  createOrderSlip,
  findProduct,
  moveOrder,
  orderCost,
  orderShipping,
  receiveOrder,
  slipDraftOf,
  STAGES,
} from "./orders";
import { createPayment, saveSupplier } from "./suppliers";
import type { Data, Order, OrderLine, Payer, Product, SlipLine, Stage } from "./types";

export const emptyData = (): Data => ({
  version: 1,
  sample: false,
  seq: { id: 8, slip: 0, receipt: 0, ret: 0, import: 0, order: 0, payment: 0 },
  settings: {
    shopName: "Kho vải của tôi",
    phone: "",
    address: "",
    lowRolls: 5,
    core: 0.5,
    fxRate: 3600,
    slipNote:
      "Quý khách kiểm tra màu, khổ và số ký trước khi cắt; không ráp chung vải khác mẻ nhuộm. Hàng chưa cắt, chưa giặt được đổi trả trong 10 ngày.",
    tagline: "",
    address2: "",
    phone2: "",
    logo: "",
    bankBin: "",
    bankAccount: "",
    bankHolder: "",
  },
  products: [],
  rolls: [],
  customers: [],
  slips: [],
  receipts: [],
  returns: [],
  imports: [],
  orders: [],
  suppliers: [],
  role: "owner",
  docs: [],
  payments: [],
  palette: [],
  labels: [
    { id: 1, name: "Đã báo đơn", hex: "#1d5bbf" },
    { id: 2, name: "Cắt mẫu", hex: "#7c3fa6" },
    { id: 3, name: "Gấp", hex: "#b42318" },
  ],
  // Chi nhánh và kho khai báo sẵn; đổi tên, thêm bớt ở Cài đặt.
  branches: [
    { id: 4, name: "Hà Nội" },
    { id: 5, name: "Sài Gòn" },
  ],
  warehouses: [
    { id: 6, name: "Kho 1", branchId: null },
    { id: 7, name: "Kho 2", branchId: null },
    { id: 8, name: "Kho 3", branchId: null },
  ],
});

const ago = (days: number) => {
  const t = new Date();
  t.setDate(t.getDate() - days);
  return toISODate(t);
};

/** Danh sách màu mẫu: các màu của kho mẫu, mã đánh theo thứ tự khai báo. */
export function seedPalette(d: Data) {
  for (const [name, hex] of Object.entries(COLORS)) saveColor(d, null, { name, hex });
}

/**
 * Vải xưởng nhận đặt mà kho chưa từng nhập: ghi sẵn trong Bảng thông tin vải (tên, khổ, giá bán,
 * bảng màu), nên lên đơn và nhập kho chỉ cần chọn mã, không phải gõ tên vải hay giá.
 */
const ON_ORDER: [
  code: string,
  fabric: string,
  width: string,
  price: number,
  per: "kg" | "m",
  days: number,
  colors: string[],
][] = [
  ["DL-420", "Da lộn thun", "1m50", 92_000, "kg", 70, ["Đen tuyền", "Xám khói"]],
  ["TL-165", "Thun lạnh dày", "1m65", 76_000, "kg", 55, ["Xanh chàm", "Đen tuyền"]],
  ["LV-330", "Lưới vuông mắt nhỏ", "3m20", 28_000, "m", 48, ["Trắng tuyết", "Xanh cổ vịt"]],
  ["LV-335", "Lưới vuông dày", "3m20", 43_500, "m", 48, ["Trắng sữa"]],
  ["CS-225", "Cá sấu cotton", "1m75", 169_000, "kg", 25, ["Trắng tuyết", "Đen tuyền"]],
  ["TB-200", "Thun bamboo dày", "1m70", 170_000, "kg", 18, ["Trắng sữa"]],
  ["NB-310", "Nỉ bông", "1m80", 112_000, "kg", 15, ["Đen tuyền", "Trắng tuyết", "Xanh chàm"]],
  ["CT-212", "Cotton 4 chiều dày", "1m70", 158_000, "kg", 12, ["Đỏ mận", "Hồng đào"]],
];

function addSampleFabrics(d: Data) {
  const author = "Quản trị viên";
  for (const [code, fabric, width, price, per, days, colors] of ON_ORDER) {
    if (d.products.some((p) => p.code === code)) continue;
    const p = saveFabric(
      d,
      null,
      {
        ...blankFabric(),
        code,
        fabric,
        width,
        price,
        per,
        colors: colors.map((name) => ({ name, code: "" })),
      },
      author,
    );
    // Giá có từ trước ngày lên các đơn mẫu, 9 giờ sáng giờ Việt Nam.
    p.prices = [{ at: `${ago(days)}T02:00:00.000Z`, price, per, author }];
  }
}

export function addSampleOrders(d: Data) {
  addSampleFabrics(d);
  const label = (name: string) => d.labels.filter((l) => l.name === name).map((l) => l.id);
  const line = (
    product: string,
    color: string,
    qty: number,
    unit: OrderLine["unit"],
    price: number,
    per: OrderLine["per"],
    cost = 0,
  ): OrderLine => {
    // Giá nhập mẫu ghi bằng tệ (làm tròn nửa tệ), đổi sang đồng theo tỷ giá mặc định.
    const costCny = Math.round((cost / d.settings.fxRate) * 2) / 2;
    return {
      product,
      color,
      qty,
      unit,
      price,
      per,
      cost: Math.round(costCny * d.settings.fxRate),
      costCny,
      shipCny: 0,
      actual: 0,
    };
  };
  const supplier = (name: string, phone: string, note: string) =>
    saveSupplier(d, null, { name, phone, note }).name;
  const knit = supplier("Dệt kim Kha Kiều", "+86 000 0000 001", "Thiệu Hưng, thun và cotton");
  const net = supplier("Vải lưới Trung Đại", "+86 000 0000 002", "Quảng Châu, lưới và hàng dệt thoi");
  const fleece = supplier("Nỉ Hoa Nam", "+86 000 0000 003", "Phật Sơn, nỉ các loại");
  const carrier = (name: string, phone: string, note: string) =>
    saveSupplier(d, null, { name, phone, note, kind: "shipping" });
  const road = carrier("Vận tải Bằng Tường", "+86 000 0000 101", "Đường bộ qua Hữu Nghị, 5 đến 7 ngày");
  const fast = carrier("Chuyển phát Đông Hưng", "+86 000 0000 102", "Hàng nhanh qua Móng Cái, 2 đến 3 ngày");

  const made: Order[] = [];
  /** Khách và nhà cung cấp mẫu đã có sẵn, đơn mẫu chỉ trỏ tới theo tên. */
  const ref = (list: { id: number; name: string }[], name: string) => {
    const found = list.find((x) => x.name === name);
    if (!found) throw new Error(`Dữ liệu mẫu thiếu "${name}".`);
    return { id: found.id };
  };
  const order = (s: {
    customer: string;
    days: number;
    stage: Stage;
    lines: OrderLine[];
    deposit?: number;
    labels?: number[];
    note?: string;
    supplier?: string;
    payer?: Payer;
  }) => {
    const day = ago(s.days);
    const deposit = s.deposit ?? 0;
    const o = createOrder(d, {
      customer: ref(d.customers, s.customer),
      date: day,
      stage: "new",
      lines: s.lines,
      deposit,
      depositMethod: "bank",
      note: s.note ?? "",
      labels: s.labels ?? [],
      photos: [],
      supplier: s.supplier ? ref(d.suppliers, s.supplier) : null,
      payer: s.payer ?? "shop",
      staffId: null,
      // Đơn mẫu chia lần lượt cho các chi nhánh.
      branchId: d.branches[made.length % (d.branches.length || 1)]?.id ?? null,
    });
    for (const x of STAGES.slice(1, STAGES.findIndex((x) => x.id === s.stage) + 1))
      moveOrder(d, o.id, x.id, { trusted: true });
    made.push(o);
    return o;
  };
  /** Hàng của đơn về kho; mỗi dòng của đơn một danh sách số ký. */
  const arrive = (o: Order, days: number, kgs: number[][]) =>
    receiveOrder(d, o.id, {
      date: ago(days),
      move: false,
      lines: kgs.map((list, i) => ({
        line: i,
        color: o.lines[i].color,
        hex: "#8c9490",
        lot: `D${o.no.slice(-2)}${i + 1}`,
        kgs: list,
      })),
    });
  const pay = (o: Order, days: number, amount: number, source: Payer, note: string) =>
    createPayment(d, {
      supplierId: o.supplierId!,
      orderId: o.id,
      date: ago(days),
      amount,
      source,
      method: "bank",
      note,
    });
  const told = label("Đã báo đơn");

  /** Chốt tỷ giá, cước vận chuyển, chi phí khác và rải thời điểm trong nhật ký của một đơn mẫu. */
  const settle = (o: Order) => {
    if (o.lines.some((l) => l.costCny > 0)) {
      // Đơn đã về hoặc xong thì tỷ giá là số thực trả; đơn trước đó còn tạm tính. Vài đơn lệch tỷ giá mặc định.
      const fx = d.settings.fxRate + (o.stage !== "new" && o.id % 3 === 0 ? 50 : 0);
      o.fxRate = o.stage === "new" ? 0 : fx;
      o.fxFinal = o.stage === "arrived" || o.stage === "done";
      for (const l of o.lines) if (l.costCny > 0) l.cost = Math.round(l.costCny * fx);
      if (o.stage !== "new") {
        // Mỗi mã vải một giá cước (¥ cho một ký hoặc mét): hàng nhanh đắt hơn đường bộ, vải tính mét thì cước nhỏ.
        const express = o.id % 4 === 0;
        o.carrierId = (express ? fast : road).id;
        for (const l of o.lines) {
          const step = [...l.product].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 3;
          l.shipCny = l.per === "m" ? 0.4 + step * 0.1 : 2 + step * 0.5 + (express ? 1.5 : 0);
        }
      }
      // Thuế và phí chuyển tiền khoảng 1% tiền vải, làm tròn nghìn.
      const cost = orderCost(o);
      o.otherCost = o.stage === "new" || !cost ? 0 : Math.round((cost * 0.01) / 1000) * 1000;
    }
    // Rải thời điểm trong nhật ký để không trùng nhau; đơn cũ thì đi hết các bước trong ba tuần.
    const start = new Date(`${o.date}T08:30:00`).getTime();
    const end = Math.min(Date.now(), start + 21 * 86_400_000);
    const step = (end - start) / (o.log.length + 1);
    o.log.forEach((x, i) => (x.at = new Date(start + i * step).toISOString()));
  };

  // Đơn các tháng trước, đã xong và đã trả đủ nhà cung cấp: để báo cáo doanh số, lợi nhuận có số liệu nhiều tháng.
  const past: [
    days: number,
    customer: string,
    product: string,
    color: string,
    kg: number,
    price: number,
    cost: number,
    from: string,
  ][] = [
    [128, "Cơ sở cô Thu", "CT-210", "Trắng sữa", 320, 128_000, 90_000, knit],
    [112, "May gia công Sáu Lành", "ML-150", "Trắng tuyết", 400, 71_000, 50_000, knit],
    [97, "Đồng phục An Khê", "TL-160", "Xám khói", 450, 78_000, 55_000, knit],
    [84, "Xưởng may Hoàng Lan", "CS-220", "Đen tuyền", 500, 95_000, 67_000, knit],
    [73, "Tiệm áo Mộc Miên", "RB-240", "Nâu gụ", 180, 142_000, 101_000, knit],
    [62, "Đồ bơi Biển Xanh", "LV-320", "Xanh da trời", 600, 69_000, 49_000, net],
    [50, "Cơ sở cô Thu", "CT-210", "Đen tuyền", 520, 132_000, 93_000, knit],
    [41, "May gia công Sáu Lành", "IL-180", "Vàng nghệ", 350, 96_000, 68_000, knit],
    [33, "Đồng phục An Khê", "NB-300", "Xám khói", 300, 118_000, 84_000, fleece],
  ];
  for (const [days, customer, product, color, kg, price, cost, from] of past) {
    const o = order({
      customer,
      days,
      stage: "done",
      lines: [line(product, color, kg, "kg", price, "kg", cost)],
      labels: told,
      supplier: from,
    });
    settle(o);
    pay(o, days - 8, orderCost(o)!, "shop", "Trả đủ khi hàng về");
  }

  // Đơn đi trọn đường: đặt nhà cung cấp, hàng về, xuất cho khách.
  const full = order({
    customer: "Cơ sở cô Thu",
    days: 17,
    stage: "arrived",
    lines: [line("TB-190", "Trắng sữa", 2, "roll", 134_000, "kg", 96_000)],
    deposit: 2_000_000,
    labels: told,
    supplier: knit,
  });
  arrive(full, 14, [[19.6, 19.9]]);
  pay(full, 13, 3_792_000, "shop", "Trả đủ khi hàng về");
  createOrderSlip(d, full.id, {
    customerId: full.customerId,
    date: ago(13),
    lines: slipDraftOf(d, full).map((x) => {
      const p = d.products.find((y) => y.id === x.productId)!;
      return {
        productId: p.id,
        label: `${p.code} ${p.fabric}`,
        color: x.color,
        price: x.price,
        core: d.settings.core,
        rolls: x.picked.map((id) => ({ rollId: id, kg: d.rolls.find((r) => r.id === id)!.kg })),
      };
    }),
  });

  moveOrder(d, full.id, "done", { trusted: true });

  order({
    customer: "Xưởng may Hoàng Lan",
    days: 14,
    stage: "done",
    lines: [line("NB-300", "Xám khói", 60, "kg", 118_000, "kg")],
    labels: told,
  });
  order({
    customer: "Tiệm áo Mộc Miên",
    days: 12,
    stage: "done",
    lines: [line("CT-210", "Đỏ mận", 2, "m", 62_000, "m")],
    labels: label("Cắt mẫu"),
  });

  const suede = order({
    customer: "May gia công Sáu Lành",
    days: 9,
    stage: "arrived",
    lines: [
      line("DL-420", "Đen tuyền", 6, "roll", 92_000, "kg", 68_000),
      line("DL-420", "Xám khói", 4, "roll", 92_000, "kg", 68_000),
    ],
    deposit: 15_000_000,
    labels: told,
    supplier: net,
    payer: "customer",
  });
  pay(suede, 8, 15_000_000, "customer", "Lấy tiền cọc của khách trả trước cho xưởng dệt");
  arrive(suede, 2, [
    [25.2, 24.8, 25.5, 25.1, 24.6, 25.3],
    [24.9, 25.4, 25.0, 24.7],
  ]);

  const cool = order({
    customer: "Đồng phục An Khê",
    days: 8,
    stage: "arrived",
    lines: [line("TL-165", "Xanh chàm", 3, "roll", 76_000, "kg", 54_000)],
    deposit: 5_000_000,
    labels: told,
    note: "Hàng về đủ 3 cây, đã cân và nhập kho, chờ khách lấy.",
    supplier: knit,
  });
  pay(cool, 6, 2_000_000, "shop", "Ứng trước để xưởng dệt giao hàng");
  arrive(cool, 1, [[24.1, 23.8, 24.4]]);

  order({
    customer: "Đồ bơi Biển Xanh",
    days: 6,
    stage: "gathered",
    lines: [
      line("LV-330", "Trắng tuyết", 2, "roll", 28_000, "m", 19_000),
      line("LV-335", "Trắng sữa", 1, "roll", 43_500, "m", 30_000),
    ],
    deposit: 3_000_000,
    labels: told,
    supplier: net,
  });
  order({
    customer: "Xưởng may Hoàng Lan",
    days: 5,
    stage: "gathered",
    lines: [line("CS-225", "Trắng tuyết", 2, "roll", 169_000, "kg", 121_000)],
    labels: told,
    supplier: knit,
  });
  const bamboo = order({
    customer: "Cơ sở cô Thu",
    days: 4,
    stage: "gathered",
    lines: [line("TB-200", "Trắng sữa", 10, "roll", 170_000, "kg", 124_000)],
    deposit: 10_000_000,
    labels: [...told, ...label("Gấp")],
    supplier: knit,
    payer: "customer",
  });
  pay(bamboo, 3, 10_000_000, "customer", "Chuyển tiền cọc của khách cho xưởng dệt");
  order({
    customer: "May gia công Sáu Lành",
    days: 3,
    stage: "reported",
    lines: [
      line("NB-310", "Đen tuyền", 110, "kg", 112_000, "kg", 81_000),
      line("NB-310", "Trắng tuyết", 110, "kg", 112_000, "kg", 81_000),
      line("NB-310", "Xanh chàm", 75, "kg", 115_000, "kg", 83_000),
    ],
    labels: told,
    supplier: fleece,
  });
  order({
    customer: "Tiệm áo Mộc Miên",
    days: 2,
    stage: "reported",
    lines: [
      line("CT-212", "Đỏ mận", 1, "roll", 158_000, "kg", 112_000),
      line("CT-212", "Hồng đào", 1, "roll", 158_000, "kg", 112_000),
    ],
    labels: told,
    supplier: knit,
  });
  // Mã và màu này kho đang có sẵn, không cần đặt nhà cung cấp.
  order({
    customer: "Đồng phục An Khê",
    days: 1,
    stage: "new",
    lines: [line("ML-150", "Xanh da trời", 4, "roll", 74_000, "kg")],
    labels: label("Gấp"),
    note: "Khách cần trước cuối tháng.",
  });
  order({
    customer: "Đồ bơi Biển Xanh",
    days: 0,
    stage: "new",
    lines: [line("LV-330", "Xanh cổ vịt", 300, "m", 28_000, "m", 19_000)],
    supplier: net,
  });

  for (const o of made) settle(o);

  // Cước của các đơn đã xong được trả khi hàng về; hai đơn gần nhất còn nợ cước, để công nợ vận chuyển có số liệu.
  const shipped = made.filter((o) => o.stage === "done" && o.carrierId !== null);
  for (const o of shipped.slice(0, -2)) {
    const cost = orderShipping(d, o);
    if (cost)
      createPayment(d, {
        supplierId: o.carrierId!,
        orderId: o.id,
        date: o.log.at(-1)!.at.slice(0, 10),
        amount: cost,
        source: "shop",
        method: "bank",
        note: "Trả cước khi hàng về",
      });
  }
}

/**
 * Hai mã vải mẫu chụp từ thẻ màu, để thấy mã màu chỉ có nghĩa trong từng mã vải: 01 và 05 của W101 là màu khác
 * với 01 và 05 của W102. "Xanh đậu W102-05" là tên AI đặt khi trùng tên với màu 05 của W101 mà màu khác hẳn.
 */
const CARDS: [code: string, price: number, colors: [code: string, name: string, hex: string][]][] = [
  [
    "W101",
    138_000,
    [
      ["01", "Trắng", "#eef0f3"],
      ["02", "Be", "#ece2cc"],
      ["03", "Kaki", "#8f7f69"],
      ["04", "Xám nhạt", "#aaa5a0"],
      ["05", "Xanh đậu", "#98a084"],
      ["06", "Xanh nước", "#a5c2b5"],
      ["07", "Xanh xám", "#36403a"],
      ["08", "Xám đậm", "#2b2f3b"],
      ["09", "Xanh đậm", "#04244a"],
      ["10", "Xanh tím than", "#0e1a2c"],
      ["11", "Đen tuyền", "#1d1c1f"],
      ["12", "Hồng phấn", "#cf8c90"],
    ],
  ],
  [
    "W102",
    146_000,
    [
      ["01", "Nâu đất", "#6b4a35"],
      ["02", "Đen", "#101216"],
      ["05", "Xanh đậu W102-05", "#0a5f73"],
      ["06", "Đỏ cờ", "#c8202f"],
    ],
  ],
];

/** Thêm hai mã vải của thẻ màu mẫu, vài cây tồn kho và một đơn mới đặt cả hai mã cùng màu số 05. */
export function addSampleCards(d: Data) {
  for (const [code, price, colors] of CARDS) {
    const p = saveFabric(
      d,
      null,
      {
        ...blankFabric(),
        code,
        fabric: `Vải thẻ màu ${code}`,
        width: "1m70",
        price,
        colors: colors.map(([code, name, hex]) => ({ code, name, hex })),
      },
      "Quản trị viên",
    );
    importRolls(d, {
      product: { id: p.id },
      date: ago(3),
      note: "Hàng mẫu theo thẻ màu",
      lines: p.colors.slice(0, 5).map((c, i) => ({
        color: c.name,
        hex: c.hex,
        lot: `${code}-${c.code}`,
        cost: Math.round((price * 0.7) / 1000) * 1000,
        kgs: Array.from({ length: 3 }, (_, k) => Number((20.2 + i * 0.4 + k * 0.3).toFixed(1))),
      })),
    });
  }
  const line = (product: string, color: string, qty: number, price: number): OrderLine => ({
    product,
    color,
    qty,
    unit: "roll",
    price,
    per: "kg",
    cost: 0,
    costCny: 0,
    shipCny: 0,
    actual: 0,
  });
  const customer = d.customers.find((c) => c.name === "Thời trang trẻ em Bống");
  if (!customer) throw new Error("Dữ liệu mẫu thiếu khách để lên đơn thẻ màu.");
  return createOrder(d, {
    customer: { id: customer.id },
    date: ago(0),
    stage: "new",
    lines: [
      line("W101", "Trắng", 1, 138_000),
      line("W101", "Xanh đậu", 2, 138_000),
      line("W102", "Nâu đất", 1, 146_000),
      line("W102", "Xanh đậu W102-05", 2, 146_000),
    ],
    deposit: 0,
    depositMethod: "bank",
    note: "Khách gọi màu theo số trên thẻ của từng mã vải.",
    labels: [],
    photos: [],
    supplier: null,
    payer: "shop",
    staffId: null,
    branchId: d.branches[0]?.id ?? null,
  });
}

/** Đánh mã màu 01, 02, 03... cho một vải mẫu chưa ghi mã nào, theo thứ tự trong bảng màu của vải. */
export function numberColors(p: Product) {
  if (p.colors.some((c) => c.code)) return;
  p.colors.forEach((c, i) => (c.code = String(i + 1).padStart(2, "0")));
}

const COLORS: Record<string, string> = {
  "Trắng sữa": "#f4efe3",
  "Trắng tuyết": "#fdfdfd",
  "Đen tuyền": "#1d1c1f",
  "Xám khói": "#9a9da3",
  "Đỏ mận": "#7d2136",
  "Đỏ cờ": "#c8202f",
  "Xanh chàm": "#2b3f73",
  "Xanh da trời": "#86b6da",
  "Xanh lá mạ": "#a3b84c",
  "Xanh rêu": "#4d5d38",
  "Vàng nghệ": "#dd9f2b",
  "Hồng đào": "#eda596",
  "Nâu gụ": "#5f3d2c",
  "Xanh cổ vịt": "#15626b",
};

/** Dữ liệu mẫu hư cấu, dựng bằng chính các nghiệp vụ thật nên luôn khớp sổ. */
/** Giá bán tham khảo kèm vài lần đổi giá, giá nhập tệ và nhà cung cấp, để Bảng thông tin vải có sẵn số liệu. */
function addSamplePrices(d: Data) {
  const steps: Record<string, [days: number, price: number][]> = {
    "CT-210": [[120, 128_000], [45, 132_000], [9, 135_000]],
    "ML-150": [[90, 71_000], [20, 74_000]],
    "LV-320": [[60, 69_000]],
    "TL-160": [[100, 78_000], [40, 76_000]],
    "RB-240": [[75, 142_000]],
    "CS-220": [[80, 95_000], [30, 98_000]],
    "IL-180": [[50, 96_000], [6, 97_000]],
    "NB-300": [[35, 118_000]],
    "TB-190": [[28, 134_000]],
  };
  for (const p of d.products) {
    const list = steps[p.code];
    if (!list) continue;
    // 9 giờ sáng giờ Việt Nam.
    p.prices = list.map(([days, price]) => ({
      at: `${ago(days)}T02:00:00.000Z`,
      price,
      per: "kg",
      author: "Quản trị viên",
    }));
    p.price = list.at(-1)![1];
  }
  // Giá nhập tệ mẫu: khoảng hai phần ba giá bán, làm tròn nửa tệ.
  for (const p of d.products)
    if (p.price > 0) p.costCny = Math.round(((p.price * 0.66) / d.settings.fxRate) * 2) / 2;
  // Nhà cung cấp mẫu của từng mã vải: nơi đã đặt mã đó ở đơn gần nhất.
  for (const o of d.orders)
    if (o.supplierId !== null)
      for (const l of o.lines) {
        const p = findProduct(d, l.product);
        if (p) p.supplierId = o.supplierId;
      }
}

/**
 * `sellers`: mã các tài khoản Bán hàng đang có. Truyền vào thì đơn mẫu được chia cho họ (người đầu nhiều
 * đơn nhất) để bảng xếp hạng doanh số có số liệu; không truyền thì đơn mẫu chưa giao cho ai.
 */
export function sampleData(sellers: number[] = []): Data {
  const d = emptyData();
  d.sample = true;
  seedPalette(d);
  /** Mỗi màu: [tên, số cây, số ký quanh mức này]. */
  const stock = (
    code: string,
    fabric: string,
    width: string,
    days: number,
    cost: number,
    colors: [string, number, number][],
    note = "",
  ) =>
    importRolls(d, {
      product: { code, fabric, width },
      date: ago(days),
      note,
      lines: colors.map(([color, count, base], i) => ({
        color,
        hex: COLORS[color],
        lot: `N${days}${i + 1}`,
        cost,
        kgs: Array.from({ length: count }, (_, k) =>
          Number((base + ((k * 5) % 8) * 0.3).toFixed(1)),
        ),
      })),
    }).productId;

  const cotton = stock("CT-210", "Cotton 4 chiều", "1m70", 42, 92_000, [
    ["Trắng sữa", 14, 20.4],
    ["Đen tuyền", 12, 20.9],
    ["Xanh chàm", 9, 19.8],
    ["Đỏ mận", 6, 20.2],
    ["Xanh rêu", 5, 20.6],
  ]);
  const mesh = stock(
    "ML-150",
    "Mè kim thể thao",
    "1m65",
    40,
    52_000,
    [
      ["Trắng tuyết", 16, 18.7],
      ["Xanh da trời", 10, 18.9],
      ["Đỏ cờ", 8, 19.1],
    ],
    "Lò nhuộm giao đợt 1",
  );
  const net = stock("LV-320", "Lưới vuông", "3m20", 36, 49_000, [
    ["Đỏ cờ", 11, 21.9],
    ["Xanh da trời", 7, 22.2],
  ]);
  const cool = stock("TL-160", "Thun lạnh", "1m60", 33, 54_000, [
    ["Xám khói", 13, 23.8],
    ["Trắng tuyết", 10, 23.5],
    ["Đen tuyền", 8, 24.1],
  ]);
  const rib = stock("RB-240", "Bo rib sợi lớn", "1m20", 30, 101_000, [
    ["Nâu gụ", 3, 8.4],
    ["Xám khói", 2, 8.8],
  ]);
  const pique = stock("CS-220", "Cá sấu poly", "1m75", 26, 70_000, [
    ["Xanh cổ vịt", 9, 21.6],
    ["Vàng nghệ", 7, 22.0],
    ["Đen tuyền", 12, 21.8],
  ]);
  const interlock = stock("IL-180", "Interlock", "1m80", 22, 69_000, [
    ["Vàng nghệ", 6, 25.2],
    ["Hồng đào", 4, 25.6],
  ]);
  const fleece = stock("NB-300", "Nỉ chân cua", "1m80", 21, 84_000, [
    ["Xám khói", 3, 24.8],
    ["Xanh lá mạ", 2, 24.4],
  ]);
  const jersey = stock("TB-190", "Thun bamboo", "1m70", 19, 96_000, [["Trắng sữa", 4, 19.3]]);

  const customer = (name: string, phone: string, address: string, opening = 0) =>
    saveCustomer(d, null, { name, phone, address, opening, note: "" }).id;
  const lan = customer("Xưởng may Hoàng Lan", "0900 000 001", "Quận Tân Phú", 6_500_000);
  const moc = customer("Tiệm áo Mộc Miên", "0900 000 002", "Quận 3");
  const khe = customer("Đồng phục An Khê", "0900 000 003", "Biên Hoà", 12_000_000);
  const thu = customer("Cơ sở cô Thu", "0900 000 004", "Hóc Môn");
  const lanh = customer("May gia công Sáu Lành", "0900 000 005", "Bình Chánh", 3_200_000);
  const bien = customer("Đồ bơi Biển Xanh", "0900 000 006", "Nha Trang");
  const bong = customer("Thời trang trẻ em Bống", "0900 000 007", "Thủ Đức");

  const take = (productId: number, color: string, count: number, price: number): SlipLine => {
    const p = d.products.find((x) => x.id === productId)!;
    return {
      productId,
      label: `${p.code} ${p.fabric}`,
      color,
      price,
      core: d.settings.core,
      rolls: d.rolls
        .filter((r) => r.productId === productId && r.color === color && r.slipId === null)
        .slice(0, count)
        .map((r) => ({ rollId: r.id, kg: r.kg })),
    };
  };
  const sell = (customerId: number, days: number, ...lines: SlipLine[]) =>
    createSlip(d, { customerId, date: ago(days), lines });
  const pay = (
    customerId: number,
    days: number,
    amount: number,
    method: "cash" | "bank",
    note = "",
  ) => createReceipt(d, { customerId, date: ago(days), amount, method, note });

  // Vài tháng trước đó, để biểu đồ có xu hướng. Mỗi đợt nhập bao nhiêu bán hết bấy nhiêu và
  // khách trả đủ, nên tồn kho và công nợ hiện tại không đổi.
  const history: [days: number, customerId: number, productId: number, color: string, rolls: number, price: number][] = [
    [165, moc, cotton, "Trắng sữa", 6, 126_000],
    [152, thu, jersey, "Trắng sữa", 5, 131_000],
    [138, bien, net, "Đỏ cờ", 9, 68_000],
    [127, bong, rib, "Nâu gụ", 4, 139_000],
    [112, moc, cool, "Xám khói", 10, 75_000],
    [104, thu, cotton, "Đỏ mận", 8, 132_000],
    [96, bien, pique, "Đen tuyền", 9, 96_000],
    [81, bong, interlock, "Vàng nghệ", 6, 95_000],
    [73, moc, mesh, "Trắng tuyết", 12, 70_000],
    [66, thu, fleece, "Xám khói", 7, 116_000],
    [58, bien, cotton, "Trắng sữa", 11, 128_000],
    [47, bong, cool, "Trắng tuyết", 8, 76_000],
    [42, moc, jersey, "Trắng sữa", 6, 134_000],
  ];
  for (const [days, customerId, productId, color, count, price] of history) {
    const current = d.rolls.find((r) => r.productId === productId && r.color === color)!;
    const start = d.rolls.length;
    importRolls(d, {
      date: ago(days + 3),
      note: "",
      product: { id: productId },
      lines: [
        {
          color,
          hex: "",
          lot: "",
          cost: current.cost,
          kgs: Array.from({ length: count }, (_, i) => Math.round((20 + ((i * 7) % 9) / 2) * 10) / 10),
        },
      ],
    });
    const slip = sell(customerId, days, {
      productId,
      label: take(productId, color, 0, price).label,
      color,
      price,
      core: d.settings.core,
      rolls: d.rolls.slice(start).map((r) => ({ rollId: r.id, kg: r.kg })),
    });
    pay(customerId, days - 4, slip.total, "bank");
  }

  sell(khe, 31, take(cool, "Xám khói", 8, 76_000), take(mesh, "Trắng tuyết", 6, 71_000));
  sell(lan, 27, take(cotton, "Trắng sữa", 5, 128_000), take(rib, "Nâu gụ", 1, 142_000));
  pay(khe, 24, 15_000_000, "bank", "Trả một phần phiếu tháng trước");
  sell(bien, 18, take(net, "Đỏ cờ", 6, 69_000), take(net, "Xanh da trời", 3, 69_000));
  sell(lanh, 16, take(pique, "Đen tuyền", 7, 98_000), take(interlock, "Vàng nghệ", 2, 96_000));
  pay(lan, 15, 10_000_000, "bank");
  sell(thu, 14, take(jersey, "Trắng sữa", 4, 134_000));
  const back = sell(
    moc,
    12,
    take(cotton, "Đỏ mận", 3, 135_000),
    take(mesh, "Xanh da trời", 2, 74_000),
  );
  createReturn(d, {
    customerId: moc,
    date: ago(10),
    reason: "Khách đổi ý",
    note: "Khách đặt dư",
    slipId: back.id,
    keys: ["0-1"],
    restock: true,
  });
  const flawed = sell(
    khe,
    8,
    take(cool, "Trắng tuyết", 4, 76_000),
    take(pique, "Xanh cổ vịt", 3, 98_000),
  );
  createReturn(d, {
    customerId: khe,
    date: ago(6),
    reason: "Lỗi vải",
    note: "Lỗi sợi, khách cắt bỏ",
    slipId: flawed.id,
    keys: [],
    cuts: [{ line: 0, kg: 2.5 }],
    restock: false,
  });
  pay(thu, 6, 8_000_000, "cash");
  pay(bien, 5, 13_000_000, "bank", "Chuyển khoản đợt 1");
  sell(lan, 2, take(fleece, "Xám khói", 2, 118_000), {
    productId: null,
    label: "Bo cổ dệt kim",
    color: "Đen tuyền",
    price: 155_000,
    core: 0,
    rolls: [8.4, 7.9].map((kg) => ({ rollId: null, kg })),
  });
  sell(moc, 1, take(interlock, "Hồng đào", 2, 97_000));
  addSampleOrders(d);
  addSampleCards(d);
  d.products.forEach(numberColors);
  addSampleDocs(d);
  addSamplePrices(d);
  // Hàng mẫu nhập hết vào kho đầu; rải các mã sang những kho còn lại để thấy tồn theo từng kho.
  // Cây đang giữ cho đơn thì để nguyên, vì phiếu xuất của một đơn chỉ lấy hàng từ một kho.
  if (d.warehouses.length > 1)
    for (const r of d.rolls) {
      const at = d.products.findIndex((p) => p.id === r.productId);
      if (r.slipId === null && r.orderId === null)
        r.warehouseId = d.warehouses[at % d.warehouses.length].id;
    }
  // Chia lệch có chủ ý: 0, 0, 1, 0, 1, 2 rồi lặp lại, để doanh số từng người khác nhau.
  const turns = [0, 0, 1, 0, 1, 2];
  if (sellers.length)
    d.orders.forEach((o, i) => {
      o.staffId = sellers[turns[i % turns.length] % sellers.length];
    });
  return d;
}
