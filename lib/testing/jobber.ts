// The connection to Jobber: sign-in, tokens and reading. Server-only.
//
// This is the only file that talks to Jobber, and it can only read: requests
// go through assertReadOnly, and the Jobber app itself has read permission only.
//
// Env: JOBBER_CLIENT_ID, JOBBER_CLIENT_SECRET, JOBBER_REDIRECT_URI

import { createHash, randomBytes } from "crypto";
import { prisma } from "../prisma";
import { decryptToken, encryptToken } from "../qbo";
import { assertReadOnly } from "./read-only";

const API = "https://api.getjobber.com/api";
const API_VERSION = "2026-11-26";
const SYSTEM = "jobber";
const EXPIRY_SKEW_MS = 60_000;
const DEFAULT_TOKEN_SECONDS = 60 * 60;
const MAX_TRIES = 6;

export const JOBBER_COOKIE = "jobber_oauth";

function config() {
  const clientId = process.env.JOBBER_CLIENT_ID;
  const clientSecret = process.env.JOBBER_CLIENT_SECRET;
  const redirectUri = process.env.JOBBER_REDIRECT_URI;
  return clientId && clientSecret && redirectUri ? { clientId, clientSecret, redirectUri } : null;
}

export const jobberConfigured = () => config() !== null;

function requireConfig() {
  const found = config();
  if (!found) throw new Error("Jobber isn't set up: JOBBER_CLIENT_ID, JOBBER_CLIENT_SECRET and JOBBER_REDIRECT_URI are needed.");
  return found;
}

// ---- Sign-in ------------------------------------------------------------------

/** A fresh sign-in: where to send the admin, and what to remember until they're back. */
export function startSignIn(): { url: string; state: string; verifier: string } {
  const { clientId, redirectUri } = requireConfig();
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  return { url: `${API}/oauth/authorize?${query}`, state, verifier };
}

type Tokens = { access_token: string; refresh_token: string; expires_in?: number };

async function requestTokens(body: Record<string, string>): Promise<Tokens> {
  const { clientId, clientSecret } = requireConfig();
  const res = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...body }),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token || !json.refresh_token) {
    throw new Error(`Jobber sign-in failed (${res.status}): ${json.error_description ?? json.error ?? "no reason given"}`);
  }
  return json as Tokens;
}

const tokenFields = (tokens: Tokens) => ({
  accessTokenEnc: encryptToken(tokens.access_token),
  refreshTokenEnc: encryptToken(tokens.refresh_token),
  accessTokenExpiresAt: new Date(Date.now() + (tokens.expires_in ?? DEFAULT_TOKEN_SECONDS) * 1000),
});

export async function finishSignIn(code: string, verifier: string): Promise<void> {
  const { redirectUri } = requireConfig();
  const fields = tokenFields(
    await requestTokens({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: verifier }),
  );
  await prisma.testingConnection.upsert({ where: { system: SYSTEM }, create: { system: SYSTEM, ...fields }, update: fields });
  const { account } = await jobberRead<{ account: { name: string } }>("query { account { name } }");
  await prisma.testingConnection.update({ where: { system: SYSTEM }, data: { accountName: account.name } });
}

export async function jobberConnection(): Promise<{ accountName: string | null; since: Date } | null> {
  const row = await prisma.testingConnection.findUnique({ where: { system: SYSTEM } });
  return row && { accountName: row.accountName, since: row.createdAt };
}

/** Forgets the connection. Everything already copied stays. */
export async function disconnectJobber(): Promise<void> {
  await prisma.testingConnection.deleteMany({ where: { system: SYSTEM } });
}

/**
 * A working access token. Jobber replaces the refresh token each time it's
 * used, so the row is locked: two at once would leave one with a dead token.
 */
async function accessToken(): Promise<string> {
  const fresh = (row: { accessTokenExpiresAt: Date }) => row.accessTokenExpiresAt.getTime() - EXPIRY_SKEW_MS > Date.now();
  const row = await prisma.testingConnection.findUnique({ where: { system: SYSTEM } });
  if (!row) throw new Error("Jobber isn't connected.");
  if (fresh(row)) return decryptToken(row.accessTokenEnc);

  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM testing_connections WHERE system = ${SYSTEM} FOR UPDATE`;
      const current = await tx.testingConnection.findUnique({ where: { system: SYSTEM } });
      if (!current) throw new Error("Jobber isn't connected.");
      if (fresh(current)) return decryptToken(current.accessTokenEnc);
      const tokens = await requestTokens({ grant_type: "refresh_token", refresh_token: decryptToken(current.refreshTokenEnc) });
      await tx.testingConnection.update({ where: { system: SYSTEM }, data: tokenFields(tokens) });
      return tokens.access_token;
    },
    { maxWait: 20_000, timeout: 20_000 },
  );
}

// ---- Reading ------------------------------------------------------------------

type Reply<T> = {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
  extensions?: { cost?: { requestedQueryCost?: number; throttleStatus?: { currentlyAvailable: number; restoreRate: number } } };
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Reads from Jobber, waiting when it asks us to slow down. */
export async function jobberRead<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  assertReadOnly(query);
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${API}/graphql`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${await accessToken()}`,
        "Content-Type": "application/json",
        "X-JOBBER-GRAPHQL-VERSION": API_VERSION,
      },
      body: JSON.stringify({ query, variables }),
      cache: "no-store",
    });
    const reply = (await res.json().catch(() => ({}))) as Reply<T>;
    const throttled = res.status === 429 || reply.errors?.some((e) => e.extensions?.code === "THROTTLED");
    if (throttled && attempt < MAX_TRIES) {
      const cost = reply.extensions?.cost;
      const short = (cost?.requestedQueryCost ?? 0) - (cost?.throttleStatus?.currentlyAvailable ?? 0);
      const seconds = short > 0 ? short / (cost?.throttleStatus?.restoreRate || 500) : 5;
      await pause(Math.min(30, seconds + 1) * 1000);
      continue;
    }
    if (reply.errors?.length) throw new Error(`Jobber: ${reply.errors.map((e) => e.message).join("; ").slice(0, 500)}`);
    if (!res.ok || !reply.data) throw new Error(`Jobber didn't answer (${res.status}).`);
    return reply.data;
  }
}
