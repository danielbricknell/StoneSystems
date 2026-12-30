import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { canBeChosen } from "@/lib/customers";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { createQuote } from "../actions";
import { QuoteForm } from "./QuoteForm";

export default async function NewQuotePage({ searchParams }: { searchParams: { customer?: string } }) {
  await requirePermissionOrRedirect("view_financials", "/quotes");

  const customers = await prisma.customer.findMany({
    where: canBeChosen(),
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      properties: { orderBy: { createdAt: "asc" }, select: { id: true, label: true, address: true } },
    },
  });
  const initial = customers.find((customer) => customer.id === searchParams.customer)?.id;

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>New Quote</h1>
      </div>

      {customers.length === 0 ? (
        <p className="empty">
          Add a customer before creating a quote. <Link href="/customers/new">New customer →</Link>
        </p>
      ) : (
        <QuoteForm
          customers={customers}
          initialCustomerId={initial}
          action={createQuote}
          cancelHref={initial ? `/customers/${initial}` : "/quotes"}
        />
      )}
    </main>
  );
}
