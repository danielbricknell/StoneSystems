import { getSetting } from "@/lib/settings";

// The company's name and contact details at the top of a printed quote or
// invoice (Settings → Company Settings). Hidden on screen.
export async function PrintHeader() {
  const company = await getSetting("company.details");
  const city = [company.city, [company.state, company.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return (
    <div className="print-header">
      {/* eslint-disable-next-line @next/next/no-img-element -- small static asset */}
      <img src="/logo.png" alt="" width={118} height={50} />
      <div>
        <strong>{company.name}</strong>
        {[company.street1, company.street2, city, company.phone, company.email, company.website]
          .filter(Boolean)
          .map((line) => (
            <span key={line}>{line}</span>
          ))}
      </div>
    </div>
  );
}
