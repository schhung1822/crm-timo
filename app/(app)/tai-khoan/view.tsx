"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { ChevronRightIcon, UserPlusIcon } from "lucide-react";
import { Initials } from "@/components/app/account";
import { Empty, goldButton, PageTitle, useLast } from "@/components/app/bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { UserRow } from "@/lib/account";
import { call } from "@/lib/api";
import { ROLE_LABEL } from "@/lib/docs";
import { messageOf } from "@/lib/session";
import { useSessionUser } from "@/lib/store";
import { CreateUserDialog, UserDialog } from "./dialogs";
import { PermissionsEditor } from "./permissions";

const when = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
});

function lastLogin(iso: string | null) {
  return iso ? `Đăng nhập lần cuối ${when.format(new Date(iso))}` : "Chưa đăng nhập lần nào";
}

/** Danh sách tài khoản từ máy chủ; `setUsers` để cập nhật tại chỗ sau mỗi thao tác mà không phải tải lại. */
function useUsers(enabled: boolean) {
  const [users, setUsers] = useState<UserRow[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    call("/api/users")
      .then((res) => res.json() as Promise<{ users: UserRow[] }>)
      .then((body) => {
        if (!alive) return;
        setUsers(body.users);
        setError("");
      })
      .catch(
        (e: unknown) => alive && setError(messageOf(e, "Không tải được danh sách tài khoản.")),
      );
    return () => {
      alive = false;
    };
  }, [enabled, attempt]);

  return { users, error, reload: () => setAttempt((n) => n + 1), setUsers };
}

export function AccountsView() {
  const me = useSessionUser();
  const owner = me?.role === "owner";
  const { users, error, reload, setUsers } = useUsers(owner);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [tab, setTab] = useState("users");
  // Next giữ lại trang cũ khi chuyển trang, nên tự đóng popup lúc rời đi.
  useLayoutEffect(
    () => () => {
      setCreating(false);
      setOpenId(null);
    },
    [],
  );

  const open = users?.find((u) => u.id === openId) ?? null;
  const last = useLast(open);

  if (me && !owner)
    return (
      <>
        <PageTitle title="Tài khoản" />
        <Empty>Chỉ chủ xưởng được quản lý tài khoản đăng nhập.</Empty>
      </>
    );

  return (
    <>
      <PageTitle title="Tài khoản">
        {tab === "users" && (
          <Button
            className={`${goldButton} h-10`}
            onClick={() => setCreating(true)}
            disabled={!users}
          >
            <UserPlusIcon />
            Thêm tài khoản
          </Button>
        )}
      </PageTitle>
      <Tabs value={tab} onValueChange={setTab} className="gap-4">
        <TabsList className="w-full sm:w-auto group-data-horizontal/tabs:h-10">
          <TabsTrigger value="users" className="px-4">
            Người dùng
          </TabsTrigger>
          <TabsTrigger value="perms" className="px-4">
            Phân quyền
          </TabsTrigger>
        </TabsList>
        <TabsContent value="perms">
          <PermissionsEditor />
        </TabsContent>
        <TabsContent value="users">
          <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
            Nhân viên không tự đăng ký được. Bạn tạo tài khoản và gửi tên đăng nhập kèm mật khẩu
            tạm; lần đầu họ sẽ phải đổi mật khẩu của riêng mình.
          </p>

          {error && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4 text-sm"
            >
              <span className="text-destructive">{error}</span>
              <Button variant="outline" className="h-9" onClick={reload}>
                Thử lại
              </Button>
            </div>
          )}

          {!users && !error && (
            <div
              role="status"
              aria-label="Đang tải danh sách tài khoản"
              className="flex flex-col gap-2"
            >
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          )}

          {users && (
            <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
              {users.map((u) => (
                <li key={u.id}>
                  <button
                    type="button"
                    onClick={() => setOpenId(u.id)}
                    className="flex w-full items-center gap-3 px-3.5 py-3 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted"
                  >
                    <Initials name={u.displayName} className={u.active ? "" : "opacity-40"} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="truncate font-medium">{u.displayName}</span>
                        {u.id === me?.id && <Badge>Bạn</Badge>}
                        <Badge variant="secondary">{ROLE_LABEL[u.role]}</Badge>
                        {!u.active && <Badge variant="destructive">Đã khoá</Badge>}
                        {u.mustChangePassword && <Badge variant="outline">Chờ đổi mật khẩu</Badge>}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        @{u.username}. {lastLogin(u.lastLoginAt)}
                        {u.sessions > 0 && `, ${u.sessions} thiết bị đang mở`}
                      </span>
                    </span>
                    <ChevronRightIcon
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>

      <CreateUserDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(u) => setUsers((list) => (list ? [...list, u] : [u]))}
      />
      <UserDialog
        user={last ?? null}
        open={!!open}
        self={last?.id === me?.id}
        onClose={() => setOpenId(null)}
        onChanged={(u) => setUsers((list) => list?.map((x) => (x.id === u.id ? u : x)) ?? null)}
        onDeleted={(id) => setUsers((list) => list?.filter((x) => x.id !== id) ?? null)}
      />
    </>
  );
}
