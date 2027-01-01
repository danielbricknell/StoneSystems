import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { BUNDLE_TYPE } from "@/lib/bundles";
import { money } from "@/lib/money";
import { NEWEST_FIRST, websiteHref } from "@/lib/part-vendors";
import { formatCalendarDate, formatDate } from "@/lib/time";
import { ConfirmButton } from "@/components/ConfirmButton";
import { MoreMenu } from "@/components/MoreMenu";
import { AddPartVendorFields, PriceCell, VENDOR_ERRORS } from "@/components/PartVendors";
import { addPartVendor, addVendorContact, deleteVendor, setVendorActive } from "../actions";
import { VendorContactFields } from "../VendorContactFields";
import { getAccess, pageAccess } from "@/lib/permissions";
import { allows, inMenu, isOn } from "@/lib/permission-rules";

const EXPENSES_SHOWN = 10;

// Laid out like a customer: details, contacts, then the parts they sell and
// what's been spent with them.
export default async function VendorPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { vendorError?: string };
}) {
  const session = await pageAccess((a) => inMenu(a, "customers"));
  const access = await getAccess(session.userId);
  const canEdit = allows(access, "customers", "edit");
  const canEditParts = isOn(access, "products");
  const vendor = await prisma.vendor
    .findUnique({
      where: { id: params.id },
      include: {
        contacts: { orderBy: { createdAt: "asc" } },
        parts: {
          where: { active: true },
          orderBy: { inventoryItem: { name: "asc" } },
          include: { inventoryItem: true, prices: { orderBy: NEWEST_FIRST, take: 2 } },
        },
        expenses: {
          orderBy: [{ spentOn: "desc" }, { createdAt: "desc" }],
          take: EXPENSES_SHOWN,
          include: { job: true },
        },
        _count: { select: { parts: true, expenses: true } },
      },
    })
    .catch(() => null);
  if (!vendor) notFound();

  const sold = vendor.parts.map((part) => part.inventoryItemId);
  const otherItems = await prisma.inventoryItem.findMany({
    where: {
      active: true,
      id: { notIn: sold },
      OR: [{ qboItemType: null }, { qboItemType: { not: BUNDLE_TYPE } }],
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, sku: true },
  });
  const canDelete = vendor._count.parts + vendor._count.expenses === 0;
  const website = websiteHref(vendor.website);

  return (
    <main>
      <div className="record-header">
        <span className={vendor.active ? "badge badge-success" : "badge"}>{vendor.active ? "Active" : "Inactive"}</span>
        <div className="record-actions no-print">
          {canEdit && (
          <Link href={`/vendors/${vendor.id}/edit`} className="btn btn-secondary">
            Edit
          </Link>
          )}
          {canEdit && (
          <MoreMenu>
            <form action={setVendorActive.bind(null, vendor.id, !vendor.active)}>
              <button type="submit" className="row-menu-item">
                {vendor.active ? "Make inactive" : "Reactivate"}
              </button>
            </form>
            {canDelete && allows(access, "customers", "delete") && (
              <ConfirmButton
                action={deleteVendor.bind(null, vendor.id)}
                label="Delete"
                question={`Delete ${vendor.name}?`}
                className="row-menu-item danger"
              />
            )}
          </MoreMenu>
          )}
        </div>
      </div>
      <h1 className="record-title">{vendor.name}</h1>
      {!vendor.active && (
        <p className="meta">Can&apos;t be chosen for new parts or expenses. What&apos;s already recorded stays.</p>
      )}

      <div className="record-layout">
        <div>
          <div className="card detail-grid">
            <div>
              <p className="detail-label">Phone</p>
              <p>{vendor.phone ? <a href={`tel:${vendor.phone}`}>{vendor.phone}</a> : "—"}</p>
            </div>
            <div>
              <p className="detail-label">Email</p>
              <p>{vendor.email ? <a href={`mailto:${vendor.email}`}>{vendor.email}</a> : "—"}</p>
            </div>
            <div>
              <p className="detail-label">Website</p>
              <p>
                {website ? (
                  <a href={website} target="_blank" rel="noreferrer">
                    {vendor.website}
                  </a>
                ) : (
                  vendor.website ?? "—"
                )}
              </p>
            </div>
            <div>
              <p className="detail-label">Account number</p>
              <p>{vendor.accountNumber ?? "—"}</p>
            </div>
            <div>
              <p className="detail-label">Address</p>
              <p>
                {vendor.address ? (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(vendor.address)}`}
                    target="_blank"
                    rel="noreferrer"
                    title="Open in Google Maps"
                  >
                    {vendor.address}
                  </a>
                ) : (
                  "—"
                )}
              </p>
            </div>
          </div>

          <div className="card">
            <p className="section-title">Contacts</p>
            {vendor.contacts.length === 0 ? (
              <p className="empty">No contacts yet.</p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Phone</th>
                      <th>Email</th>
                      <th>
                        <span className="visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {vendor.contacts.map((contact) => (
                      <tr key={contact.id}>
                        <td>
                          {contact.name}
                          {contact.role && <div className="row-sub">{contact.role}</div>}
                        </td>
                        <td className="nowrap">
                          {contact.phone ? <a href={`tel:${contact.phone}`}>{contact.phone}</a> : "—"}
                        </td>
                        <td>{contact.email ? <a href={`mailto:${contact.email}`}>{contact.email}</a> : "—"}</td>
                        <td className="row-actions">
                          {canEdit && (
                          <Link
                            href={`/vendors/${vendor.id}/contacts/${contact.id}`}
                            className="btn-text"
                            aria-label={`Edit ${contact.name}`}
                          >
                            Edit
                          </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {canEdit && (
            <details className="add-panel" key={`c${vendor.contacts.length}`}>
              <summary className="btn btn-secondary">Add Contact</summary>
              <form action={addVendorContact.bind(null, vendor.id)} className="stack divider-top">
                <VendorContactFields />
                <div>
                  <button type="submit" className="btn">
                    Save Contact
                  </button>
                </div>
              </form>
            </details>
            )}
          </div>

          {(canEditParts || isOn(access, "jobCosting")) && (
          <div className="card" id="part-vendors">
            <p className="section-title">Parts</p>
            {searchParams.vendorError && (
              <p className="notice notice-danger" role="alert">
                Not saved. {VENDOR_ERRORS[searchParams.vendorError]}
              </p>
            )}
            {vendor.parts.length === 0 ? (
              <p className="empty">No parts yet.</p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Part</th>
                      <th className="num">Price</th>
                      <th>Updated</th>
                      <th>Before</th>
                      <th>
                        <span className="visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {vendor.parts.map(({ id, inventoryItem, isDefault, prices }) => (
                      <tr key={id}>
                        <td className="cell-text">
                          {canEditParts ? <Link href={`/inventory/${inventoryItem.id}`}>{inventoryItem.name}</Link> : inventoryItem.name}{" "}
                          {isDefault && <span className="badge badge-info">Default</span>}{" "}
                          {!inventoryItem.active && <span className="badge">Inactive</span>}
                          {inventoryItem.sku && <div className="row-sub">{inventoryItem.sku}</div>}
                        </td>
                        <PriceCell prices={prices} />
                        <td className="nowrap">
                          {prices[1]?.price ? `${money(prices[1].price)} (${formatDate(prices[1].setAt)})` : "—"}
                        </td>
                        <td className="row-actions">
                          {canEditParts && (
                          <Link
                            href={`/inventory/${inventoryItem.id}/vendors/${vendor.id}?from=vendor`}
                            className="btn-text"
                            aria-label={`Edit ${inventoryItem.name}`}
                          >
                            Edit
                          </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {canEditParts && vendor.active && (
              <details className="add-panel" key={`p${vendor.parts.length}`} open={!!searchParams.vendorError}>
                <summary className="btn btn-secondary">Add Part</summary>
                <form action={addPartVendor.bind(null, "vendor", vendor.id)} className="stack divider-top">
                  <AddPartVendorFields
                    name="itemId"
                    label="Part"
                    options={otherItems.map((item) => ({
                      id: item.id,
                      label: item.sku ? `${item.name} (${item.sku})` : item.name,
                    }))}
                  />
                  <div>
                    <button type="submit" className="btn">
                      Save Part
                    </button>
                  </div>
                </form>
              </details>
            )}
          </div>
          )}

          {allows(access, "expenses", "all") && (
            <div className="card">
              <p className="section-title">Expenses</p>
              {vendor.expenses.length === 0 ? (
                <p className="empty">No expenses yet.</p>
              ) : (
                <div className="table-scroll">
                  <table className="table-clickable">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Date</th>
                        <th>Job</th>
                        <th className="num">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vendor.expenses.map((expense) => (
                        <tr key={expense.id}>
                          <td className="cell-text">
                            <Link href={`/expenses/${expense.id}`} className="row-link">
                              {expense.name}
                            </Link>
                          </td>
                          <td className="nowrap">{formatCalendarDate(expense.spentOn, { dateStyle: "medium" })}</td>
                          <td className="cell-text">
                            {expense.job ? `#${expense.job.number} ${expense.job.title}` : "—"}
                          </td>
                          <td className="num">{money(expense.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {vendor._count.expenses > vendor.expenses.length && (
                <p className="show-more">
                  <Link href={`/expenses?vendor=${vendor.id}`} className="btn btn-secondary">
                    View all {vendor._count.expenses} expenses
                  </Link>
                </p>
              )}
            </div>
          )}
        </div>

        <aside>
          <div className="card">
            <p className="section-title">Notes</p>
            {vendor.notes ? <p className="pre-line">{vendor.notes}</p> : <p className="empty">No notes yet.</p>}
            {canEdit && (
            <Link href={`/vendors/${vendor.id}/edit`} className="btn btn-secondary btn-small">
              Edit notes
            </Link>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
