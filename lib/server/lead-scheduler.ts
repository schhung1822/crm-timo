import { runDueScan } from "./lead-scan";

/**
 * Hẹn giờ quét lead ngay trong tiến trình máy chủ: mỗi phút xem đã tới mốc quét chưa (theo Cài đặt quét).
 * Chạy được với "next dev" và "next start" trên một máy chạy liên tục. Nếu triển khai lên nền tảng không giữ
 * tiến trình (serverless), hãy dùng dịch vụ cron gọi POST /api/leads/scan kèm LEAD_CRON_SECRET.
 *
 * Nhiều tiến trình cùng chạy cũng không quét trùng: việc giữ chỗ một lượt quét được khoá trong cơ sở dữ liệu.
 */

const g = globalThis as unknown as {
  __timoLeadTimer?: ReturnType<typeof setInterval>;
  __timoLeadBusy?: boolean;
  __timoLeadLog?: string;
};

async function tick() {
  if (g.__timoLeadBusy) return;
  g.__timoLeadBusy = true;
  try {
    await runDueScan();
    g.__timoLeadLog = "";
  } catch (e) {
    // Chưa chạy migration (thiếu bảng) hay cơ sở dữ liệu đang tắt: im lặng chờ, chỉ ghi một lần cho mỗi loại lỗi.
    const code = (e as { code?: string })?.code ?? "";
    const message = e instanceof Error ? e.message : String(e);
    if (code !== "42P01" && message !== g.__timoLeadLog) {
      g.__timoLeadLog = message;
      console.error(`[lead] Chưa quét được theo lịch: ${message}`);
    }
  } finally {
    g.__timoLeadBusy = false;
  }
}

export function startLeadScheduler() {
  if (g.__timoLeadTimer || !process.env.DATABASE_URL) return;
  g.__timoLeadTimer = setInterval(tick, 60_000);
  // Bộ hẹn giờ không giữ tiến trình sống khi máy chủ muốn tắt.
  g.__timoLeadTimer.unref?.();
}
