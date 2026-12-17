import { createReceipt, createReturn, createSlip, importRolls, saveCustomer } from "./actions";
import { date, num, toISODate } from "./format";
import { createOrder, moveOrder, STAGES, UNIT_LABEL } from "./orders";
import type { Data, OrderLine, SlipLine, Stage } from "./types";

export const emptyData = (): Data => ({
  version: 1,
  sample: false,
  seq: { id: 3, slip: 0, receipt: 0, ret: 0, import: 0, order: 0 },
  settings: {
    shopName: "Kho vải của tôi",
    phone: "",
    address: "",
    lowRolls: 5,
    slipNote:
      "Quý khách kiểm tra màu, khổ và số ký trước khi cắt; không ráp chung vải khác mẻ nhuộm. Hàng chưa cắt, chưa giặt được đổi trả trong 10 ngày.",
  },
  products: [],
  rolls: [],
  customers: [],
  slips: [],
  receipts: [],
  returns: [],
  imports: [],
  orders: [],
  labels: [
    { id: 1, name: "Đã báo đơn", hex: "#1d5bbf" },
    { id: 2, name: "Cắt mẫu", hex: "#7c3fa6" },
    { id: 3, name: "Gấp", hex: "#b42318" },
  ],
});

const ago = (days: number) => {
  const t = new Date();
  t.setDate(t.getDate() - days);
  return toISODate(t);
};

