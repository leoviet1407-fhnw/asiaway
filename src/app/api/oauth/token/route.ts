import { OAuthError, exchangeToken } from '@/server/auth/oauth';
import { db } from '@/server/db';
import { CORS, json } from '@/server/mcp/urls';

export const dynamic = 'force-dynamic';

/** Token endpoint: code + PKCE for the first token, then rotating refresh tokens. */
export async function POST(req: Request) {
  const type = req.headers.get('content-type') ?? '';
  let form: Record<string, string> = {};
  if (type.includes('application/json')) {
    form = Object.fromEntries(Object.entries((await req.json().catch(() => ({}))) as Record<string, unknown>).map(([k, v]) => [k, String(v)]));
  } else {
    form = Object.fromEntries(new URLSearchParams(await req.text()));
  }
  try {
    return json(await exchangeToken(await db(), form));
  } catch (error) {
    if (error instanceof OAuthError) return json(error.toJSON(), error.status);
    throw error;
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
