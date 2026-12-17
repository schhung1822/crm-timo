"use client";

import { AnimatePresence, motion } from "motion/react";
import { createPortal } from "react-dom";
import { cn } from "cn";
import { CircleAlertIcon, CircleCheckIcon } from "lucide-react";
import { useMaybeData } from "@/lib/store";
import { useToast } from "@/lib/toast";

export function Toaster() {
  const toast = useToast();
  // Có dữ liệu nghĩa là đã chạy trong trình duyệt, lúc đó mới có document.body.
  const ready = useMaybeData() !== null;
  if (!ready) return null;
  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-24 z-[60] flex justify-center md:bottom-8"
    >
      <AnimatePresence mode="popLayout">
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className={cn(
              "flex max-w-md items-start gap-2 rounded-lg px-4 py-3 text-sm font-medium shadow-lg",
              toast.tone === "error"
                ? "bg-destructive text-white dark:text-black"
                : "bg-foreground text-background",
            )}
          >
            {toast.tone === "error" ? (
              <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
            ) : (
              <CircleCheckIcon className="mt-0.5 size-4 shrink-0" />
            )}
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
