export function compute_before_entry_local(capital: number, riskPct: number, entry: number, stop: number) {
  const diff = Math.abs(entry - stop);
  if (diff <= 0 || capital <= 0 || entry <= 0) return { qty: 0, riskInr: 0, concPct: 0 };
  const qty = Math.max(1, Math.floor((capital * (riskPct / 100)) / diff));
  const gross = qty * entry;
  const costs = Number((gross * 0.0024).toFixed(2));
  return {
    qty,
    riskInr: Number((qty * diff + costs).toFixed(2)),
    concPct: Number(((gross / capital) * 100).toFixed(1)),
  };
}
