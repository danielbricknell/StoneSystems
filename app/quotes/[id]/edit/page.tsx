import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { businessDateString } from "@/lib/time";
import { updateQuote } from "../../actions";
import { QuoteForm } from "../../new/QuoteForm";

export default async function EditQuotePage({ params }: { params: { id: string } }) {
  await requirePermissionOrRedirect("view_financials", "/quotes");
  const quote = await prisma.quote
    .findUnique({
      where: { id: params.id },
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            properties: { orderBy: { createdAt: "asc" }, select: { id: true, label: true, address: true } },
          },
        },
      },
    })
    .catch(() => null);
  if (!quote) notFound();
  if (quote.status === "converted") redirect(`/quotes/${quote.id}`);

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Edit Quote</h1>
      </div>
      <QuoteForm
        customers={[quote.customer]}
        quote={{
          title: quote.title,
          customerId: quote.customerId,
          propertyId: quote.propertyId,
          notes: quote.notes,
          expiresAt: quote.expiresAt ? businessDateString(quote.expiresAt) : "",
        }}
        action={updateQuote.bind(null, quote.id)}
        cancelHref={`/quotes/${quote.id}`}
      />
    </main>
  );
}
