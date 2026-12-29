import { copiedFrom } from "@/lib/testing/check";

// TESTING: under a record's title. Removed with the Testing page.
export async function CopiedFromJobber({ kind, id }: { kind: "customer" | "request" | "quote" | "job" | "invoice"; id: string }) {
  const found = await copiedFrom(kind, id);
  if (!found) return null;
  return (
    <p className="meta no-print">
      Copied from Jobber.{" "}
      {found.href && (
        <a href={found.href} target="_blank" rel="noreferrer">
          Open in Jobber
        </a>
      )}
    </p>
  );
}
