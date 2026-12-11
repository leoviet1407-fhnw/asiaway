import { CORS, json, oauthUrls, publicOrigin } from '@/server/mcp/urls';

/** RFC 9728: tells Claude / ChatGPT where to sign in for the MCP connector. */
export function GET(req: Request) {
  const u = oauthUrls(publicOrigin(req));
  return json({ resource: u.resource, authorization_servers: [u.issuer], bearer_methods_supported: ['header'], scopes_supported: ['roster'], resource_name: 'AsiaWay Staff – Dienstplan' });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
