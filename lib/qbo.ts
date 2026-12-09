// QuickBooks Online connection: OAuth 2.0 (authorization-code flow), token
// storage and an authenticated fetch that refreshes the access token when it
// expires. Server-only — never import from a client component.
//
// Env:
//   QBO_CLIENT_ID / QBO_CLIENT_SECRET  — from developer.intuit.com (Development
//                                        keys only work with sandbox companies)
//   QBO_ENVIRONMENT                    — "sandbox" (default) or "production"
//   QBO_REDIRECT_URI                   — must exactly match a Redirect URI on
//                                        the Intuit app, e.g.
//                                        http://localhost:3000/api/qbo/callback
//   SESSION_SECRET                     — tokens are encrypted with a key
//                                        derived from it; rotating it means
//                                        reconnecting QuickBooks once.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { prisma } from "./prisma";

const AUTHORIZE_URL = "https://appcenter.intuit.com/connect/oauth2";
const TOKEN_URL = "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer";
const REVOKE_URL = "https://developer.api.intuit.com/v2/oauth2/tokens/revoke";
const SCOPE = "com.intuit.quickbooks.accounting";
const MINOR_VERSION = "75";
// Refresh a little early so a token never expires mid-request.
const EXPIRY_SKEW_MS = 60_000;

export const QBO_STATE_COOKIE = "qbo_oauth_state";

export type QboEnvironment = "sandbox" | "production";

export function qboConfig() {
  const clientId = process.env.QBO_CLIENT_ID;
  const clientSecret = process.env.QBO_CLIENT_SECRET;
  const redirectUri = process.env.QBO_REDIRECT_URI;
  const environment: QboEnvironment =
    process.env.QBO_ENVIRONMENT === "production" ? "production" : "sandbox";
  if (!clientId || !clientSecret || !redirectUri) return null;
  return {
    clientId,
    clientSecret,
    redirectUri,
    environment,
    apiBase:
      environment === "production"
        ? "https://quickbooks.api.intuit.com"
        : "https://sandbox-quickbooks.api.intuit.com",
  };
}

function requireConfig() {
  const config = qboConfig();
  if (!config) {
    throw new Error(
      "QuickBooks isn't configured: set QBO_CLIENT_ID, QBO_CLIENT_SECRET and QBO_REDIRECT_URI.",
    );
  }
  return config;
}

// ---- Token encryption (AES-256-GCM) ---------------------------------------

function encryptionKey(): Buffer {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set");
  return createHash("sha256").update(`qbo-token-encryption:${secret}`).digest();
}

export function encryptToken(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
}

export function decryptToken(stored: string): string {
  const [iv, tag, data] = stored.split(".").map((part) => Buffer.from(part, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

// ---- OAuth ----------------------------------------------------------------

export function newOAuthState(): string {
  return randomBytes(24).toString("base64url");
}

export function authorizeUrl(state: string): string {
  const { clientId, redirectUri } = requireConfig();
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    scope: SCOPE,
    redirect_uri: redirectUri,
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number; // seconds (≈1 hour)
  x_refresh_token_expires_in: number; // seconds (≈100 days)
};

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const { clientId, clientSecret } = requireConfig();
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(body),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      `QuickBooks token request failed (${res.status}): ${json.error_description ?? json.error ?? "unknown error"}`,
    );
  }
  return json as TokenResponse;
}

function tokenFields(tokens: TokenResponse) {
  const now = Date.now();
  return {
    accessTokenEnc: encryptToken(tokens.access_token),
    refreshTokenEnc: encryptToken(tokens.refresh_token),
    accessTokenExpiresAt: new Date(now + tokens.expires_in * 1000),
    refreshTokenExpiresAt: new Date(now + tokens.x_refresh_token_expires_in * 1000),
  };
}

// Exchange the authorization code from the callback and save the connection,
// replacing any previous one (the app talks to a single QuickBooks company).
export async function completeConnection(params: {
  code: string;
  realmId: string;
  connectedByUserId: string;
}) {
  const { redirectUri, environment } = requireConfig();
  const tokens = await tokenRequest({
    grant_type: "authorization_code",
    code: params.code,
    redirect_uri: redirectUri,
  });

  const connection = await prisma.$transaction(async (tx) => {
    await tx.qboConnection.deleteMany({ where: { realmId: { not: params.realmId } } });
    return tx.qboConnection.upsert({
      where: { realmId: params.realmId },
      create: {
        realmId: params.realmId,
        environment,
        connectedByUserId: params.connectedByUserId,
        ...tokenFields(tokens),
      },
      update: {
        environment,
        connectedByUserId: params.connectedByUserId,
        ...tokenFields(tokens),
      },
    });
  });

  // Best effort: store the company name for display.
  try {
    const name = await fetchCompanyName();
    if (name) {
      await prisma.qboConnection.update({
        where: { id: connection.id },
        data: { companyName: name },
      });
    }
  } catch {
    // The connection itself succeeded; the status page can retry the lookup.
  }
}

