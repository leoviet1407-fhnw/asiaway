import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Principal } from '@/domain/roles';
import type { AppDatabase } from '@/server/db/client';
import { users } from '@/server/db/schema';
import { loadPrincipalForUser } from '@/server/auth/session';
import { createCode, exchangeToken, isAllowedRedirectUri, principalFromAccessToken, registerClient, revokeAll } from '@/server/auth/oauth';
import { seedSampleData } from '@/server/seed/sample-data';
import { buildMcpServer } from '@/server/mcp/tools';
import { publishWeek, saveProfile } from '@/server/services/roster-service';
import { createTestDatabase } from '../helpers/db';

const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
const now = new Date('2026-12-11T09:00:00Z');
const NEXT_WEEK = '2026-12-21'; // first plannable week on 11 Dec is 14 Dec; use the week after

const pkce = () => {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
};

describe('MCP connector: sign-in (OAuth 2.1 + PKCE)', () => {
  let db: AppDatabase;
  let close: () => Promise<void>;
  let staff: Principal;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    await seedSampleData(db, { password: 'test-password', withOrders: false });
    const [u] = await db.select().from(users).where(eq(users.email, 'winti-vn@asiaway.test'));
    staff = (await loadPrincipalForUser(db, u!.id))!;
  }, 60_000);
  afterAll(async () => close());

  it('accepts only https (or localhost) redirect addresses', async () => {
    expect(isAllowedRedirectUri(REDIRECT)).toBe(true);
    expect(isAllowedRedirectUri('http://localhost:6274/cb')).toBe(true);
    expect(isAllowedRedirectUri('http://evil.example/cb')).toBe(false);
    await expect(registerClient(db, { redirect_uris: ['http://evil.example/cb'] })).rejects.toMatchObject({ error: 'invalid_redirect_uri' });
  });

  it('registers, signs in, gets a token that acts as the person, refreshes, and can be revoked', async () => {
    const client = await registerClient(db, { client_name: 'Claude', redirect_uris: [REDIRECT] }, now);
    const { verifier, challenge } = pkce();
    const request = { clientId: client.client_id, redirectUri: REDIRECT, codeChallenge: challenge, codeChallengeMethod: 'S256', responseType: 'code' };
    // An address that was not registered is refused before anyone is asked
    await expect(createCode(db, staff, { ...request, redirectUri: 'https://other.example/cb' }, now)).rejects.toMatchObject({ error: 'invalid_redirect_uri' });
    const code = await createCode(db, staff, request, now);
    // Wrong PKCE verifier fails
    await expect(exchangeToken(db, { grant_type: 'authorization_code', code, client_id: client.client_id, redirect_uri: REDIRECT, code_verifier: 'x'.repeat(43) }, now)).rejects.toMatchObject({ error: 'invalid_grant' });
    const tokens = await exchangeToken(db, { grant_type: 'authorization_code', code, client_id: client.client_id, redirect_uri: REDIRECT, code_verifier: verifier }, now);
    expect(tokens.token_type).toBe('Bearer');
    // The code works only once
    await expect(exchangeToken(db, { grant_type: 'authorization_code', code, client_id: client.client_id, redirect_uri: REDIRECT, code_verifier: verifier }, now)).rejects.toMatchObject({ error: 'invalid_grant' });
    expect((await principalFromAccessToken(db, tokens.access_token, now))?.userId).toBe(staff.userId);
    expect(await principalFromAccessToken(db, 'wrong', now)).toBeNull();
    // Access tokens expire after an hour; the refresh token gives a new pair and is used up
    expect(await principalFromAccessToken(db, tokens.access_token, new Date(now.getTime() + 2 * 3600_000))).toBeNull();
    const again = await exchangeToken(db, { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: client.client_id }, now);
    expect((await principalFromAccessToken(db, again.access_token, now))?.userId).toBe(staff.userId);
    await expect(exchangeToken(db, { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: client.client_id }, now)).rejects.toMatchObject({ error: 'invalid_grant' });
    // Disconnecting ends every token at once
    expect(await revokeAll(db, staff.userId)).toBeGreaterThan(0);
    expect(await principalFromAccessToken(db, again.access_token, now)).toBeNull();
  });
});

