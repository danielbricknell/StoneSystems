import { redirect } from "next/navigation";
import { pageAdmin } from "@/lib/permissions";

// QuickBooks moved into Settings; keep old links (and bookmarks) working.
export default async function QuickBooksRedirect({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  await pageAdmin();
  const query = new URLSearchParams(
    Object.entries(searchParams).filter((entry): entry is [string, string] => !!entry[1]),
  ).toString();
  redirect(`/settings/quickbooks${query ? `?${query}` : ""}`);
}
