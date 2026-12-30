import React from "react";
import { InvestigationCanvas } from "@/components/InvestigationCanvas";

export default function WorkspacePage({
  searchParams,
}: {
  searchParams?: Promise<{ ticker?: string; stage?: string }>;
}) {
  const params = searchParams ? React.use(searchParams) : {};
  return <InvestigationCanvas initialTicker={params.ticker} initialStage={params.stage} />;
}
