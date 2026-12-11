import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { principalFromAccessToken } from '@/server/auth/oauth';
import { db } from '@/server/db';
import { buildMcpServer } from '@/server/mcp/tools';
import { CORS, json, oauthUrls, publicOrigin } from '@/server/mcp/urls';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * The MCP connector for Claude and ChatGPT (Streamable HTTP, stateless).
 * Without a valid Bearer token the answer is 401 with the address of the sign-in metadata,
 * which is how the assistant knows to start the OAuth sign-in.
 */
async function handle(req: Request): Promise<Response> {
  const auth = req.headers.get('authorization') ?? '';
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : undefined;
  const database = await db();
  const principal = await principalFromAccessToken(database, token);
  if (!principal) {
    const u = oauthUrls(publicOrigin(req));
    return json(
      { error: 'invalid_token', error_description: 'Sign in with your AsiaWay Staff login.' },
      401,
      { 'WWW-Authenticate': `Bearer realm="asiaway-staff", resource_metadata="${u.resourceMetadata}"${token ? ', error="invalid_token"' : ''}` },
    );
  }
  // Stateless: a fresh server per request, so it runs on any serverless instance
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = buildMcpServer(database, principal);
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(req);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  } finally {
    void server.close();
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
