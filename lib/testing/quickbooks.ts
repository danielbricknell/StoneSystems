// The real QuickBooks, read only: sign-in, tokens and reading. Server-only.
//
// Apart from the app's own QuickBooks connection (lib/qbo.ts, the sandbox while
// testing), which does write. This is the only file that talks to the real one,
// and it has one way in: a GET of QuickBooks' query address with a SELECT.
//
// Env: QBO_LIVE_CLIENT_ID, QBO_LIVE_CLIENT_SECRET (the Intuit app's production
// keys) and QBO_LIVE_REDIRECT_URI.

import { randomBytes } from "crypto";
import { prisma } from "../prisma";
import { decryptToken, encryptToken } from "../qbo";
import { assertSelect } from "./read-only";

const AUTHORIZE_URL = "https://appcenter.intuit.com/connect/oauth2";
const TOKEN_URL = "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer";
const REVOKE_URL = "https://developer.api.intuit.com/v2/oauth2/tokens/revoke";
const API = "https://quickbooks.api.intuit.com/v3/company";
// Intuit has no read-only permission for this; that we only read is up to realRead.
const SCOPE = "com.intuit.quickbooks.accounting";
const MINOR_VERSION = "75";
const SYSTEM = "quickbooks";
const EXPIRY_SKEW_MS = 60_000;
const PAGE = 1000; // the most QuickBooks gives at once
const MAX_TRIES = 4;

export const REAL_QBO_COOKIE = "real_qbo_oauth";

function config() {
  const clientId = process.env.QBO_LIVE_CLIENT_ID;
  const clientSecret = process.env.QBO_LIVE_CLIENT_SECRET;
  const redirectUri = process.env.QBO_LIVE_REDIRECT_URI;
  return clientId && clientSecret && redirectUri ? { clientId, clientSecret, redirectUri } : null;
}

export const realQuickBooksConfigured = () => config() !== null;

function requireConfig() {
  const found = config();
  if (!found) throw new Error("The real QuickBooks isn't set up: QBO_LIVE_CLIENT_ID, QBO_LIVE_CLIENT_SECRET and QBO_LIVE_REDIRECT_URI are needed.");
  return found;
}

// ---- Sign-in ------------------------------------------------------------------

export function startSignIn(): { url: string; state: string } {
  const { clientId, redirectUri } = requireConfig();
  const state = randomBytes(24).toString("base64url");
  const query = new URLSearchParams({ client_id: clientId, response_type: "code", scope: SCOPE, redirect_uri: redirectUri, state });
  return { url: `${AUTHORIZE_URL}?${query}`, state };
}

