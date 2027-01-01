import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { money } from "@/lib/money";
import { NEWEST_FIRST } from "@/lib/part-vendors";
import { formatDate } from "@/lib/time";
import { addPartVendor, makeDefault } from "@/app/vendors/actions";

export const VENDOR_ERRORS: Record<string, string> = {
  price: "The price has to be an amount such as 42.50.",
  choose: "Choose one from the list first.",
};

type Price = { price: { toNumber(): number } | null; setAt: Date };

/** The current price and the day it was set, as two table cells. */
export function PriceCell({ prices }: { prices: Price[] }) {
  const current = prices[0];
  return (
    <>
      <td className="num">{current?.price ? money(current.price) : "—"}</td>
      <td className="nowrap">{current ? formatDate(current.setAt) : "—"}</td>
    </>
  );
}

/** Choosing a vendor for a part (or a part for a vendor) and its price. */
export function AddPartVendorFields({
  name,
  label,
  options,
}: {
  name: "vendorId" | "itemId";
  label: string;
  options: { id: string; label: string }[];
}) {
  return (
    <>
      <div className="form-grid">
        <div className="field">
          <label htmlFor={name}>{label} *</label>
          <select id={name} name={name} required defaultValue="">
            <option value="" disabled>
              Choose
            </option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="vendorPrice">Price</label>
          <input id="vendorPrice" name="price" inputMode="decimal" placeholder="Can be left blank" />
        </div>
      </div>
      <div className="field field-inline">
        <input id="isDefault" name="isDefault" type="checkbox" />
        <label htmlFor="isDefault">Default vendor for this part</label>
      </div>
    </>
  );
}

// The Vendors card on a part's page: who sells it, for how much, and which
// one is the default.
export async function PartVendors({
  itemId,
  seesVendors,
  canAddVendors,
  error,
}: {
  itemId: string;
  seesVendors: boolean;
  canAddVendors: boolean;
  error?: string;
}) {
  const [links, vendors] = await Promise.all([
    prisma.partVendor.findMany({
      where: { inventoryItemId: itemId, active: true },
      orderBy: [{ isDefault: "desc" }, { vendor: { name: "asc" } }],
      include: { vendor: true, prices: { orderBy: NEWEST_FIRST, take: 1 } },
    }),
    prisma.vendor.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const onPart = new Set(links.map((link) => link.vendorId));
  const others = vendors.filter((vendor) => !onPart.has(vendor.id));

  return (
    <div className="card" id="part-vendors">
      <p className="section-title">Vendors</p>
      {error && (
        <p className="notice notice-danger" role="alert">
          Not saved. {VENDOR_ERRORS[error]}
        </p>
      )}
      {links.length === 0 ? (
        <p className="empty">No vendors yet.</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Vendor</th>
                <th className="num">Price</th>
                <th>Updated</th>
                <th>
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {links.map(({ id, vendor, isDefault, prices }) => (
                <tr key={id}>
                  <td className="cell-text">
                    {seesVendors ? <Link href={`/vendors/${vendor.id}`}>{vendor.name}</Link> : vendor.name}{" "}
                    {isDefault && <span className="badge badge-info">Default</span>}{" "}
                    {!vendor.active && <span className="badge">Inactive</span>}
                  </td>
                  <PriceCell prices={prices} />
                  <td className="row-actions">
                    {!isDefault && (
                      <form action={makeDefault.bind(null, itemId, vendor.id)}>
                        <button type="submit" className="btn-text" aria-label={`Make ${vendor.name} the default`}>
                          Make default
                        </button>
                      </form>
                    )}
                    <Link
                      href={`/inventory/${itemId}/vendors/${vendor.id}`}
                      className="btn-text"
                      aria-label={`Edit ${vendor.name}`}
                    >
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="meta">These prices are for reference. They don&apos;t change the unit cost or QuickBooks.</p>
      {others.length > 0 ? (
        <details className="add-panel" key={links.length} open={!!error}>
          <summary className="btn btn-secondary">Add Vendor</summary>
          <form action={addPartVendor.bind(null, "part", itemId)} className="stack divider-top">
            <AddPartVendorFields
              name="vendorId"
              label="Vendor"
              options={others.map((vendor) => ({ id: vendor.id, label: vendor.name }))}
            />
            <div>
              <button type="submit" className="btn">
                Save Vendor
              </button>
            </div>
          </form>
        </details>
      ) : canAddVendors && (
        <Link href="/vendors/new" className="btn btn-secondary">
          New Vendor
        </Link>
      )}
    </div>
  );
}