describe('MCP connector: roster tools', () => {
  let db: AppDatabase;
  let close: () => Promise<void>;
  let planner: Principal;
  let staff: Principal;
  const principal = async (email: string) => {
    const [u] = await db.select().from(users).where(eq(users.email, email));
    return (await loadPrincipalForUser(db, u!.id))!;
  };
  const connect = async (p: Principal) => {
    const server = buildMcpServer(db, p, () => now);
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '1' });
    await Promise.all([server.connect(a), client.connect(b)]);
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const r = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
      return { error: r.isError === true, text: r.content[0]!.text, data: r.isError ? null : JSON.parse(r.content[0]!.text) };
    };
    return { client, call };
  };

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    await seedSampleData(db, { password: 'test-password', withOrders: false });
    planner = await principal('besteller@asiaway.test');
    staff = await principal('winti-vn@asiaway.test');
    await saveProfile(db, planner, staff.userId, { site: 'winterthur', employmentType: 'PART_TIME', pensumPercent: 80, active: true });
  }, 60_000);
  afterAll(async () => close());

  it('staff only get their own tools; planners also get the planning tools', async () => {
    const names = async (p: Principal) => (await (await connect(p)).client.listTools()).tools.map((t) => t.name).sort();
    const own = ['get_my_hours', 'get_my_shifts', 'get_week', 'request_holiday', 'request_shift_change', 'whoami'];
    expect(await names(staff)).toEqual(own);
    expect(await names(planner)).toEqual([...own, 'delete_shift', 'find_gaps', 'list_open_requests', 'list_team', 'save_shift', 'suggest_week'].sort());
  });

  it('a planner plans a draft week, but cannot touch a published one', async () => {
    const { call } = await connect(planner);
    const team = (await call('list_team', { site: 'winterthur' })).data as { id: string; name: string }[];
    const person = team.find((m) => m.id === staff.userId)!;
    const week = (await call('get_week', { site: 'winterthur', week: NEXT_WEEK })).data;
    expect(week.status).toBe('DRAFT');
    const saved = await call('save_shift', { site: 'winterthur', date: NEXT_WEEK, personId: person.id, start: '10:30', end: '14:30', station: week.stations[0] });
    expect(saved.error).toBe(false);
    const after = (await call('get_week', { site: 'winterthur', week: NEXT_WEEK })).data;
    expect(after.shifts.find((s: { id: string }) => s.id === saved.data.id)).toMatchObject({ person: person.name, start: '10:30', end: '14:30' });
    // App rules still apply: an unknown station is refused with a readable message
    const bad = await call('save_shift', { site: 'winterthur', date: NEXT_WEEK, personId: person.id, start: '17:00', end: '21:00', station: 'Mond' });
    expect(bad.error).toBe(true);
    // After publishing in the app, the assistant can no longer change that week
    await publishWeek(db, planner, 'winterthur', NEXT_WEEK, now);
    const locked = await call('delete_shift', { id: saved.data.id });
    expect(locked.error).toBe(true);
    expect(locked.text).toMatch(/published/);
  });

  it('staff see their published shifts and can ask for holiday, but cannot plan', async () => {
    const { call } = await connect(staff);
    const me = (await call('whoami')).data;
    expect(me).toMatchObject({ name: staff.name, isPlanner: false, homeSite: 'winterthur' });
    const mine = (await call('get_my_shifts', { from: NEXT_WEEK, to: NEXT_WEEK })).data;
    expect(mine).toHaveLength(1);
    const holiday = await call('request_holiday', { startDate: '2027-02-01', endDate: '2027-02-03' });
    expect(holiday.data).toMatchObject({ status: 'REQUESTED' });
    // Planning tools are not even offered; calling one anyway fails
    const r = await call('save_shift', { site: 'winterthur', date: NEXT_WEEK, personId: null, start: '10:00', end: '14:00', station: 'x' });
    expect(r.error).toBe(true);
  });
});
