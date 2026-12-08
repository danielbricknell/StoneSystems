// Stock-on-hand pill: green in stock, amber at or below the low-stock level
// (a Setting), red at zero or below. Renders nothing for untracked items.
export function StockBadge({
  quantity,
  lowStockThreshold,
  suffix = "",
}: {
  quantity: number | null;
  lowStockThreshold: number;
  suffix?: string;
}) {
  if (quantity === null) return <span className="meta">—</span>;
  const tone = quantity <= 0 ? "out" : quantity <= lowStockThreshold ? "low" : "ok";
  const label = tone === "out" ? "Out of stock" : tone === "low" ? "Low stock" : "In stock";
  return (
    <span className={`stock stock-${tone}`} title={label}>
      {quantity}
      {suffix}
    </span>
  );
}