const basic = () => {
  const { clientId, clientSecret } = requireConfig();
  return `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
};

type Tokens = { access_token: string; refresh_token: string; expires_in: number };

async function requestTokens(body: Record<string, string>): Promise<Tokens> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { Authorization: basic(), Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token || !json.refresh_token) {
    throw new Error(`QuickBooks sign-in failed (${res.status}): ${json.error_description ?? json.error ?? "no reason given"}`);
  }
  return json as Tokens;
}

const tokenFields = (tokens: Tokens) => ({
  accessTokenEnc: encryptToken(tokens.access_token),
  refreshTokenEnc: encryptToken(tokens.refresh_token),
  accessTokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
});

export async function finishSignIn(code: string, realmId: string): Promise<void> {
  const { redirectUri } = requireConfig();
  const tokens = await requestTokens({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
  const fields = { ...tokenFields(tokens), accountId: realmId, accountName: null };
  await prisma.testingConnection.upsert({ where: { system: SYSTEM }, create: { system: SYSTEM, ...fields }, update: fields });
  const [company] = await realRead<{ CompanyName?: string }>("CompanyInfo", "SELECT * FROM CompanyInfo");
  await prisma.testingConnection.update({ where: { system: SYSTEM }, data: { accountName: company?.CompanyName ?? null } });
}

export async function realQuickBooks(): Promise<{ realmId: string; companyName: string | null; since: Date } | null> {
  const row = await prisma.testingConnection.findUnique({ where: { system: SYSTEM } });
  return row?.accountId ? { realmId: row.accountId, companyName: row.accountName, since: row.createdAt } : null;
}

/** Ends the access and forgets the connection. Everything already read stays. */
export async function disconnectRealQuickBooks(): Promise<void> {
  const row = await prisma.testingConnection.findUnique({ where: { system: SYSTEM } });
  if (!row) return;
  try {
    await fetch(REVOKE_URL, {
      method: "POST",
      headers: { Authorization: basic(), Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ token: decryptToken(row.refreshTokenEnc) }),
      cache: "no-store",
    });
  } catch {
    // Still forgotten here; an unused token expires on its own.
  }
  await prisma.testingConnection.deleteMany({ where: { system: SYSTEM } });
}

/** A working access token. The row is locked: QuickBooks may replace the refresh token when it's used. */
async function access(): Promise<{ token: string; realmId: string }> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM testing_connections WHERE system = ${SYSTEM} FOR UPDATE`;
      const row = await tx.testingConnection.findUnique({ where: { system: SYSTEM } });
      if (!row?.accountId) throw new Error("The real QuickBooks isn't connected.");
      if (row.accessTokenExpiresAt.getTime() - EXPIRY_SKEW_MS > Date.now()) return { token: decryptToken(row.accessTokenEnc), realmId: row.accountId };
      const tokens = await requestTokens({ grant_type: "refresh_token", refresh_token: decryptToken(row.refreshTokenEnc) });
      await tx.testingConnection.update({ where: { system: SYSTEM }, data: tokenFields(tokens) });
      return { token: tokens.access_token, realmId: row.accountId };
    },
    { maxWait: 20_000, timeout: 20_000 },
  );
}

// ---- Reading ------------------------------------------------------------------

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What a SELECT gives, one page of it. The only request to the real company's books. */
async function realRead<T>(entity: string, select: string): Promise<T[]> {
  assertSelect(select);
  const { token, realmId } = await access();
  const url = `${API}/${encodeURIComponent(realmId)}/query?query=${encodeURIComponent(select)}&minorversion=${MINOR_VERSION}`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store" });
    if (res.status === 429 && attempt < MAX_TRIES) {
      await pause(attempt * 3000);
      continue;
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`QuickBooks didn't answer (${res.status})${json?.Fault?.Error?.[0]?.Message ? `: ${json.Fault.Error[0].Message}` : "."}`);
    return (json.QueryResponse?.[entity] ?? []) as T[];
  }
}

async function readAll<T>(entity: string, fields: string, where = ""): Promise<T[]> {
  const all: T[] = [];
  for (;;) {
    const page = await realRead<T>(entity, `SELECT ${fields} FROM ${entity}${where} ORDERBY Id STARTPOSITION ${all.length + 1} MAXRESULTS ${PAGE}`);
    all.push(...page);
    if (page.length < PAGE) return all;
  }
}

export type RealInvoice = { Id: string; DocNumber?: string; TxnDate?: string; TotalAmt: number; Balance: number; PrivateNote?: string; CustomerRef?: { name?: string } };
export type RealPayment = {
  Id: string;
  TxnDate?: string;
  PaymentRefNum?: string;
  PaymentMethodRef?: { value?: string };
  Line?: { Amount?: number; LinkedTxn?: { TxnId?: string; TxnType?: string }[] }[];
};

const since = (day: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`Not a date: ${day}`);
  return ` WHERE TxnDate >= '${day}'`;
};
export const realInvoices = (from: string) => readAll<RealInvoice>("Invoice", "Id, DocNumber, TxnDate, TotalAmt, Balance, PrivateNote, CustomerRef", since(from));
export const realPayments = (from: string) => readAll<RealPayment>("Payment", "*", since(from));
export const realPaymentMethods = async () =>
  new Map((await readAll<{ Id: string; Name: string }>("PaymentMethod", "*")).map((m) => [m.Id, m.Name]));
