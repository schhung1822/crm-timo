"use client";

import { useId, useState } from "react";
import { CheckIcon, CopyIcon, DicesIcon, LoaderCircleIcon, LogOutIcon, Trash2Icon } from "lucide-react";
import { Initials } from "@/components/app/account";
import { Confirm, Field, goldButton, Picker, TextInput } from "@/components/app/bits";
import { FormMessage } from "@/components/auth/auth-card";
import { PasswordInput } from "@/components/auth/password-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { randomPassword, type UserRow } from "@/lib/account";
import { asJson, call } from "@/lib/api";
import { ROLE_LABEL, ROLES } from "@/lib/docs";
import { messageOf } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { Role } from "@/lib/types";
import { cn } from "cn";

const ROLE_OPTIONS = ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }));
const ROLE_HINT: Record<Role, string> = {
  owner: "Toàn quyền: quản lý tài khoản, tài liệu, sao lưu và khôi phục sổ.",
  accountant: "Dùng mọi trang nghiệp vụ; chỉ xem tài liệu cấp cho Kế toán hoặc tài liệu chung.",
  warehouse: "Dùng mọi trang nghiệp vụ; chỉ xem tài liệu cấp cho Thủ kho hoặc tài liệu chung.",
  sales: "Dùng mọi trang nghiệp vụ; chỉ xem tài liệu cấp cho Bán hàng hoặc tài liệu chung.",
};

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    // Trình duyệt chặn bộ nhớ tạm (không phải https): để người dùng tự chép.
    toast("Không sao chép tự động được. Hãy bôi đen và chép tay.", "error");
  }
}

/** Mật khẩu tạm: hiện sẵn để đọc cho nhân viên, có nút tạo ngẫu nhiên và sao chép. */
function TempPassword({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <Field
      label="Mật khẩu tạm"
      hint="Ít nhất 8 ký tự. Người dùng phải đổi ngay ở lần đăng nhập đầu."
    >
      {(id) => (
        <>
          <PasswordInput
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            autoComplete="new-password"
            defaultShown
            disabled={disabled}
          />
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="h-9" disabled={disabled} onClick={() => onChange(randomPassword())}>
              <DicesIcon />
              Tạo ngẫu nhiên
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-9"
              disabled={disabled || !value}
              onClick={() => void copy(value, "Đã sao chép mật khẩu.")}
            >
              <CopyIcon />
              Sao chép
            </Button>
          </div>
        </>
      )}
    </Field>
  );
}

/** Hộp "gửi cho nhân viên": tên đăng nhập và mật khẩu tạm, chỉ hiện lúc vừa tạo hoặc đặt lại. */
function Handover({ name, username, password }: { name: string; username: string; password: string }) {
  const text = `Tài khoản CRM TIMO của ${name}\nTên đăng nhập: ${username}\nMật khẩu tạm: ${password}\n(Đổi mật khẩu ở lần đăng nhập đầu.)`;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-gold bg-warning-soft p-3 text-sm">
      <p className="font-medium">Gửi thông tin này cho {name}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-muted-foreground">Tên đăng nhập</dt>
        <dd className="font-mono font-medium break-all">{username}</dd>
        <dt className="text-muted-foreground">Mật khẩu tạm</dt>
        <dd className="font-mono font-medium break-all">{password}</dd>
      </dl>
      <p className="text-xs text-muted-foreground">
        Mật khẩu chỉ hiện lúc này, đóng hộp thoại là không xem lại được (khi quên, hãy đặt lại mật khẩu mới).
      </p>
      <Button type="button" variant="outline" className="h-10 bg-card" onClick={() => void copy(text, "Đã sao chép thông tin đăng nhập.")}>
        <CopyIcon />
        Sao chép để gửi
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tạo tài khoản
// ---------------------------------------------------------------------------

type Created = { name: string; username: string; password: string };

export function CreateUserDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (user: UserRow) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>{open && <CreateBody onClose={onClose} onCreated={onCreated} />}</DialogContent>
    </Dialog>
  );
}

