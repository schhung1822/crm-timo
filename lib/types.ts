export type Color = { name: string; hex: string };

export type Product = {
  id: number;
  code: string;
  fabric: string;
  width: string;
  colors: Color[];
};

/** Một cây vải. `slipId = null` nghĩa là cây còn trong kho. */
export type Roll = {
  id: number;
  productId: number;
  color: string;
  kg: number;
  lot: string;
  date: string;
  slipId: number | null;
};

export type Customer = {
  id: number;
  name: string;
  phone: string;
  address: string;
  note: string;
  opening: number;
};

export type SlipLine = {
  /** null = hàng giao thẳng, không qua kho */
  productId: number | null;
  label: string;
  color: string;
  price: number;
  rolls: { rollId: number | null; kg: number }[];
};

export type Slip = {
  id: number;
  no: string;
  customerId: number;
  date: string;
  lines: SlipLine[];
  total: number;
};

export type Receipt = {
  id: number;
  no: string;
  customerId: number;
  date: string;
  amount: number;
  method: "cash" | "bank";
  note: string;
};

export type ReturnItem = {
  /** Vị trí dòng và cây trong phiếu xuất gốc; roll = null là cắt trả ký lẻ */
  line: number;
  roll: number | null;
  label: string;
  color: string;
  kg: number;
  price: number;
};

export type Return = {
  id: number;
  no: string;
  customerId: number;
  date: string;
  slipId: number | null;
  items: ReturnItem[];
  amount: number;
  restocked: boolean;
  note: string;
};

export type Import = {
  id: number;
  no: string;
  productId: number;
  date: string;
  rolls: number;
  kg: number;
  note: string;
};

/** Các chặng của một đơn đặt hàng, xếp theo thứ tự trên bảng. */
export type Stage = "new" | "reported" | "gathered" | "arrived" | "done";
export type Unit = "roll" | "kg" | "m";

export type OrderLine = {
  product: string;
  color: string;
  qty: number;
  unit: Unit;
  price: number;
  /** Đơn giá tính theo ký hay theo mét */
  per: "kg" | "m";
  /** Số ký hoặc mét thực về, cần khi đặt theo cây mà tính tiền theo ký/mét. 0 = chưa có */
  actual: number;
};

export type Order = {
  id: number;
  no: string;
  customer: string;
  date: string;
  stage: Stage;
  lines: OrderLine[];
  deposit: number;
  note: string;
  labels: number[];
  /** Mã ảnh trong kho ảnh của trình duyệt, hoặc data URI với ảnh mẫu */
  photos: string[];
  /** Nhật ký: mỗi mục là một lần đổi trạng thái hoặc một ghi chú */
  log: { at: string; stage?: Stage; text?: string }[];
};

export type Label = { id: number; name: string; hex: string };

export type Settings = {
  shopName: string;
  phone: string;
  address: string;
  /** Còn từ ngần này cây trở xuống thì báo sắp hết */
  lowRolls: number;
  /** Lời dặn in cuối phiếu xuất và phiếu trả */
  slipNote: string;
};

export type Data = {
  version: 1;
  sample: boolean;
  seq: { id: number; slip: number; receipt: number; ret: number; import: number; order: number };
  settings: Settings;
  products: Product[];
  rolls: Roll[];
  customers: Customer[];
  slips: Slip[];
  receipts: Receipt[];
  returns: Return[];
  imports: Import[];
  orders: Order[];
  labels: Label[];
};
