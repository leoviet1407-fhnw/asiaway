import { CORS, json, oauthUrls, publicOrigin } from '@/server/mcp/urls';

/** RFC 8414: the sign-in endpoints for the MCP connector. */
export function GET(req: Request) {
  const u = oauthUrls(publicOrigin(req));
  return json({
    issuer: u.issuer,
    authorization_endpoint: u.authorize,
    token_endpoint: u.token,
    registration_endpoint: u.register,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: ['roster'],
  });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
