import { withBase } from '../../lib/base-path';

/**
 * The public address of the app as the assistants see it. APP_URL wins when set
 * (e.g. https://staff.asiaway.ch); otherwise the forwarded host of the request.
 */
export function publicOrigin(req: Request): string {
  const fixed = process.env.APP_URL?.replace(/\/+$/, '');
  if (fixed) return fixed;
  const url = new URL(req.url);
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? url.host;
  const proto = req.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '');
  return `${proto}://${host}`;
}

export const MCP_PATH = '/api/mcp';

export function oauthUrls(origin: string) {
  return {
    issuer: origin,
    resource: `${origin}${withBase(MCP_PATH)}`,
    resourceMetadata: `${origin}/.well-known/oauth-protected-resource${withBase(MCP_PATH)}`,
    authorize: `${origin}${withBase('/oauth/authorize')}`,
    token: `${origin}${withBase('/api/oauth/token')}`,
    register: `${origin}${withBase('/api/oauth/register')}`,
  };
}

/** The assistants call these from their own servers; browsers (MCP Inspector) need CORS. */
export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
  'Cache-Control': 'no-store',
};

export const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS, ...extra } });
