import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { money } from "@/lib/money";
import { NEWEST_FIRST } from "@/lib/part-vendors";
import { DateWithTime } from "@/components/DateWithTime";
import { ConfirmButton } from "@/components/ConfirmButton";
import { VENDOR_ERRORS } from "@/components/PartVendors";
import { takeOffPart, updatePartVendor } from "@/app/vendors/actions";
import { pageOn } from "@/lib/permissions";

// One vendor's price for one part, with every price it has had. Opened from
// the part or from the vendor, and goes back to whichever it was.
export default async function PartVendorPage({
  params,
  searchParams,
}: {
  params: { id: string; vendorId: string };
  searchParams: { from?: string; error?: string };
}) {
  await pageOn("products");
  const link = await prisma.partVendor
    .findFirst({
      where: { inventoryItemId: params.id, vendorId: params.vendorId, active: true },
      include: {
        inventoryItem: true,
        vendor: true,
        prices: { orderBy: NEWEST_FIRST, include: { setBy: { select: { fullName: true } } } },
      },
    })
    .catch(() => null);
  if (!link) notFound();
  const from = searchParams.from === "vendor" ? "vendor" : "part";
  const back = from === "vendor" ? `/vendors/${link.vendorId}` : `/inventory/${link.inventoryItemId}`;

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Edit Vendor Price</h1>
      </div>
      <p className="meta">
        {link.inventoryItem.name} from {link.vendor.name}
      </p>
      {searchParams.error && (
        <p className="notice notice-danger" role="alert">
          Not saved. {VENDOR_ERRORS[searchParams.error]}
        </p>
      )}
      <form action={updatePartVendor.bind(null, from, link.inventoryItemId, link.vendorId)}>
        <div className="card stack">
          <div className="field">
            <label htmlFor="price">Price</label>
            <input
              id="price"
              name="price"
              inputMode="decimal"
              defaultValue={link.prices[0]?.price?.toFixed(2) ?? ""}
            />
          </div>
          {link.isDefault ? (
            <p className="meta">
              This is the default vendor for this part. To change it, make another vendor the default.
            </p>
          ) : (
            <div className="field field-inline">
              <input id="isDefault" name="isDefault" type="checkbox" />
              <label htmlFor="isDefault">Default vendor for this part</label>
            </div>
          )}
        </div>
        <div className="form-footer">
          <Link href={back} className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn">
            Save Price
          </button>
        </div>
      </form>

      <div className="card">
        <p className="section-title">Price history</p>
        {link.prices.length === 0 ? (
          <p className="empty">No prices yet.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th className="num">Price</th>
                  <th>Set on</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {link.prices.map((price) => (
                  <tr key={price.id}>
                    <td className="num">{price.price ? money(price.price) : "Cleared"}</td>
                    <td className="nowrap"><DateWithTime at={price.setAt} /></td>
                    <td>{price.setBy.fullName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <ConfirmButton
        action={takeOffPart.bind(null, from, link.inventoryItemId, link.vendorId)}
        label="Remove Vendor from Part"
        question={`Remove ${link.vendor.name} from this part? Its prices are kept in case it's added again.`}
        confirmLabel="Remove"
      />
    </main>
  );
}
