"use client";

import { useState } from "react";
import { PageTitle } from "@/components/app/bits";
import { PayablesList } from "@/components/app/payables";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { num } from "@/lib/format";
import { useData } from "@/lib/store";
import { partiesOf, PARTY_KINDS } from "@/lib/suppliers";
import type { PartyKind } from "@/lib/types";

const TAB: Record<PartyKind, string> = { fabric: "Nhà cung cấp vải", shipping: "Đơn vị vận chuyển" };

/** Hai danh sách bên xưởng phải trả tiền: nhà cung cấp vải và đơn vị vận chuyển, kèm sổ nợ của từng bên. */
export function SuppliersView() {
  const data = useData();
  const [kind, setKind] = useState<PartyKind>("fabric");

  return (
    <>
      <PageTitle title="Nhà cung cấp" />
      <Tabs value={kind} onValueChange={(v) => setKind(v as PartyKind)} className="mb-4">
        <TabsList
          aria-label="Nhà cung cấp vải hay đơn vị vận chuyển"
          className="w-full group-data-horizontal/tabs:h-10 sm:w-fit"
        >
          {PARTY_KINDS.map((k) => (
            <TabsTrigger key={k} value={k} className="gap-1 px-3">
              {TAB[k]}
              <span className="text-muted-foreground">{num(partiesOf(data, k).length)}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <PayablesList key={kind} kind={kind} />
    </>
  );
}
