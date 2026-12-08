import { redirect } from "next/navigation";

// QuickBooks moved into Settings; keep old links (and bookmarks) working.
export default function QuickBooksRedirect({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const query = new URLSearchParams(
    Object.entries(searchParams).filter((entry): entry is [string, string] => !!entry[1]),
  ).toString();
  redirect(`/settings/quickbooks${query ? `?${query}` : ""}`);
}
