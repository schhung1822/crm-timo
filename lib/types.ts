/**
 * Một màu trong bảng màu của một mã vải. `code` là mã màu riêng của vải đó, thường là số in trên thẻ màu của
 * nhà cung cấp (vd. "05"); chưa ghi thì rỗng, null hoặc không có. Trong một mã vải, mã này không trùng nhau.
 */
export type Color = { name: string; hex: string; code?: string | null };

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

/** Chi nhánh bán hàng (Hà Nội, Sài Gòn...). Mỗi đơn đặt hàng thuộc một chi nhánh. */
export type Branch = { id: number; name: string };

/** Một kho chứa vải. Nhập kho, xuất kho và tồn kho đều tính riêng theo từng kho. */
export type Warehouse = {
  id: number;
  name: string;
  /** Chi nhánh quản lý kho này; null = kho dùng chung, không gắn chi nhánh nào */
  branchId: number | null;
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
  /**
   * Kho đang chứa cây này; cây đã xuất thì là kho đã xuất nó đi (khách trả lại thì về kho chọn trên phiếu trả).
   * null = chưa ghi kho, tính là của kho đầu danh sách (xem `rollWarehouse` trong lib/places.ts).
   */
  warehouseId: number | null;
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
  /** Kho xuất hàng của phiếu: mọi cây lấy trong kho của phiếu đều ở kho này. null = chưa ghi kho */
  warehouseId: number | null;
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

/**
 * Loại bên mà xưởng phải trả tiền: "fabric" là nhà cung cấp vải, "shipping" là đơn vị vận chuyển hàng về.
 * Hai loại nằm chung một danh sách (`Data.suppliers`) và dùng chung phiếu chi (`Payment`), nhưng công nợ
 * theo dõi riêng: tiền vải theo `Order.supplierId`, cước vận chuyển theo `Order.carrierId`.
 */
export type PartyKind = "fabric" | "shipping";

export type Supplier = { id: number; name: string; phone: string; note: string; kind: PartyKind };

/** Ai bỏ tiền trả nhà cung cấp */
export type Payer = "shop" | "customer";

/** Một lần trả tiền cho nhà cung cấp vải (tiền vải) hoặc cho đơn vị vận chuyển (cước). */
export type Payment = {
  id: number;
  no: string;
  /** Bên nhận tiền: nhà cung cấp vải hoặc đơn vị vận chuyển */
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
  /** Cây trong kho nhận lại phần hàng này: chính cây đã bán, hoặc cây lẻ mới với phần cắt trả; null = không nhập kho */
  rollId: number | null;
};

export type Return = {
  id: number;
  no: string;
  customerId: number;
  date: string;
  slipId: number | null;
  items: ReturnItem[];
  amount: number;
  /** Có hàng được đưa về tồn kho; từng món thì xem `ReturnItem.rollId` */
  restocked: boolean;
  /** Lý do chọn trong danh sách (xem `RETURN_REASONS`); rỗng với phiếu ghi trước khi có mục này */
  reason: string;
  /** Kho nhận lại hàng; null = không nhập kho, hoặc chưa ghi kho */
  warehouseId: number | null;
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
  /** Kho nhận lô hàng này; null = chưa ghi kho */
  warehouseId: number | null;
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
  /**
   * Cước vận chuyển bằng tệ (¥) cho mỗi ký hoặc mét, cùng đơn vị với giá nhập; 0 = chưa ghi. Cước ghi theo
   * mã vải: các dòng cùng mã (khác màu) của một đơn mang cùng một giá cước. Quy ra đồng theo tỷ giá của đơn.
   */
  shipCny: number;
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
  /** Đơn vị vận chuyển chở hàng của đơn (một `Supplier` loại "shipping"); null = chưa chọn, đơn không có cước */
  carrierId: number | null;
  /** Chi phí khác của đơn bằng đồng (thuế, phí chuyển tiền…), tính vào giá vốn nhưng không ghi nợ cho bên nào */
  otherCost: number;
  /** Tiền cọc; luôn có một phiếu thu cùng số tiền trong công nợ của khách */
  deposit: number;
  note: string;
  labels: number[];
  /** Mã ảnh trong kho ảnh của trình duyệt, hoặc data URI với ảnh mẫu */
  photos: string[];
  /** Tài khoản phụ trách đơn (mặc định là người lên đơn); null = chưa giao cho ai */
  staffId: number | null;
  /** Chi nhánh nhận đơn; null = chưa ghi, tính là của chi nhánh đầu danh sách (xem `orderBranch`) */
  branchId: number | null;
  /**
   * Đơn gốc mà đơn này được tách ra (xem `splitOrder` trong lib/orders.ts): hàng về trước tách thành đơn riêng để
   * khách thanh toán trước. null = đơn thường, hoặc chính là đơn gốc.
   */
  splitFrom: number | null;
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
  /** Nhà cung cấp vải và đơn vị vận chuyển, phân biệt bằng `kind` */
  suppliers: Supplier[];
  payments: Payment[];
  /** Các chi nhánh bán hàng, quản lý ở Cài đặt */
  branches: Branch[];
  /** Các kho chứa vải, quản lý ở Cài đặt */
  warehouses: Warehouse[];
};