function CreateBody({ onClose, onCreated }: { onClose: () => void; onCreated: (user: UserRow) => void }) {
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<Role>("sales");
  const [password, setPassword] = useState(() => randomPassword());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<Created | null>(null);
  const errorId = useId();

  if (created)
    return (
      <>
        <DialogHeader>
          <DialogTitle>Đã tạo tài khoản</DialogTitle>
          <DialogDescription>Tài khoản đăng nhập được ngay. Lần đầu người dùng sẽ phải đổi mật khẩu.</DialogDescription>
        </DialogHeader>
        <Handover {...created} />
        <DialogFooter>
          <Button size="lg" onClick={onClose}>
            Xong
          </Button>
        </DialogFooter>
      </>
    );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await call("/api/users", {
        method: "POST",
        ...asJson({ username, displayName: name, role, password }),
      });
      const { user } = (await res.json()) as { user: UserRow };
      onCreated(user);
      setCreated({ name: user.displayName, username: user.username, password });
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Thêm tài khoản</DialogTitle>
        <DialogDescription>Nhân viên không tự đăng ký được, tài khoản chỉ do bạn cấp ở đây.</DialogDescription>
      </DialogHeader>
      <Field label="Họ tên">
        {(id) => <TextInput id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus disabled={busy} />}
      </Field>
      <Field label="Tên đăng nhập" hint="Chữ không dấu, số, dấu chấm, gạch dưới hoặc gạch ngang (3–32 ký tự).">
        {(id) => (
          <TextInput
            id={id}
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ""))}
            maxLength={32}
            autoCapitalize="none"
            spellCheck={false}
            disabled={busy}
          />
        )}
      </Field>
      <Field label="Vai trò" hint={ROLE_HINT[role]}>
        {(id) => <Picker id={id} value={role} onChange={setRole} options={ROLE_OPTIONS} />}
      </Field>
      <TempPassword value={password} onChange={setPassword} disabled={busy} />
      <FormMessage id={errorId}>{error}</FormMessage>
      <DialogFooter>
        <Button type="submit" size="lg" disabled={busy} className={goldButton}>
          {busy ? (
            <>
              <LoaderCircleIcon className="animate-spin" />
              Đang tạo…
            </>
          ) : (
            "Tạo tài khoản"
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Sửa, đặt lại mật khẩu, đăng xuất thiết bị, xoá
// ---------------------------------------------------------------------------

export function UserDialog({
  user,
  open,
  self,
  onClose,
  onChanged,
  onDeleted,
}: {
  user: UserRow | null;
  open: boolean;
  /** Đây là tài khoản của chính người đang xem */
  self: boolean;
  onClose: () => void;
  onChanged: (user: UserRow) => void;
  onDeleted: (id: number) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        {user && (
          <UserBody
            // Mở sang người khác thì làm lại từ đầu, không giữ chữ đang gõ của người trước.
            key={user.id}
            user={user}
            self={self}
            onClose={onClose}
            onChanged={onChanged}
            onDeleted={onDeleted}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

async function patch(id: number, body: object): Promise<UserRow> {
  const res = await call(`/api/users/${id}`, { method: "PATCH", ...asJson(body) });
  return ((await res.json()) as { user: UserRow }).user;
}

function UserBody({
  user,
  self,
  onClose,
  onChanged,
  onDeleted,
}: {
  user: UserRow;
  self: boolean;
  onClose: () => void;
  onChanged: (user: UserRow) => void;
  onDeleted: (id: number) => void;
}) {
  const [name, setName] = useState(user.displayName);
  const [role, setRole] = useState<Role>(user.role);
  const [active, setActive] = useState(user.active);
  const [busy, setBusy] = useState<"" | "save" | "reset" | "signout" | "delete">("");
  const [error, setError] = useState("");
  const [resetting, setResetting] = useState(false);
  const [password, setPassword] = useState("");
  const [handover, setHandover] = useState<string | null>(null);
  const [asking, setAsking] = useState<"signout" | "delete" | null>(null);
  const dirty = name.trim() !== user.displayName || role !== user.role || active !== user.active;

  async function run(kind: typeof busy, task: () => Promise<void>) {
    setBusy(kind);
    setError("");
    try {
      await task();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy("");
    }
  }

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty || busy) return;
    void run("save", async () => {
      const next = await patch(user.id, { displayName: name, role, active });
      onChanged(next);
      setName(next.displayName);
      toast("Đã lưu tài khoản.");
    });
  };

  const reset = () =>
    run("reset", async () => {
      const next = await patch(user.id, { password });
      onChanged(next);
      setHandover(password);
      setResetting(false);
      setPassword("");
    });

  return (
    <>
      <DialogHeader>
        <div className="flex items-center gap-3 pr-8">
          <Initials name={user.displayName} className="size-11 text-base" />
          <div className="min-w-0">
            <DialogTitle>{user.displayName}</DialogTitle>
            <DialogDescription className="mt-1 truncate">@{user.username}</DialogDescription>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {self && <Badge>Bạn</Badge>}
          {!user.active && <Badge variant="destructive">Đã khoá</Badge>}
          {user.mustChangePassword && <Badge variant="outline">Chờ đổi mật khẩu</Badge>}
        </div>
      </DialogHeader>

      <form onSubmit={save} className="grid gap-4">
        <Field label="Họ tên">
          {(id) => <TextInput id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} disabled={!!busy} />}
        </Field>
        <Field
          label="Vai trò"
          hint={self ? "Bạn không tự đổi được vai trò của chính mình." : ROLE_HINT[role]}
        >
          {(id) => <Picker id={id} value={role} onChange={setRole} options={ROLE_OPTIONS} className={self ? "pointer-events-none opacity-60" : undefined} />}
        </Field>
        <label className={cn("flex items-start gap-2.5 text-sm", self && "opacity-60")}>
          <Checkbox className="mt-0.5" checked={active} onCheckedChange={setActive} disabled={self || !!busy} />
          <span>
            Cho phép đăng nhập
            <span className="block text-muted-foreground">
              {self
                ? "Bạn không tự khoá được tài khoản của chính mình."
                : "Bỏ chọn để khoá: người này bị đăng xuất ngay và không vào được nữa, nhưng tài khoản vẫn còn."}
            </span>
          </span>
        </label>
        <Button type="submit" size="lg" className={goldButton} disabled={!dirty || !!busy}>
          {busy === "save" ? "Đang lưu…" : "Lưu thay đổi"}
        </Button>
      </form>

      <section className="grid gap-3 border-t pt-4">
        <h3 className="font-medium">Mật khẩu</h3>
        {handover !== null && <Handover name={user.displayName} username={user.username} password={handover} />}
        {resetting ? (
          <div className="grid gap-3">
            <TempPassword value={password} onChange={setPassword} disabled={busy === "reset"} />
            <p className="text-xs text-muted-foreground">
              Người này sẽ bị đăng xuất khỏi mọi thiết bị và phải đổi mật khẩu khi đăng nhập lại. Đặt lại cũng mở khoá nếu họ bị khoá vì nhập sai nhiều lần.
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="lg" onClick={() => setResetting(false)} disabled={busy === "reset"}>
                Huỷ
              </Button>
              <Button size="lg" onClick={() => void reset()} disabled={busy === "reset" || password.length < 8}>
                {busy === "reset" ? "Đang đặt…" : "Đặt lại mật khẩu"}
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="outline"
            size="lg"
            className="justify-start"
            onClick={() => {
              setHandover(null);
              setPassword(randomPassword());
              setResetting(true);
            }}
          >
            Đặt lại mật khẩu…
          </Button>
        )}
      </section>

      <section className="grid gap-2 border-t pt-4">
        <h3 className="font-medium">Thiết bị đang đăng nhập</h3>
        <p className="text-sm text-muted-foreground">
          {user.sessions ? `Đang đăng nhập trên ${user.sessions} thiết bị.` : "Không có thiết bị nào đang đăng nhập."}
        </p>
        <Button
          variant="outline"
          size="lg"
          className="justify-start"
          disabled={!user.sessions || !!busy}
          onClick={() => setAsking("signout")}
        >
          <LogOutIcon />
          Đăng xuất khỏi mọi thiết bị
        </Button>
      </section>

      {!self && (
        <section className="grid gap-2 border-t pt-4">
          <h3 className="font-medium">Xoá tài khoản</h3>
          <p className="text-sm text-muted-foreground">
            Nếu chỉ muốn ngừng cho vào, hãy khoá thay vì xoá. Xoá không ảnh hưởng dữ liệu kho.
          </p>
          <Button variant="outline" size="lg" className="justify-start text-destructive" disabled={!!busy} onClick={() => setAsking("delete")}>
            <Trash2Icon />
            Xoá tài khoản
          </Button>
        </section>
      )}

      <FormMessage>{error}</FormMessage>

      <DialogFooter>
        <Button variant="outline" size="lg" onClick={onClose}>
          <CheckIcon />
          Đóng
        </Button>
      </DialogFooter>

      <Confirm
        open={asking === "signout"}
        onOpenChange={(o) => !o && setAsking(null)}
        title="Đăng xuất khỏi mọi thiết bị?"
        body={`${user.displayName} sẽ phải đăng nhập lại trên từng thiết bị.`}
        action="Đăng xuất"
        cancel="Huỷ"
        variant="default"
        onConfirm={() =>
          void run("signout", async () => {
            onChanged(await patch(user.id, { signOut: true }));
            toast("Đã đăng xuất mọi thiết bị.");
          })
        }
      />
      <Confirm
        open={asking === "delete"}
        onOpenChange={(o) => !o && setAsking(null)}
        title={`Xoá tài khoản ${user.displayName}?`}
        body="Người này sẽ không đăng nhập được nữa và không khôi phục lại được. Dữ liệu kho không bị ảnh hưởng."
        action="Xoá tài khoản"
        cancel="Giữ lại"
        onConfirm={() =>
          void run("delete", async () => {
            await call(`/api/users/${user.id}`, { method: "DELETE" });
            onDeleted(user.id);
            toast("Đã xoá tài khoản.");
            onClose();
          })
        }
      />
    </>
  );
}
