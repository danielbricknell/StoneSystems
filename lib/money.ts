/** "$1,234.50" ("-$5.00" for negatives). Accepts Prisma decimals. */
export function money(value: number | { toNumber(): number } | null | undefined): string {
  const n = value === null || value === undefined ? 0 : typeof value === "number" ? value : value.toNumber();
  const text = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n < 0 ? `-$${text}` : `$${text}`;
}
