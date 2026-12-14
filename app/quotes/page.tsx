import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { formatEnum, statusBadgeClass } from "@/lib/format";

export default async function QuotesPage() {
  await requirePermissionOrRedirect("view_financials", "/");

  const quotes = await prisma.quote.findMany({
    orderBy: { createdAt: "desc" },
    include: { customer: true, property: true },
  });

  return (
    <main>
      <div className="page-header">
        <h1>Quotes</h1>
        <Link href="/quotes/new" className="btn">
          + New Quote
        </Link>
      </div>

      {quotes.length === 0 ? (
        <p className="empty">No quotes yet.</p>
      ) : (
        <table className="table-clickable">
          <thead>
            <tr>
              <th>Title</th>
              <th>Customer</th>
              <th>Property</th>
              <th>Status</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {quotes.map((quote) => (
              <tr key={quote.id}>
                <td className="cell-text">
                  <Link href={`/quotes/${quote.id}`} className="row-link">
                    {quote.title ?? `Quote for ${quote.customer.name}`}
                  </Link>
                </td>
                <td>{quote.customer.name}</td>
                <td className="cell-text">{quote.property?.label ?? quote.property?.address ?? "—"}</td>
                <td>
                  <span className={statusBadgeClass(quote.status)}>{formatEnum(quote.status)}</span>
                </td>
                <td>${quote.total?.toFixed(2) ?? "0.00"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
