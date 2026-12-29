/** The price of one: "$12.50", with more decimals only when it has them ("$0.4125"). */
export function unitMoney(value: number | { toNumber(): number } | null | undefined): string {
  const n = value === null || value === undefined ? 0 : typeof value === "number" ? value : value.toNumber();
  const text = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  return n < 0 ? `-$${text}` : `$${text}`;
}

/** "$1,234.50" ("-$5.00" for negatives). Accepts Prisma decimals. */
export function money(value: number | { toNumber(): number } | null | undefined): string {
  const n = value === null || value === undefined ? 0 : typeof value === "number" ? value : value.toNumber();
  const text = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n < 0 ? `-$${text}` : `$${text}`;
}
