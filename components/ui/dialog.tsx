"use client"

import * as React from "react"
import { Drawer as DialogPrimitive } from "@base-ui/react/drawer"
import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { XIcon } from "lucide-react"

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/10 opacity-[calc(1-var(--drawer-swipe-progress))] transition-opacity duration-150 supports-backdrop-filter:backdrop-blur-xs max-md:duration-350 data-starting-style:opacity-0 data-ending-style:opacity-0 data-swiping:duration-0",
        className
      )}
      {...props}
    />
  )
}

const PHONE = "(width < 48rem)"

function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

/** Màn hình điện thoại (hẹp hơn 768px): popup thành tấm trượt từ đáy lên. */
function usePhone() {
  return React.useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE).matches,
    () => false
  )
}

/**
 * Máy tính: popup ở giữa màn hình. Điện thoại: tấm trượt từ đáy lên, vuốt xuống để đóng.
 * `className` chỉnh khung popup (bề rộng), `bodyClassName` chỉnh phần nội dung cuộn được.
 */
function DialogContent({
  className,
  bodyClassName,
  children,
  showCloseButton = true,
  ...props
}: Omit<DialogPrimitive.Popup.Props, "className"> & {
  className?: string
  bodyClassName?: string
  showCloseButton?: boolean
}) {
  const phone = usePhone()
  const popupRef = React.useRef<HTMLDivElement>(null)
  return (
    <DialogPrimitive.VirtualKeyboardProvider>
      <DialogPortal>
        {/* Popup mở chồng lên popup khác vẫn cần lớp nền mờ riêng. */}
        <DialogOverlay forceRender />
        <DialogPrimitive.Viewport
          data-slot="dialog-viewport"
          className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-4"
        >
          <DialogPrimitive.Popup
            ref={popupRef}
            data-slot="dialog-content"
            // Trên điện thoại không nhảy vào ô nhập ngay, để bàn phím không bật lên giữa lúc trượt.
            initialFocus={phone ? popupRef : undefined}
            data-base-ui-swipe-ignore={phone ? undefined : ""}
            className={cn(
              "relative flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden bg-popover text-sm text-popover-foreground ring-1 ring-foreground/10 outline-none data-swiping:select-none sm:max-w-sm",
              // Phần bóng bên dưới che khe hở khi kéo tấm lên quá đáy màn hình.
              "max-md:rounded-t-2xl max-md:pb-[max(env(safe-area-inset-bottom),var(--drawer-keyboard-inset,0px))] max-md:shadow-[0_3rem_0_var(--popover)]",
              "max-md:[transform:translateY(var(--drawer-swipe-movement-y))] max-md:transition-transform max-md:duration-350 max-md:ease-[cubic-bezier(0.32,0.72,0,1)] max-md:data-starting-style:[transform:translateY(100%)] max-md:data-ending-style:[transform:translateY(100%)] max-md:data-ending-style:duration-[calc(var(--drawer-swipe-strength)*350ms)]",
              "md:rounded-xl md:transition-[opacity,scale] md:duration-150 md:data-starting-style:scale-95 md:data-starting-style:opacity-0 md:data-ending-style:scale-95 md:data-ending-style:opacity-0",
              className
            )}
            {...props}
          >
            <div
              aria-hidden
              className="flex shrink-0 cursor-grab touch-none justify-center pt-2.5 pb-1.5 md:hidden"
            >
              <span className="h-1 w-10 rounded-full bg-input" />
            </div>
            <DialogPrimitive.Content
              data-slot="dialog-body"
              className={cn(
                "grid min-h-0 grid-cols-1 gap-4 overflow-y-auto overscroll-contain p-4 max-md:pt-2",
                bodyClassName
              )}
            >
              {children}
            </DialogPrimitive.Content>
            {showCloseButton && (
              <DialogPrimitive.Close
                data-slot="dialog-close"
                render={
                  <Button
                    variant="ghost"
                    className="absolute top-2 right-2 max-md:top-4 max-md:size-9"
                    size="icon-sm"
                  />
                }
              >
                <XIcon
                />
                <span className="sr-only">Close</span>
              </DialogPrimitive.Close>
            )}
          </DialogPrimitive.Popup>
        </DialogPrimitive.Viewport>
      </DialogPortal>
    </DialogPrimitive.VirtualKeyboardProvider>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-col-reverse gap-2 border-t bg-muted/50 p-4 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          Close
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "text-base leading-none font-medium wrap-anywhere",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm wrap-anywhere text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
  usePhone,
}
