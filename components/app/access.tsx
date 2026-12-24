"use client";

import { createContext, useContext } from "react";
import { EyeIcon, LockIcon } from "lucide-react";
import { seesFabricCost, type Section } from "@/lib/permissions";
import { useSessionUser } from "@/lib/store";

/** Trang hiện tại chỉ được xem: các nút thao tác chính (PageTitle) tự ẩn đi. */
export const ReadOnlyContext = createContext(false);
export const useReadOnly = () => useContext(ReadOnlyContext);

/**
 * Hỏi xem có hiện nút cho một việc thuộc mục `section` không: trang đang chỉ được xem thì không,
 * còn lại cần quyền Sửa ở mục đó. Chỉ để ẩn nút; máy chủ và `mutate` vẫn kiểm tra lại.
 */
export function useCanEdit() {
  const readOnly = useReadOnly();
  const perms = useSessionUser()?.permissions;
  return (section: Section) => !readOnly && (!perms || perms[section] === "edit");
}

/** Có quyền Sửa ở một mục khác hay không, bất kể trang đang mở (vd. nút dẫn sang trang Nhập kho). */
export function useHasEdit() {
  const perms = useSessionUser()?.permissions;
  return (section: Section) => !perms || perms[section] === "edit";
}

/** Có quyền xem mục khác không (ít nhất mức Xem), vd. giá nhập và lãi chỉ hiện cho ai xem được Nhà cung cấp. */
export function useCanSee() {
  const perms = useSessionUser()?.permissions;
  return (section: Section) => !perms || perms[section] !== "none";
}

/** Có được xem giá nhập tệ của mã vải không: chỉ quản lý và kế toán. */
export function useSeesFabricCost() {
  const role = useSessionUser()?.role;
  return !role || seesFabricCost(role);
}

export function ReadOnlyBanner({ label }: { label: string }) {
  return (
    <p
      role="note"
      className="mb-4 flex items-center gap-2 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning"
    >
      <EyeIcon className="size-4 shrink-0" />
      Bạn chỉ có quyền xem mục {label}. Muốn thêm hay sửa, hãy nhờ chủ xưởng cấp quyền.
    </p>
  );
}

export function NoAccess({ label }: { label: string }) {
  return (
    <div
      role="alert"
      className="flex max-w-lg flex-col items-start gap-2 rounded-xl border bg-card p-5"
    >
      <LockIcon className="size-5 text-muted-foreground" />
      <h1 className="text-lg font-semibold">Không có quyền xem {label}</h1>
      <p className="text-sm text-muted-foreground">
        Tài khoản của bạn chưa được cấp quyền vào mục này. Nếu cần, hãy nhờ chủ xưởng cấp ở mục Tài
        khoản → Phân quyền.
      </p>
    </div>
  );
}
