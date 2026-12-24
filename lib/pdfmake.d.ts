/** Phần của pdfmake mà lib/pdf.ts dùng tới; bản 0.3 của thư viện không kèm khai báo kiểu. */
declare module "pdfmake/build/pdfmake" {
  type FontFiles = Record<"normal" | "bold" | "italics" | "bolditalics", string>;
  const pdfMake: {
    setFonts(fonts: Record<string, FontFiles>): void;
    /** Tệp tải qua mạng (phông chữ) được giữ lại cho các lần tạo sau. */
    setUrlResourceCaching(enabled: boolean): void;
    setUrlAccessPolicy(allow: (url: string) => boolean): void;
    createPdf(definition: object): { getBlob(): Promise<Blob> };
  };
  export default pdfMake;
}
