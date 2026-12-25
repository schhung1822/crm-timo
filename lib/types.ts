export type Color = { name: string; hex: string };

/**
 * Màu trong danh sách dùng chung. Mọi nơi chọn màu (lên đơn, nhập kho, nhận hàng) chỉ được chọn từ đây
 * để mỗi màu chỉ có một tên. Cây, phiếu và đơn lưu theo tên màu này.
 */
export type PaletteColor = {
  id: number;
  /** Mã màu hiển thị là #code, ví dụ #1 */
  code: number;
  name: string;
  /** Màu hiển thị, dạng #rrggbb */
  hex: string;
};

/**
 * Một mã vải, cũng là một dòng của Bảng thông tin vải (mục Tài liệu). `colors` là bảng màu của vải,
 * tên màu lấy từ danh sách màu dùng chung.
 */
/** Một lần đặt hoặc đổi giá bán tham khảo của mã vải. */
export type PriceChange = {
  /** Thời điểm đổi, ISO có giờ */
  at: string;
  /** Giá mới; 0 = bỏ giá */
  price: number;
  per: "kg" | "m";
  /** Tên hiển thị của người đổi lúc đó; rỗng khi không rõ */
  author: string;
};

export type Product = {
  id: number;
  code: string;
  fabric: string;
  width: string;
  /** Thành phần sợi, ví dụ "95% cotton, 5% spandex" */
  composition: string;
  /** Định lượng, ví dụ "180 gsm" */
  weight: string;
  /** Giá bán tham khảo mỗi ký hoặc mét (`per`); 0 = chưa có */
  price: number;
  per: "kg" | "m";
  /**
   * Giá nhập bằng tệ (¥) cho mỗi ký hoặc mét, cùng cách tính với giá bán (`per`); 0 = chưa ghi.
   * Chỉ quản lý và kế toán được xem (`seesFabricCost`): vai trò khác luôn nhận về 0.
   */
  costCny: number;
  /**
   * Nhà cung cấp thường nhập mã vải này; null = chưa chọn. Cũng chỉ quản lý và kế toán được xem
   * (`seesFabricCost`): vai trò khác luôn nhận về null.
   */
  supplierId: number | null;
  /** Lịch sử giá bán tham khảo, lần cũ trước, lần mới sau; lần cuối khớp với `price` và `per` */
  prices: PriceChange[];
  note: string;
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
  /** Giá nhập bằng tiền Việt, cùng đơn vị với giá bán; 0 = chưa có. Có `costCny` thì bằng `costCny` × tỷ giá của đơn */
  cost: number;
  /** Giá nhập bằng tệ (¥) cho mỗi ký hoặc mét; 0 = chưa ghi bằng tệ */
  costCny: number;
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
  /** Tỷ giá đồng/¥ đã chốt cho đơn; 0 = chưa chốt, lãi tạm tính theo tỷ giá mặc định ở Cài đặt */
  fxRate: number;
  /** Tỷ giá là số thực trả cho nhà cung cấp, không còn là tạm tính */
  fxFinal: boolean;
  /** Chi phí khác của đơn bằng đồng (vận chuyển, thuế…), tính vào giá vốn nhưng không nợ nhà cung cấp */
  otherCost: number;
  /** Tiền cọc; luôn có một phiếu thu cùng số tiền trong công nợ của khách */
  deposit: number;
  note: string;
  labels: number[];
  /** Mã ảnh trong kho ảnh của trình duyệt, hoặc data URI với ảnh mẫu */
  photos: string[];
  /** Tài khoản phụ trách đơn (mặc định là người lên đơn); null = chưa giao cho ai */
  staffId: number | null;
  /** Nhật ký: mỗi mục là một lần đổi trạng thái, một ghi chú, hoặc ảnh xác minh của một chặng */
  log: {
    at: string;
    stage?: Stage;
    text?: string;
    proof?: Stage;
    photos?: string[];
    /** Tài khoản đã ghi ghi chú này */
    authorId?: number;
    /** Những tài khoản được nhắc tới (gõ @) trong ghi chú; họ nhận thông báo */
    mentions?: number[];
  }[];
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
  /** Tỷ giá mặc định đồng/¥ để tính lãi tạm tính khi đơn chưa chốt tỷ giá */
  fxRate: number;
  /** Lời dặn in cuối phiếu xuất và phiếu trả */
  slipNote: string;
  /** Dòng giới thiệu in dưới tên cơ sở ở đầu phiếu, mỗi dòng một ý */
  tagline: string;
  /** Cơ sở 2, nếu có */
  address2: string;
  phone2: string;
  /** Mã ảnh logo in trên phiếu; rỗng = dùng logo TIMO có sẵn */
  logo: string;
  /** Tài khoản nhận tiền để in mã QR chuyển khoản; thiếu một trong hai thì không in */
  bankBin: string;
  bankAccount: string;
  bankHolder: string;
};

export type Role = "owner" | "accountant" | "warehouse" | "sales";

/**
 * Một tài liệu. Dạng "file" là tệp tải lên: nội dung nằm ở kho tệp, `fileId` trỏ tới.
 * Dạng "text" soạn và sửa ngay trên web: nội dung là HTML trong `body`, các trường của tệp để trống.
 */
export type Doc = {
  id: number;
  kind: "file" | "text";
  name: string;
  note: string;
  /** Nội dung tài liệu soạn trên web (HTML đã lọc); rỗng với tệp tải lên */
  body: string;
  fileName: string;
  type: string;
  size: number;
  fileId: string;
  /** Tài liệu chung: vai trò nào cũng đọc được */
  shared: boolean;
  /** Vai trò được đọc khi không phải tài liệu chung, ngoài chủ xưởng */
  roles: Role[];
  /** Tài khoản đã tạo tài liệu: cùng chủ xưởng toàn quyền với nó. null = tài liệu có từ trước, chỉ chủ xưởng quản lý */
  authorId: number | null;
  /** Tài khoản được đọc thêm, ngoài các vai trò ở `roles` */
  viewers: number[];
  /** Vai trò được sửa nội dung (đã gồm quyền đọc) */
  editRoles: Role[];
  /** Tài khoản được sửa nội dung (đã gồm quyền đọc) */
  editors: number[];
  /** Ngày tải lên; với tài liệu soạn trên web là ngày sửa gần nhất */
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
  /** Danh sách màu dùng chung */
  palette: PaletteColor[];
  suppliers: Supplier[];
  payments: Payment[];
};
