import Link from "next/link";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { getConnection } from "@/lib/qbo";
import { QBO_NAME_MAX, customersToReview, findQuickBooksCustomers, type QboCustomerMatch } from "@/lib/qbo-invoices";
import { money } from "@/lib/money";
import { reviewCustomer } from "./actions";

export const metadata = { title: "QuickBooks review" };

// Customers with a sent invoice who aren't in QuickBooks yet. Nobody is
// created in QuickBooks until someone checks their legal name here.
export default async function QuickBooksReviewPage({
  searchParams,
}: {
  searchParams: { done?: string; error?: string };
}) {
  await requirePermissionOrRedirect("view_financials", "/");
  const connection = await getConnection();
  const customers = await customersToReview();
  const matches = new Map<string, QboCustomerMatch[] | string>();
  await Promise.all(
    customers.map(async (c) => {
      try {
        matches.set(c.id, await findQuickBooksCustomers(c.name));
      } catch (err) {
        matches.set(c.id, err instanceof Error ? err.message : String(err));
      }
    }),
  );

  return (
    <main>
      <div className="page-header">
        <h1>QuickBooks review</h1>
        <Link href="/invoices" className="btn btn-secondary">
          Back to Invoices
        </Link>
      </div>
      <p className="meta">
        These customers have invoices ready for QuickBooks but aren&apos;t in QuickBooks yet. Check each one&apos;s
        legal name, then link them to the matching QuickBooks customer or create them. Their invoices are sent to
        QuickBooks straight away.
      </p>

      {searchParams.done && <p className="notice notice-success">{searchParams.done}</p>}
      {searchParams.error && (
        <p className="notice notice-danger" role="alert">
          {searchParams.error}
        </p>
      )}

      {!connection ? (
        <div className="card">
          <p className="empty">
            QuickBooks isn&apos;t connected. <Link href="/settings/quickbooks">Connect it in Settings</Link>.
          </p>
        </div>
      ) : customers.length === 0 ? (
        <div className="card">
          <p className="empty">No customers waiting for review.</p>
        </div>
      ) : (
        customers.map((customer) => {
          const email = customer.email ?? customer.contacts[0]?.email;
          const phone = customer.phone ?? customer.contacts[0]?.phone;
          const found = matches.get(customer.id);
          const action = reviewCustomer.bind(null, customer.id);
          return (
            <div className="card" key={customer.id} id={`c-${customer.id}`}>
              <p className="section-title">
                <Link href={`/customers/${customer.id}`}>{customer.name}</Link>
              </p>
              <div className="detail-grid">
                <div>
                  <p className="detail-label">In this app</p>
                  {customer.billingAddress && <p>{customer.billingAddress}</p>}
                  {phone && <p className="meta">{phone}</p>}
                  {email && <p className="meta">{email}</p>}
                  {customer.qboName && (
                    <p className="meta">Was linked to &ldquo;{customer.qboName}&rdquo; in another QuickBooks company.</p>
                  )}
                </div>
                <div>
                  <p className="detail-label">Invoices waiting</p>
                  {customer.invoices.map((invoice) => (
                    <p key={invoice.id}>
                      <Link href={`/invoices/${invoice.id}`}>Invoice #{invoice.number}</Link>{" "}
                      <span className="meta">{money(invoice.total?.toNumber() ?? 0)}</span>
                    </p>
                  ))}
                </div>
              </div>

              <p className="detail-label">Already in QuickBooks?</p>
              {typeof found === "string" ? (
                <p className="notice notice-danger">Couldn&apos;t search QuickBooks: {found}</p>
              ) : !found || found.length === 0 ? (
                <p className="meta">No QuickBooks customers with a similar name.</p>
              ) : (
                <table className="table">
                  <tbody>
                    {found.map((match) => (
                      <tr key={match.id}>
                        <td>
                          <strong>{match.name}</strong>
                          {match.address && <div className="meta">{match.address}</div>}
                          {match.email && <div className="meta">{match.email}</div>}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <form action={action}>
                            <input type="hidden" name="qboCustomerId" value={match.id} />
                            <button type="submit" className="btn btn-secondary btn-small">
                              Use this customer
                            </button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <form action={action} className="stack" style={{ marginTop: 16 }}>
                <div className="field">
                  <label htmlFor={`legal-${customer.id}`}>Legal name in QuickBooks</label>
                  <input
                    id={`legal-${customer.id}`}
                    name="legalName"
                    defaultValue={customer.name}
                    maxLength={QBO_NAME_MAX}
                    required
                  />
                  <p className="meta">
                    The name invoices and statements show in QuickBooks. QuickBooks needs it to be different from
                    every other customer&apos;s.
                  </p>
                </div>
                <div>
                  <button type="submit" className="btn">
                    Create in QuickBooks
                  </button>
                </div>
              </form>
            </div>
          );
        })
      )}
    </main>
  );
}
