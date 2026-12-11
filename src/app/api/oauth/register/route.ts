import { OAuthError, registerClient } from '@/server/auth/oauth';
import { db } from '@/server/db';
import { CORS, json } from '@/server/mcp/urls';

export const dynamic = 'force-dynamic';

/** RFC 7591 dynamic client registration: Claude and ChatGPT register themselves here. */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    return json(await registerClient(await db(), body), 201);
  } catch (error) {
    if (error instanceof OAuthError) return json(error.toJSON(), error.status);
    throw error;
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
