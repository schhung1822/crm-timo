export type Color = { name: string; hex: string };

export type Product = {
  id: number;
  code: string;
  fabric: string;
  width: string;
  colors: Color[];
  /** Mã ảnh chi tiết trong kho ảnh */
  photos: string[];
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
  /** Đơn đặt hàng đang giữ cây này; null = hàng bán tự do */
  orderId: number | null;
  /** Giá nhập mỗi ký; 0 = chưa biết */
  cost: number;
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
  /** Số ký lõi trừ ở mỗi cây trước khi tính tiền */
  core: number;
  rolls: { rollId: number | null; kg: number }[];
};

export type Slip = {
  id: number;
  no: string;
  customerId: number;
  date: string;
  lines: SlipLine[];
  total: number;
  /** Đơn đặt hàng mà phiếu này giao, nếu có */
  orderId: number | null;
};

export type Receipt = {
  id: number;
  no: string;
  customerId: number;
  date: string;
  amount: number;
  method: "cash" | "bank";
  note: string;
  /** Khác null khi đây là tiền cọc của một đơn đặt hàng */
  orderId: number | null;
};

export type Supplier = { id: number; name: string; phone: string; note: string };

/** Ai bỏ tiền trả nhà cung cấp */
export type Payer = "shop" | "customer";

/** Một lần trả tiền vải cho nhà cung cấp. */
export type Payment = {
  id: number;
  no: string;
  supplierId: number;
  orderId: number | null;
  date: string;
  amount: number;
  source: Payer;
  method: Receipt["method"];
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
  /** Giá nhập từ nhà cung cấp, cùng đơn vị với giá bán; 0 = chưa có */
  cost: number;
  /** Đơn giá tính theo ký hay theo mét */
  per: "kg" | "m";
  /** Số ký hoặc mét thực về, cần khi đặt theo cây mà tính tiền theo ký/mét. 0 = chưa có */
  actual: number;
};

export type Order = {
  id: number;
  no: string;
  /** Tên khách lúc lưu đơn, khớp với `customerId` */
  customer: string;
  customerId: number;
  /** null = lấy hàng có sẵn trong kho, không đặt nhà cung cấp */
  supplierId: number | null;
  /** Dự kiến ai trả tiền vải cho nhà cung cấp */
  payer: Payer;
  date: string;
  stage: Stage;
  lines: OrderLine[];
  /** Tiền cọc; luôn có một phiếu thu cùng số tiền trong công nợ của khách */
  deposit: number;
  note: string;
  labels: number[];
  /** Mã ảnh trong kho ảnh của trình duyệt, hoặc data URI với ảnh mẫu */
  photos: string[];
  /** Tài khoản phụ trách đơn (mặc định là người lên đơn); null = chưa giao cho ai */
  staffId: number | null;
  /** Nhật ký: mỗi mục là một lần đổi trạng thái, một ghi chú, hoặc ảnh xác minh của một chặng */
  log: { at: string; stage?: Stage; text?: string; proof?: Stage; photos?: string[] }[];
};

export type Label = { id: number; name: string; hex: string };

export type Settings = {
  shopName: string;
  phone: string;
  address: string;
  /** Còn từ ngần này cây trở xuống thì báo sắp hết */
  lowRolls: number;
  /** Số ký lõi chọn sẵn cho mỗi dòng phiếu xuất */
  core: number;
  /** Lời dặn in cuối phiếu xuất và phiếu trả */
  slipNote: string;
};

export type Role = "owner" | "accountant" | "warehouse" | "sales";

/** Một tệp tài liệu; nội dung tệp nằm ở kho tệp, `fileId` trỏ tới. */
export type Doc = {
  id: number;
  name: string;
  note: string;
  fileName: string;
  type: string;
  size: number;
  fileId: string;
  /** Tài liệu chung: vai trò nào cũng đọc được */
  shared: boolean;
  /** Vai trò được đọc khi không phải tài liệu chung, ngoài chủ xưởng */
  roles: Role[];
  date: string;
};

export type Data = {
  version: 1;
  sample: boolean;
  seq: {
    id: number;
    slip: number;
    receipt: number;
    ret: number;
    import: number;
    order: number;
    payment: number;
  };
  settings: Settings;
  /** Vai trò đang dùng máy này */
  role: Role;
  docs: Doc[];
  products: Product[];
  rolls: Roll[];
  customers: Customer[];
  slips: Slip[];
  receipts: Receipt[];
  returns: Return[];
  imports: Import[];
  orders: Order[];
  labels: Label[];
  suppliers: Supplier[];
  payments: Payment[];
};
