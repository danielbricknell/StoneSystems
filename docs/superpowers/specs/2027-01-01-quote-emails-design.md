# Quotes by email

The client approved an email sending service on 2027-01-01, sending from the company's info address with replies going to
whoever sent the email. Invoices stay in QuickBooks (decided 2026-12-21), because its emails have the payment link.

## How it works

- **Send as Email** on a quote opens the message, filled in from Settings, to check and change before it goes. Sending a draft
  makes it Awaiting Response.
- The email has a **View Quote** button to the customer's own page of the quote (`/view-quote/<secret>`, no sign-in). There they
  can choose optional lines, sign with their name and **Approve**, or **Request Changes**.
- The answer is kept in `quote_responses` with the lines and total as they were then. Whoever gets the replies is told by email,
  and a customer who approves gets a confirmation.
- A quote that's changed, archived or a draft is hidden from the customer until it's sent again, as in Jobber.
- Every email is listed on the quote with how it went (`sent_emails`).

## Nothing reaches customers by accident

`sendEmail` in `lib/email.ts` is the only way out, and it checks Settings → Emails every time: **Off** (the default), **Only to the
test addresses**, or **On**. Without the service's key nothing is sent either. Keep it on test addresses until the team leaves Jobber.

## Setting it up

1. Create the Resend account and add the domain there. Add the DNS records it gives. Don't turn on receiving: that would
   redirect the company's normal incoming email.
2. Make an API key that can only send, and add it in Vercel as `RESEND_API_KEY` (Production only). Redeploy.
3. Settings → Emails: fill in the sender and the test addresses, and choose "Only to the test addresses".

## Different from Jobber

- The PDF isn't attached. The customer can print or save the quote as a PDF from its page.
- Signing is by typing a name; Jobber also lets them draw it.
- Not built yet: sending by text, automatic follow-ups, deposits, and seeing whether the email itself was opened (the quote shows
  when its page was last opened).

## Look of the emails

Laid out like Jobber's: logo, heading, message, button, and the contact details from Settings → Company Settings. `emailBody` in
`lib/email-rules.ts` builds every email. The logo is `public/email-logo.png`, on white so it can be read in dark mode, and is loaded from the
live site. When pictures are blocked the company name shows instead.

The round icon next to the sender's name can't be set from the email: each email program looks it up by the sender's address or domain.
