/** Chạy một lần khi máy chủ Next khởi động: bật bộ hẹn giờ quét lead (xem lib/server/lead-scheduler.ts). */
export async function register() {
  // Chỉ chạy trong máy chủ Node thật, không chạy lúc build và không chạy ở môi trường edge.
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build")
    return;
  const { startLeadScheduler } = await import("./lib/server/lead-scheduler");
  startLeadScheduler();
}
