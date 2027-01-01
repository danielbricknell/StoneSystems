import { getSetting } from "@/lib/settings";

// After asking for changes: the quote itself is hidden until it's sent again.
export default async function ThanksPage() {
  const { name } = await getSetting("company.details");
  return (
    <main>
      <div className="page-header">
        <h1>Request sent</h1>
      </div>
      <div className="card">
        <p>Thank you. {name} has your request and will get back to you.</p>
      </div>
    </main>
  );
}
