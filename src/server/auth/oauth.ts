import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { and, eq, gt, isNull, lt } from 'drizzle-orm';
import type { Principal } from '../../domain/roles';
import type { AppDatabase } from '../db/client';
import { oauthClients, oauthCodes, oauthTokens } from '../db/schema';
import { loadPrincipalForUser } from './session';

/**
 * OAuth 2.1 for the MCP connector, the way Claude and ChatGPT expect it:
 * dynamic client registration, authorization code + PKCE (S256), public clients,
 * short access tokens and rotating refresh tokens. The token acts as the person who
 * signed in, so the assistant has exactly that person's rights in the app.
 * Codes and tokens are stored only as SHA-256.
 */
export const ACCESS_TOKEN_SECONDS = 60 * 60;
export const REFRESH_TOKEN_DAYS = 60;
const CODE_SECONDS = 10 * 60;

export class OAuthError extends Error {
  constructor(
    readonly error: 'invalid_request' | 'invalid_client' | 'invalid_grant' | 'unsupported_grant_type' | 'invalid_redirect_uri' | 'invalid_client_metadata',
    readonly description: string,
    readonly status = 400,
  ) {
    super(description);
  }
  toJSON() {
    return { error: this.error, error_description: this.description };
  }
}

const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const random = () => randomBytes(32).toString('base64url');

/** https everywhere; plain http only for a local test client. */
export function isAllowedRedirectUri(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  } catch {
    return false;
  }
}

/** RFC 7591: an assistant registers itself and gets a client id (no secret: it is a public client). */
export async function registerClient(db: AppDatabase, body: unknown, now = new Date()) {
  const meta = (body ?? {}) as { redirect_uris?: unknown; client_name?: unknown };
  const uris = Array.isArray(meta.redirect_uris) ? meta.redirect_uris.filter((u): u is string => typeof u === 'string') : [];
  if (uris.length === 0 || uris.length > 10) throw new OAuthError('invalid_redirect_uri', 'redirect_uris is required (1 to 10 entries).');
  if (!uris.every(isAllowedRedirectUri)) throw new OAuthError('invalid_redirect_uri', 'Every redirect URI must use https.');
  const name = typeof meta.client_name === 'string' && meta.client_name.trim() ? meta.client_name.trim().slice(0, 100) : 'KI-Assistent';
  const id = `aw_${randomBytes(16).toString('hex')}`;
  await db.insert(oauthClients).values({ id, name, redirectUris: uris, createdAt: now });
  return {
    client_id: id,
    client_name: name,
    redirect_uris: uris,
    client_id_issued_at: Math.floor(now.getTime() / 1000),
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  };
}

export async function getClient(db: AppDatabase, clientId: string) {
  const [row] = await db.select().from(oauthClients).where(eq(oauthClients.id, clientId)).limit(1);
  return row ?? null;
}

export interface AuthorizeRequest {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  responseType: string;
}

/** Checks the sign-in request before the person is asked; returns the client to show its name. */
export async function checkAuthorizeRequest(db: AppDatabase, r: AuthorizeRequest) {
  const client = r.clientId ? await getClient(db, r.clientId) : null;
  if (!client) throw new OAuthError('invalid_client', 'Unknown client.');
  // Never redirect to an address the client did not register
  if (!client.redirectUris.includes(r.redirectUri)) throw new OAuthError('invalid_redirect_uri', 'redirect_uri is not registered for this client.');
  if (r.responseType !== 'code') throw new OAuthError('invalid_request', 'response_type must be code.');
  if (r.codeChallengeMethod !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(r.codeChallenge)) throw new OAuthError('invalid_request', 'PKCE with S256 is required.');
  return client;
}

/** The person agreed: a one-time code, valid ten minutes. */
export async function createCode(db: AppDatabase, p: Principal, r: AuthorizeRequest, now = new Date()): Promise<string> {
  await checkAuthorizeRequest(db, r);
  const code = random();
  await db.insert(oauthCodes).values({
    codeHash: sha(code),
    clientId: r.clientId,
    userId: p.userId,
    redirectUri: r.redirectUri,
    codeChallenge: r.codeChallenge,
    expiresAt: new Date(now.getTime() + CODE_SECONDS * 1000),
  });
  return code;
}