/** Vẽ một tờ phiếu viết tay để đơn mẫu có ảnh. */
function slipPicture(customer: string, day: string, lines: OrderLine[], deposit: number) {
  const hand = `font-family="Segoe Script,Bradley Hand,Snell Roundhand,cursive" fill="#27336f"`;
  const rules = Array.from({ length: 9 }, (_, i) => `M50 ${190 + i * 42}H850`).join("");
  const rows = lines.map(
    (l, i) =>
      `<g ${hand} font-size="25"><text x="62" y="${262 + i * 42}">${l.product}</text><text x="250" y="${262 + i * 42}">${l.color}</text><text x="470" y="${262 + i * 42}">${num(l.qty)} ${UNIT_LABEL[l.unit]} x ${num(l.price)}/${l.per}</text></g>`,
  );
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600"><rect width="900" height="600" fill="#5c5f63"/><g transform="rotate(-1 450 300)"><rect x="20" y="22" width="860" height="560" fill="#e9ea84"/><g font-family="Arial,sans-serif" fill="#b8321f"><text x="50" y="84" font-size="34" font-weight="700">PHIẾU ĐẶT HÀNG</text><text x="850" y="80" font-size="20" text-anchor="end">Phiếu mẫu</text><text x="50" y="146" font-size="20">Khách hàng</text><text x="600" y="146" font-size="20">Ngày</text><g font-size="18" font-weight="700"><text x="62" y="218">Sản phẩm</text><text x="250" y="218">Màu sắc</text><text x="470" y="218">Số lượng, đơn giá</text></g></g><path d="${rules}M50 190V526M236 190V526M456 190V526M850 190V526" fill="none" stroke="#b8321f" stroke-width="1.5"/><g ${hand} font-size="28"><text x="170" y="146">${customer}</text><text x="654" y="146">${date(day)}</text><text x="470" y="${304 + lines.length * 42}">${deposit ? `Cọc: ${num(deposit)}` : "Không cọc"}</text></g>${rows.join("")}</g></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function addSampleOrders(d: Data) {
  const label = (name: string) => d.labels.filter((l) => l.name === name).map((l) => l.id);
  const line = (
    product: string,
    color: string,
    qty: number,
    unit: OrderLine["unit"],
    price: number,
    per: OrderLine["per"],
    actual = 0,
  ): OrderLine => ({ product, color, qty, unit, price, per, actual });
  const order = (
    customer: string,
    days: number,
    stage: Stage,
    lines: OrderLine[],
    deposit: number,
    labels: number[] = [],
    note = "",
    photo = true,
  ) => {
    const day = ago(days);
    const o = createOrder(d, {
      customer,
      date: day,
      stage: "new",
      lines,
      deposit,
      note,
      labels,
      photos: photo ? [slipPicture(customer, day, lines, deposit)] : [],
    });
    for (const s of STAGES.slice(1, STAGES.findIndex((x) => x.id === stage) + 1))
      moveOrder(d, o.id, s.id);
    // Rải thời điểm trong nhật ký để không trùng nhau.
    const start = new Date(`${day}T08:30:00`).getTime();
    const step = (Date.now() - start) / (o.log.length + 1);
    o.log.forEach((x, i) => (x.at = new Date(start + i * step).toISOString()));
  };
  const told = label("Đã báo đơn");

  order(
    "Cô Thu",
    17,
    "done",
    [line("TB-190", "Trắng sữa", 2, "roll", 134_000, "kg", 39.2)],
    2_000_000,
    told,
  );
  order("Hoàng Lan", 14, "done", [line("NB-300", "Xám khói", 60, "kg", 118_000, "kg")], 0, told);
  order(
    "Mộc Miên",
    12,
    "done",
    [line("CT-210", "Đỏ mận", 2, "m", 62_000, "m")],
    0,
    label("Cắt mẫu"),
  );
  order(
    "Sáu Lành",
    9,
    "arrived",
    [
      line("DL-420", "Đen", 2000, "m", 46_000, "m"),
      line("DL-420", "Ghi 28#", 1000, "m", 46_000, "m"),
    ],
    30_000_000,
    told,
  );
  order(
    "An Khê",
    8,
    "arrived",
    [line("TL-165", "Xanh đậm 08#", 3, "roll", 76_000, "kg")],
    5_000_000,
    told,
    "Hàng về đủ 3 cây, chờ cân lại để báo tiền.",
  );
  order(
    "Biển Xanh",
    6,
    "gathered",
    [
      line("LV-330", "Trắng 51#", 2, "roll", 28_000, "m"),
      line("LV-335", "Trắng", 1, "roll", 43_500, "m"),
    ],
    3_000_000,
    told,
  );
  order(
    "Hoàng Lan",
    5,
    "gathered",
    [line("CS-225", "Trắng tinh 03#", 2, "roll", 169_000, "kg")],
    0,
    told,
  );
  order(
    "Cô Thu",
    4,
    "gathered",
    [line("TB-200", "Trắng 03#", 10, "roll", 170_000, "kg")],
    10_000_000,
    [...told, ...label("Gấp")],
  );
  order(
    "Sáu Lành",
    3,
    "reported",
    [
      line("NB-310", "Đen 1#", 110, "kg", 112_000, "kg"),
      line("NB-310", "Trắng 2#", 110, "kg", 112_000, "kg"),
      line("NB-310", "Xanh than 56#", 75, "kg", 115_000, "kg"),
    ],
    0,
    told,
  );
  order(
    "Mộc Miên",
    2,
    "reported",
    [
      line("CT-212", "121#", 1, "roll", 158_000, "kg"),
      line("CT-212", "126#", 1, "roll", 158_000, "kg"),
    ],
    0,
    told,
  );
  order(
    "An Khê",
    1,
    "new",
    [line("ML-155", "Vàng chanh", 4, "roll", 74_000, "kg")],
    0,
    label("Gấp"),
    "Khách cần trước cuối tháng.",
  );
  order(
    "Biển Xanh",
    0,
    "new",
    [line("LV-330", "Xanh ngọc", 300, "m", 28_000, "m")],
    0,
    [],
    "",
    false,
  );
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
export function sampleData(): Data {
  const d = emptyData();
  d.sample = true;
  /** Mỗi màu: [tên, số cây, số ký quanh mức này]. */
  const stock = (
    code: string,
    fabric: string,
    width: string,
    days: number,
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
        kgs: Array.from({ length: count }, (_, k) =>
          Number((base + ((k * 5) % 8) * 0.3).toFixed(1)),
        ),
      })),
    }).productId;

  const cotton = stock("CT-210", "Cotton 4 chiều", "1m70", 42, [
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
    [
      ["Trắng tuyết", 16, 18.7],
      ["Xanh da trời", 10, 18.9],
      ["Đỏ cờ", 8, 19.1],
    ],
    "Lò nhuộm giao đợt 1",
  );
  const net = stock("LV-320", "Lưới vuông", "3m20", 36, [
    ["Đỏ cờ", 11, 21.9],
    ["Xanh da trời", 7, 22.2],
  ]);
  const cool = stock("TL-160", "Thun lạnh", "1m60", 33, [
    ["Xám khói", 13, 23.8],
    ["Trắng tuyết", 10, 23.5],
    ["Đen tuyền", 8, 24.1],
  ]);
  const rib = stock("RB-240", "Bo rib sợi lớn", "1m20", 30, [
    ["Nâu gụ", 3, 8.4],
    ["Xám khói", 2, 8.8],
  ]);
  const pique = stock("CS-220", "Cá sấu poly", "1m75", 26, [
    ["Xanh cổ vịt", 9, 21.6],
    ["Vàng nghệ", 7, 22.0],
    ["Đen tuyền", 12, 21.8],
  ]);
  const interlock = stock("IL-180", "Interlock", "1m80", 22, [
    ["Vàng nghệ", 6, 25.2],
    ["Hồng đào", 4, 25.6],
  ]);
  const fleece = stock("NB-300", "Nỉ chân cua", "1m80", 21, [
    ["Xám khói", 3, 24.8],
    ["Xanh lá mạ", 2, 24.4],
  ]);
  const jersey = stock("TB-190", "Thun bamboo", "1m70", 19, [["Trắng sữa", 4, 19.3]]);

  const customer = (name: string, phone: string, address: string, opening = 0) =>
    saveCustomer(d, null, { name, phone, address, opening, note: "" }).id;
  const lan = customer("Xưởng may Hoàng Lan", "0900 000 001", "Quận Tân Phú", 6_500_000);
  const moc = customer("Tiệm áo Mộc Miên", "0900 000 002", "Quận 3");
  const khe = customer("Đồng phục An Khê", "0900 000 003", "Biên Hoà", 12_000_000);
  const thu = customer("Cơ sở cô Thu", "0900 000 004", "Hóc Môn");
  const lanh = customer("May gia công Sáu Lành", "0900 000 005", "Bình Chánh", 3_200_000);
  const bien = customer("Đồ bơi Biển Xanh", "0900 000 006", "Nha Trang");
  customer("Thời trang trẻ em Bống", "0900 000 007", "Thủ Đức");

  const take = (productId: number, color: string, count: number, price: number): SlipLine => {
    const p = d.products.find((x) => x.id === productId)!;
    return {
      productId,
      label: `${p.code} ${p.fabric}`,
      color,
      price,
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
    note: "Lỗi sợi, khách cắt bỏ",
    slipId: flawed.id,
    line: 0,
    kg: 2.5,
  });
  pay(thu, 6, 8_000_000, "cash");
  pay(bien, 5, 13_000_000, "bank", "Chuyển khoản đợt 1");
  sell(lan, 2, take(fleece, "Xám khói", 2, 118_000), {
    productId: null,
    label: "Bo cổ dệt kim",
    color: "Đen tuyền",
    price: 155_000,
    rolls: [8.4, 7.9].map((kg) => ({ rollId: null, kg })),
  });
  sell(moc, 1, take(interlock, "Hồng đào", 2, 97_000));
  addSampleOrders(d);
  return d;
}
