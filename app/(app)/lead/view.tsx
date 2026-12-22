"use client";

import { useEffect, useState } from "react";
import { PageTitle } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { call } from "@/lib/api";
import type { LeadConfig } from "@/lib/leads";
import { messageOf } from "@/lib/session";
import { useSessionUser } from "@/lib/store";
import { LeadList } from "./lead-list";
import { ScanSettings } from "./scan-settings";
import { Sources } from "./sources";

/** Cấu hình quét (hội nhóm, lịch, nhật ký), chỉ chủ xưởng tải được. */
function useLeadConfig(enabled: boolean) {
  const [config, setConfig] = useState<LeadConfig | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    call("/api/leads/config")
      .then((res) => res.json() as Promise<LeadConfig>)
      .then((body) => {
        if (!alive) return;
        setConfig(body);
        setError("");
      })
      .catch((e: unknown) => alive && setError(messageOf(e, "Không tải được cài đặt quét.")));
    return () => {
      alive = false;
    };
  }, [enabled, attempt]);

  return { config, error, reload: () => setAttempt((n) => n + 1), setConfig };
}

function ConfigGate({
  config,
  error,
  reload,
  children,
}: {
  config: LeadConfig | null;
  error: string;
  reload: () => void;
  children: (config: LeadConfig) => React.ReactNode;
}) {
  if (config) return <>{children(config)}</>;
  if (error)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4 text-sm">
        <span className="text-destructive">{error}</span>
        <Button variant="outline" className="h-9" onClick={reload}>
          Thử lại
        </Button>
      </div>
    );
  return (
    <div role="status" aria-label="Đang tải cài đặt quét" className="flex flex-col gap-2">
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}

export function LeadsView() {
  const me = useSessionUser();
  const owner = me?.role === "owner";
  const [tab, setTab] = useState("leads");
  const { config, error, reload, setConfig } = useLeadConfig(owner);

  if (!owner)
    return (
      <>
        <PageTitle title="Lead" />
        <LeadList owner={false} />
      </>
    );

  return (
    <>
      <PageTitle title="Lead" />
      <Tabs
        value={tab}
        onValueChange={(next) => {
          setTab(next as string);
          // Mở lại tab cấu hình thì lấy số liệu mới (kết quả lượt quét vừa chạy, lỗi của từng nhóm).
          if (next !== "leads") reload();
        }}
        className="gap-4"
      >
        <TabsList className="w-full group-data-horizontal/tabs:h-10 sm:w-fit sm:self-start">
          <TabsTrigger value="leads" className="px-4">
            Lead
          </TabsTrigger>
          <TabsTrigger value="sources" className="px-4">
            Hội nhóm{config ? ` (${config.sources.length})` : ""}
          </TabsTrigger>
          <TabsTrigger value="settings" className="px-4">
            Cài đặt quét
          </TabsTrigger>
        </TabsList>
        <TabsContent value="leads">
          <LeadList owner onGoTo={setTab} />
        </TabsContent>
        <TabsContent value="sources">
          <ConfigGate config={config} error={error} reload={reload}>
            {(c) => (
              <Sources
                sources={c.sources}
                onChange={(sources) => setConfig({ ...c, sources })}
              />
            )}
          </ConfigGate>
        </TabsContent>
        <TabsContent value="settings">
          <ConfigGate config={config} error={error} reload={reload}>
            {(c) => <ScanSettings config={c} onSaved={setConfig} />}
          </ConfigGate>
        </TabsContent>
      </Tabs>
    </>
  );
}
