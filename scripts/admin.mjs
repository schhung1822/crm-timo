// Quản lý tài khoản từ dòng lệnh, dùng để tạo chủ xưởng đầu tiên hoặc lấy lại quyền khi quên mật khẩu.
//   npm run admin:init                                  tạo chủ xưởng đầu tiên từ ADMIN_USERNAME/ADMIN_PASSWORD trong .env (chỉ khi chưa có ai)
//   npm run admin:create -- <tên> [--role owner|accountant|warehouse|sales] [--name "Họ tên"] [--password "..."]
//   npm run admin:reset  -- <tên> [--password "..."]    đặt lại mật khẩu, đăng xuất mọi thiết bị, mở khoá đăng nhập
//   npm run admin:list                                  liệt kê tài khoản
// Không có --password thì sinh mật khẩu ngẫu nhiên và in ra một lần duy nhất. Mật khẩu đặt qua đây luôn buộc đổi ở lần đăng nhập đầu.
import nextEnv from "@next/env";
import pg from "pg";
import {
  generatePassword,
  hashPassword,
  normalizeUsername,
  passwordProblem,
  usernameProblem,
} from "../lib/server/password.ts";

nextEnv.loadEnvConfig(process.cwd());

const ROLES = ["owner", "accountant", "warehouse", "sales"];
const [command, ...rest] = process.argv.slice(2);

function parse(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--")) flags[args[i].slice(2)] = args[++i];
    else positional.push(args[i]);
  }
  return { positional, flags };
}

function die(message, code = 1) {
  console.error(message);
  process.exit(code);
}

const url = process.env.DATABASE_URL;
if (!url) die("Thiếu DATABASE_URL. Sao chép .env.example thành .env rồi chạy lại.");

const db = new pg.Client({ connectionString: url });
try {
  await db.connect();
} catch (e) {
  die(`Không nối được cơ sở dữ liệu (${e.message}). Đã chạy "npm run db:up" chưa?`);
}

async function createUser({ username, displayName, role, password }) {
  const problem = usernameProblem(username) ?? passwordProblem(password, username);
  if (problem) die(problem);
  if (!ROLES.includes(role)) die(`Vai trò phải là một trong: ${ROLES.join(", ")}.`);
  try {
    await db.query(
      `INSERT INTO users (username, display_name, role, password_hash, must_change_password)
       VALUES ($1, $2, $3, $4, true)`,
      [username, displayName, role, await hashPassword(password)],
    );
  } catch (e) {
    if (e.code === "23505") die(`Tên đăng nhập "${username}" đã có.`);
    if (e.code === "42P01") die('Chưa có bảng tài khoản. Hãy chạy "npm run db:migrate" trước.');
    throw e;
  }
}

try {
  const { positional, flags } = parse(rest);
  switch (command) {
    case "init": {
      const { rows } = await db.query("SELECT count(*)::int AS n FROM users").catch((e) => {
        if (e.code === "42P01") die('Chưa có bảng tài khoản. Hãy chạy "npm run db:migrate" trước.');
        throw e;
      });
      if (rows[0].n > 0) {
        console.log("Đã có tài khoản, bỏ qua việc tạo chủ xưởng đầu tiên.");
        break;
      }
      const username = normalizeUsername(process.env.ADMIN_USERNAME ?? "");
      const password = process.env.ADMIN_PASSWORD ?? "";
      if (!username || !password) {
        console.log(
          'Chưa có tài khoản nào. Đặt ADMIN_USERNAME và ADMIN_PASSWORD trong .env rồi chạy lại "npm run admin:init",\n' +
            'hoặc chạy: npm run admin:create -- <tên đăng nhập> --role owner',
        );
        break;
      }
      await createUser({
        username,
        displayName: process.env.ADMIN_NAME?.trim() || "Quản trị viên",
        role: "owner",
        password,
      });
      console.log(`Đã tạo chủ xưởng "${username}". Lần đăng nhập đầu sẽ phải đổi mật khẩu.`);
      break;
    }
    case "create": {
      const username = normalizeUsername(positional[0] ?? "");
      if (!username) die("Dùng: npm run admin:create -- <tên đăng nhập> [--role ...] [--name ...] [--password ...]");
      const password = flags.password ?? generatePassword();
      await createUser({
        username,
        displayName: flags.name?.trim() || username,
        role: flags.role ?? "sales",
        password,
      });
      console.log(`Đã tạo tài khoản "${username}" (${flags.role ?? "sales"}).`);
      if (!flags.password) console.log(`Mật khẩu tạm: ${password}  (đổi ngay ở lần đăng nhập đầu, và chỉ hiện một lần này)`);
      break;
    }
    case "reset": {
      const username = normalizeUsername(positional[0] ?? "");
      if (!username) die("Dùng: npm run admin:reset -- <tên đăng nhập> [--password ...]");
      const password = flags.password ?? generatePassword();
      const problem = passwordProblem(password, username);
      if (problem) die(problem);
      const done = await db.query(
        "UPDATE users SET password_hash = $1, must_change_password = true, updated_at = now() WHERE username = $2 RETURNING id",
        [await hashPassword(password), username],
      );
      if (!done.rowCount) die(`Không có tài khoản "${username}".`);
      await db.query("DELETE FROM sessions WHERE user_id = $1", [done.rows[0].id]);
      await db.query("DELETE FROM login_throttle WHERE key = $1", [username]);
      console.log(`Đã đặt lại mật khẩu của "${username}" và đăng xuất mọi thiết bị.`);
      if (!flags.password) console.log(`Mật khẩu tạm: ${password}  (đổi ngay ở lần đăng nhập đầu, và chỉ hiện một lần này)`);
      break;
    }
    case "list": {
      const { rows } = await db.query(
        "SELECT username, display_name, role, active, must_change_password, last_login_at FROM users ORDER BY id",
      );
      if (!rows.length) console.log("Chưa có tài khoản nào.");
      for (const r of rows)
        console.log(
          `${r.username.padEnd(20)} ${r.role.padEnd(11)} ${r.active ? "hoạt động" : "đã khoá  "}  ${r.display_name}` +
            `${r.must_change_password ? "  [chờ đổi mật khẩu]" : ""}`,
        );
      break;
    }
    default:
      die("Lệnh: init | create | reset | list (xem đầu tệp scripts/admin.mjs).", 2);
  }
} finally {
  await db.end();
}