async function issueTokens(db: AppDatabase, clientId: string, userId: string, now: Date) {
  const access = random();
  const refresh = random();
  await db.insert(oauthTokens).values([
    { tokenHash: sha(access), kind: 'access', clientId, userId, expiresAt: new Date(now.getTime() + ACCESS_TOKEN_SECONDS * 1000), createdAt: now },
    { tokenHash: sha(refresh), kind: 'refresh', clientId, userId, expiresAt: new Date(now.getTime() + REFRESH_TOKEN_DAYS * 86400_000), createdAt: now },
  ]);
  // Expired tokens of this person are cleaned up on the way
  await db.delete(oauthTokens).where(and(eq(oauthTokens.userId, userId), lt(oauthTokens.expiresAt, now)));
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TOKEN_SECONDS, refresh_token: refresh, scope: 'roster' };
}

const pkceMatches = (verifier: string, challenge: string) => {
  const actual = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
  const expected = Buffer.from(challenge);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};

/** The token endpoint: authorization_code (with PKCE) or refresh_token (rotating). */
export async function exchangeToken(db: AppDatabase, form: Record<string, string | undefined>, now = new Date()) {
  const clientId = form.client_id ?? '';
  if (form.grant_type === 'authorization_code') {
    const code = form.code ?? '';
    const [row] = code ? await db.select().from(oauthCodes).where(eq(oauthCodes.codeHash, sha(code))).limit(1) : [];
    if (!row || row.usedAt || row.expiresAt <= now) throw new OAuthError('invalid_grant', 'The code is invalid or expired.');
    if (row.clientId !== clientId || row.redirectUri !== form.redirect_uri) throw new OAuthError('invalid_grant', 'The code was issued to another client.');
    if (!form.code_verifier || !pkceMatches(form.code_verifier, row.codeChallenge)) throw new OAuthError('invalid_grant', 'PKCE verification failed.');
    // One use only: a second try with the same code fails
    const used = await db.update(oauthCodes).set({ usedAt: now }).where(and(eq(oauthCodes.codeHash, row.codeHash), isNull(oauthCodes.usedAt))).returning({ h: oauthCodes.codeHash });
    if (used.length === 0) throw new OAuthError('invalid_grant', 'The code was already used.');
    if (!(await loadPrincipalForUser(db, row.userId))) throw new OAuthError('invalid_grant', 'The account is switched off.');
    return issueTokens(db, row.clientId, row.userId, now);
  }
  if (form.grant_type === 'refresh_token') {
    const token = form.refresh_token ?? '';
    const [row] = token
      ? await db.select().from(oauthTokens).where(and(eq(oauthTokens.tokenHash, sha(token)), eq(oauthTokens.kind, 'refresh'), gt(oauthTokens.expiresAt, now))).limit(1)
      : [];
    if (!row || row.clientId !== clientId) throw new OAuthError('invalid_grant', 'The refresh token is invalid or expired.');
    if (!(await loadPrincipalForUser(db, row.userId))) throw new OAuthError('invalid_grant', 'The account is switched off.');
    await db.delete(oauthTokens).where(eq(oauthTokens.tokenHash, row.tokenHash)); // rotate
    return issueTokens(db, row.clientId, row.userId, now);
  }
  throw new OAuthError('unsupported_grant_type', 'Use authorization_code or refresh_token.');
}

/** The person behind a Bearer token, or null. A switched-off account stops working at once. */
export async function principalFromAccessToken(db: AppDatabase, token: string | undefined, now = new Date()): Promise<Principal | null> {
  if (!token) return null;
  const [row] = await db
    .select()
    .from(oauthTokens)
    .where(and(eq(oauthTokens.tokenHash, sha(token)), eq(oauthTokens.kind, 'access'), gt(oauthTokens.expiresAt, now)))
    .limit(1);
  if (!row) return null;
  return loadPrincipalForUser(db, row.userId);
}

/** Disconnects every assistant of a person (all their tokens). */
export async function revokeAll(db: AppDatabase, userId: string): Promise<number> {
  const rows = await db.delete(oauthTokens).where(eq(oauthTokens.userId, userId)).returning({ h: oauthTokens.tokenHash });
  return rows.length;
}

/** Which assistants a person has connected (for the "Mehr" page). */
export async function listConnections(db: AppDatabase, userId: string, now = new Date()) {
  const rows = await db
    .select({ clientId: oauthTokens.clientId, name: oauthClients.name, createdAt: oauthTokens.createdAt })
    .from(oauthTokens)
    .innerJoin(oauthClients, eq(oauthClients.id, oauthTokens.clientId))
    .where(and(eq(oauthTokens.userId, userId), eq(oauthTokens.kind, 'refresh'), gt(oauthTokens.expiresAt, now)));
  const byClient = new Map<string, { name: string; since: Date }>();
  for (const r of rows) if (!byClient.has(r.clientId) || byClient.get(r.clientId)!.since < r.createdAt) byClient.set(r.clientId, { name: r.name, since: r.createdAt });
  return [...byClient.values()];
}
