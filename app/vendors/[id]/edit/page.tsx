import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { updateVendor } from "../../actions";
import { VendorForm } from "../../VendorForm";
import { allows, isOn } from "@/lib/permission-rules";
import { pageAccess } from "@/lib/permissions";

export default async function EditVendorPage({ params }: { params: { id: string } }) {
  await pageAccess((a) => isOn(a, "vendors") && allows(a, "customers", "edit"));
  const vendor = await prisma.vendor.findUnique({ where: { id: params.id } }).catch(() => null);
  if (!vendor) notFound();

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Edit Vendor</h1>
      </div>
      <VendorForm vendor={vendor} action={updateVendor.bind(null, vendor.id)} cancelHref={`/vendors/${vendor.id}`} />
    </main>
  );
}
