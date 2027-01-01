import { emailKeySet } from "@/lib/email";
import { EMAIL_VARIABLES } from "@/lib/email-rules";
import { pageAdmin } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { saveEmailSettings } from "../actions";

const TEXTS = [
  { key: "email.quote", title: "New quote", about: "Sent with Send as Email on a quote. It can still be changed before each one is sent." },
  { key: "email.quoteApproved", title: "Quote approval", about: "Sent to the customer by itself when they approve a quote online." },
  {
    key: "email.quoteNotice",
    title: "Notice to your team",
    about: "Sent to whoever gets the replies when a customer answers a quote. It can also have {{RESPONSE}} (“approved” or “requested changes to”) and {{RESPONSE_DETAILS}}.",
  },
  {
    key: "email.urgentNeed",
    title: "Urgent request",
    about: "Sent to managers when someone asks for something urgent in the Employee Hub. Who gets it is in Settings → Employee Hub. It can only have {{REQUESTED_BY}} and {{REQUESTS}}.",
  },
] as const;

// Settings → Emails: Jobber's "Emails & Text Messages".
export default async function CommunicationSettingsPage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  await pageAdmin();
  const [sending, approval, ...texts] = await Promise.all([
    getSetting("email.sending"),
    getSetting("quotes.approval"),
    getSetting("email.quote"),
    getSetting("email.quoteApproved"),
    getSetting("email.quoteNotice"),
    getSetting("email.urgentNeed"),
  ]);

  return (
    <>
      <div className="page-header">
        <h1>Emails</h1>
      </div>
      {searchParams.saved && (
        <p className="notice notice-success" role="status">
          Email settings saved.
        </p>
      )}
      {searchParams.error && (
        <p className="notice notice-danger" role="alert">
          Nothing was saved. Check the email addresses, and that every email has a subject and a message.
        </p>
      )}
      {!emailKeySet() && <p className="notice notice-warning">The email service isn&apos;t connected yet, so nothing can be sent.</p>}

      <form action={saveEmailSettings} key={JSON.stringify([sending, approval, texts])}>
        <div className="card stack">
          <p className="section-title">Sending</p>
          <div className="field">
            <label htmlFor="mode">Send emails</label>
            <select id="mode" name="mode" defaultValue={sending.mode}>
              <option value="off">Off: nothing is sent</option>
              <option value="test">Only to the test addresses</option>
              <option value="on">On: to customers and your team</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="testAddresses">Test addresses</label>
            <input id="testAddresses" name="testAddresses" defaultValue={sending.testAddresses.join(", ")} autoComplete="off" />
            <span className="meta">Put a comma between two addresses.</span>
          </div>
          <div className="field">
            <label htmlFor="from">Emails come from</label>
            <input id="from" name="from" type="email" defaultValue={sending.from} autoComplete="off" />
            <span className="meta">The address&apos;s domain has to be set up at the email service first.</span>
          </div>
          <div className="field">
            <label htmlFor="replyTo">Replies go to</label>
            <input id="replyTo" name="replyTo" type="email" defaultValue={sending.replyTo ?? ""} autoComplete="off" />
            <span className="meta">Leave it empty to send replies to whoever sent the email.</span>
          </div>
        </div>

        <div className="card stack">
          <p className="section-title">Approving quotes online</p>
          <label className="field-inline">
            <input type="checkbox" name="requireSignature" defaultChecked={approval.requireSignature} /> Customers have to sign with their name
          </label>
          <label className="field-inline">
            <input type="checkbox" name="allowChanges" defaultChecked={approval.allowChanges} /> Customers can request changes
          </label>
        </div>

        {TEXTS.map(({ key, title, about }, i) => (
          <div className="card stack" key={key}>
            <p className="section-title">{title}</p>
            <p className="meta">{about}</p>
            <div className="field">
              <label htmlFor={`${key}.subject`}>Subject</label>
              <input id={`${key}.subject`} name={`${key}.subject`} required maxLength={200} defaultValue={texts[i]!.subject} />
            </div>
            <div className="field">
              <label htmlFor={`${key}.heading`}>Heading</label>
              <input id={`${key}.heading`} name={`${key}.heading`} maxLength={200} defaultValue={texts[i]!.heading} />
              <span className="meta">Above the message, below the logo. Leave it empty for none.</span>
            </div>
            <div className="field">
              <label htmlFor={`${key}.message`}>Message</label>
              <textarea id={`${key}.message`} name={`${key}.message`} required rows={8} maxLength={5000} defaultValue={texts[i]!.message} />
            </div>
          </div>
        ))}
        <p className="meta">These are filled in for each email about a quote: {EMAIL_VARIABLES.map((name) => `{{${name}}}`).join(", ")}.</p>
        <div>
          <button type="submit" className="btn">
            Save Settings
          </button>
        </div>
      </form>
    </>
  );
}
