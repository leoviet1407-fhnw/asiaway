'use server';

import { OAuthError, checkAuthorizeRequest, createCode, type AuthorizeRequest } from '@/server/auth/oauth';
import { currentPrincipal } from '@/server/auth/current';
import { db } from '@/server/db';
import { audit } from '@/server/audit';

/**
 * The person allows or refuses the assistant. Returns the address to go back to;
 * the browser navigates there itself (a form redirect to another site is blocked by the CSP).
 */
export async function decideAction(r: AuthorizeRequest & { state: string }, allow: boolean): Promise<{ url?: string; error?: string }> {
  const p = await currentPrincipal();
  if (!p) return { error: 'Bitte zuerst anmelden.' };
  const database = await db();
  try {
    const client = await checkAuthorizeRequest(database, r);
    const back = new URL(r.redirectUri);
    if (r.state) back.searchParams.set('state', r.state);
    if (!allow) {
      back.searchParams.set('error', 'access_denied');
      return { url: back.toString() };
    }
    back.searchParams.set('code', await createCode(database, p, r));
    await audit(database, p.userId, 'mcp.connect', 'oauth_client', client.id, { name: client.name });
    return { url: back.toString() };
  } catch (error) {
    if (error instanceof OAuthError) return { error: error.description };
    throw error;
  }
}