export async function getConnection() {
  return prisma.qboConnection.findFirst({ orderBy: { updatedAt: "desc" } });
}

type Connection = NonNullable<Awaited<ReturnType<typeof getConnection>>>;

// Swap the refresh token for a new access + refresh token pair and save
// them. Intuit's refresh-token window (≈100 days) restarts on every refresh.
async function refreshConnection(connection: Connection) {
  if (connection.refreshTokenExpiresAt.getTime() <= Date.now()) {
    throw new Error("The QuickBooks connection has expired. Please reconnect.");
  }
  const tokens = await tokenRequest({
    grant_type: "refresh_token",
    refresh_token: decryptToken(connection.refreshTokenEnc),
  });
  await prisma.qboConnection.update({
    where: { id: connection.id },
    data: tokenFields(tokens),
  });
  return tokens;
}

// Returns a usable access token, refreshing (and saving the rotated refresh
// token) when the current one is expired or about to expire.
async function validAccessToken() {
  const connection = await getConnection();
  if (!connection) throw new Error("QuickBooks is not connected.");

  if (connection.accessTokenExpiresAt.getTime() - EXPIRY_SKEW_MS > Date.now()) {
    return { token: decryptToken(connection.accessTokenEnc), realmId: connection.realmId };
  }

  const tokens = await refreshConnection(connection);
  return { token: tokens.access_token, realmId: connection.realmId };
}

// Keeps the connection from lapsing when nobody uses QuickBooks for a while:
// Intuit drops a connection whose refresh token goes unused for ≈100 days, so
// a daily job (vercel.json → /api/cron/qbo-keepalive) refreshes it. Skips the
// refresh if it already happened in the last 20 hours.
const KEEPALIVE_MIN_INTERVAL_MS = 20 * 60 * 60 * 1000;

export async function keepConnectionAlive(): Promise<"not_connected" | "fresh" | "refreshed"> {
  const connection = await getConnection();
  if (!connection) return "not_connected";
  if (Date.now() - connection.updatedAt.getTime() < KEEPALIVE_MIN_INTERVAL_MS) return "fresh";
  await refreshConnection(connection);
  return "refreshed";
}

// GET/POST against the QuickBooks Accounting API for the connected company.
// `path` is relative to /v3/company/{realmId}, e.g. "/companyinfo/{realmId}"
// or "/query?query=...".
export async function qboFetch<T = unknown>(
  path: string,
  init: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<T> {
  const { apiBase } = requireConfig();
  const { token, realmId } = await validAccessToken();
  const url = new URL(`${apiBase}/v3/company/${realmId}${path.replaceAll("{realmId}", realmId)}`);
  url.searchParams.set("minorversion", MINOR_VERSION);

  const res = await fetch(url, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text();
    // QuickBooks explains refusals in Fault.Error[0] (e.g. "Duplicate Name
    // Exists Error"); surface that instead of the raw JSON when present.
    let reason = text.slice(0, 300);
    try {
      const fault = JSON.parse(text)?.Fault?.Error?.[0];
      if (fault?.Message) reason = [fault.Message, fault.Detail].filter(Boolean).join(": ");
    } catch {
      // Not JSON; keep the raw text.
    }
    throw new Error(`QuickBooks API ${res.status}: ${reason}`);
  }
  return (await res.json()) as T;
}

export async function fetchCompanyName(): Promise<string | null> {
  const data = await qboFetch<{ CompanyInfo?: { CompanyName?: string } }>(
    "/companyinfo/{realmId}",
  );
  return data.CompanyInfo?.CompanyName ?? null;
}

// Revoke the refresh token at Intuit (best effort) and forget the connection.
export async function disconnect() {
  const connection = await getConnection();
  if (!connection) return;
  const config = qboConfig();
  if (config) {
    try {
      await fetch(REVOKE_URL, {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64")}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ token: decryptToken(connection.refreshTokenEnc) }),
        cache: "no-store",
      });
    } catch {
      // Still remove it locally; an unrevoked token expires on its own.
    }
  }
  await prisma.qboConnection.deleteMany({});
}
