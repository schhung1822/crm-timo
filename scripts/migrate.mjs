// Chạy các tệp db/migrations/*.sql chưa chạy, theo thứ tự tên. Dùng: npm run db:migrate
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import nextEnv from "@next/env";
import pg from "pg";

nextEnv.loadEnvConfig(process.cwd());

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Thiếu DATABASE_URL. Sao chép .env.example thành .env rồi chạy lại.");
  process.exit(1);
}

const dir = join(process.cwd(), "db", "migrations");
const files = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort();

const client = new pg.Client({ connectionString: url });
try {
  await client.connect();
} catch (e) {
  console.error(`Không nối được cơ sở dữ liệu (${e.message}). Đã chạy "npm run db:up" chưa?`);
  process.exit(1);
}

try {
  // Khoá để hai lệnh migrate chạy cùng lúc không đạp lên nhau.
  await client.query("SELECT pg_advisory_lock(727401)");
  await client.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const done = new Set((await client.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
  let ran = 0;
  for (const file of files) {
    if (done.has(file)) continue;
    try {
      await client.query("BEGIN");
      await client.query(readFileSync(join(dir, file), "utf8"));
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw new Error(`${file}: ${e.message}`);
    }
    console.log(`Đã chạy ${file}`);
    ran++;
  }
  console.log(ran ? `Xong, ${ran} tệp migration.` : "Cơ sở dữ liệu đã ở bản mới nhất.");
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
