import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { DomainError } from '../../domain/errors';
import { formatOvertime } from '../../domain/hours';
import { isPlanner, type Principal } from '../../domain/roles';
import { EMPLOYMENT_LABEL, ROSTER_SITES, addDays, firstPlannableWeek, formatTime, mondayOf, parseTime, requiredBreakMin, stationsOf } from '../../domain/roster';
import { todayIso } from '../../lib/dates';
import type { AppDatabase } from '../db/client';
import { rosterWeeks, shifts } from '../db/schema';
import { requestChange } from '../services/change-request-service';
import { getMonthHours, getVacationBalance } from '../services/hours-service';
import { getSiteDays } from '../services/pattern-service';
import { deleteShift, getProfile, getWeekView, listMyShifts, listPendingAbsences, listTeam, requestAbsence, saveShift, sitesFor } from '../services/roster-service';
import { pensumTier } from '../../domain/suggest';
import { listGaps, suggestWeek } from '../services/suggest-service';

/**
 * The roster tools Claude / ChatGPT get through the MCP connector. Every tool calls the
 * app's own services with the signed-in person, so the same rights and rules apply as
 * in the app. The assistant only ever changes DRAFT weeks; publishing stays in the app.
 */
const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const ok = (data: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(data) }] });
const fail = (message: string): CallToolResult => ({ content: [{ type: 'text', text: message }], isError: true });

/** Runs a tool; rule violations come back as a readable error the assistant can act on. */
async function run(fn: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    return ok(await fn());
  } catch (error) {
    if (error instanceof DomainError) return fail(`${error.code}: ${error.message}`);
    if (error instanceof ToolError) return fail(error.message);
    throw error;
  }
}

class ToolError extends Error {}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
const time = z.string().regex(/^\d{1,2}[:.]\d{2}$/, 'HH:MM');
const siteId = z.enum(ROSTER_SITES.map((s) => s.id) as [string, ...string[]]);
const minutes = (v: string) => {
  const m = parseTime(v);
  if (m === null) throw new ToolError(`Invalid time: ${v}`);
  return m;
};
const weekday = (iso: string) => WEEKDAYS[(new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7]!;

async function requireDraft(db: AppDatabase, site: string, date: string) {
  const [week] = await db.select().from(rosterWeeks).where(and(eq(rosterWeeks.site, site), eq(rosterWeeks.weekStart, mondayOf(date)))).limit(1);
  if (week?.status === 'PUBLISHED') {
    throw new ToolError(`The week of ${mondayOf(date)} in ${site} is already published. Published weeks are changed in the app (Dienstplan), not by the assistant.`);
  }
}

export function buildMcpServer(db: AppDatabase, p: Principal, now = () => new Date()): McpServer {
  const server = new McpServer(
    { name: 'asiaway-staff', version: '1.0.0' },
    {
      instructions:
        'AsiaWay Staff: staff schedule (Dienstplan) of the AsiaWay restaurants Oerlikon and Winterthur. ' +
        'All tools act as the signed-in person with their rights. Dates are YYYY-MM-DD, times HH:MM (24 h, Europe/Zurich). ' +
        'Weeks start on Monday. Planners can only edit DRAFT weeks; they publish in the app themselves. ' +
        'Before planning, read get_week and list_team, and check find_gaps afterwards. Tool errors explain which rule was broken. ' +
        'RULE: always give shifts to staff with a Pensum (FULL_TIME / PART_TIME contract) first, as long as they have hours left in their week; ' +
        'use Aushilfen (ON_CALL) and the Leitung (MANAGEMENT) only when no Pensum person can take the shift (holiday, unavailable, rest time, or their week is full). ' +
        'find_gaps lists candidates in this order and marks each with priority 1 (Pensum, hours open), 2 (no Pensum) or 3 (Pensum, week full).',
    },
  );
  const planner = isPlanner(p);

  // --- For everybody ---------------------------------------------------------------------------
  server.registerTool(
    'whoami',
    { title: 'Who am I', description: 'The signed-in person: name, roles, home restaurant and the restaurants whose schedule they can open.', inputSchema: {}, annotations: { readOnlyHint: true } },
    () =>
      run(async () => {
        const profile = await getProfile(db, p.userId);
        return {
          name: p.name,
          isPlanner: planner,
          roles: [...new Set(p.grants.map((g) => g.role))],
          homeSite: profile?.site ?? null,
          sites: (await sitesFor(db, p)).map((s) => ({ id: s.id, name: s.name })),
          today: todayIso(now()),
        };
      }),
  );

  server.registerTool(
    'get_my_shifts',
    { title: 'My shifts', description: 'My own published shifts at all restaurants. Defaults to today and the next 14 days.', inputSchema: { from: isoDate.optional(), to: isoDate.optional() }, annotations: { readOnlyHint: true } },
    ({ from, to }) =>
      run(async () => {
        const start = from ?? todayIso(now());
        const rows = await listMyShifts(db, p, start, to ?? addDays(start, 14));
        return rows.map((s) => ({ id: s.id, date: s.date, weekday: weekday(s.date), site: s.site, start: formatTime(s.startMin), end: formatTime(s.endMin), breakMin: s.breakMin, station: s.station }));
      }),
  );

  server.registerTool(
    'get_my_hours',
    { title: 'My hours and holidays', description: 'Hours worked in a month, target, difference to target (minus hours of a month that is not approved do not count), approved overtime balance and holidays left. Month as YYYY-MM, default this month.', inputSchema: { month: z.string().regex(/^\d{4}-\d{2}$/).optional() }, annotations: { readOnlyHint: true } },
    ({ month }) =>
      run(async () => {
        const m = month ?? todayIso(now()).slice(0, 7);
        const h = await getMonthHours(db, p, p.userId, m, now());
        const v = await getVacationBalance(db, p, p.userId, Number(m.slice(0, 4)));
        return {
          month: m,
          workedHours: +(h.totals.workedMinutes / 60).toFixed(2),
          targetHours: h.totals.targetMinutes === null ? null : +(h.totals.targetMinutes / 60).toFixed(2),
          differenceToTarget: h.totals.overtimeMinutes === null ? null : formatOvertime(h.totals.overtimeMinutes),
          overtimeBalanceYear: h.yearBalanceMinutes === null ? null : formatOvertime(h.yearBalanceMinutes),
          overtimeApproved: h.approved,
          holidays: { year: v.year, entitlement: v.entitlement + v.carry, taken: v.taken, requested: v.requested, left: v.remaining },
        };
      }),
  );

  server.registerTool(
    'get_week',
    {
      title: 'Week schedule',
      description:
        'The schedule of one restaurant for one week: people (with id, contract, pensum), shifts, holidays/sick leave and, for planners, availability, rule warnings and status (DRAFT or PUBLISHED). ' +
        'Staff only see published weeks. week = any date in the week (default: next plannable week for planners, this week for staff).',
      inputSchema: { site: siteId.optional(), week: isoDate.optional() },
      annotations: { readOnlyHint: true },
    },
    ({ site, week }) =>
      run(async () => {
        const profile = await getProfile(db, p.userId);
        const s = site ?? profile?.site ?? (await sitesFor(db, p))[0]?.id;
        if (!s) throw new ToolError('You are not on any team yet.');
        const monday = mondayOf(week ?? (planner ? firstPlannableWeek(todayIso(now())) : todayIso(now())));
        const v = await getWeekView(db, p, s, monday);
        if (v.hidden) return { site: s, weekStart: monday, status: v.status, hidden: true, note: 'This week is not published yet.' };
        const name = (id: string | null) => (id ? v.people.find((x) => x.userId === id)?.name ?? id : 'OPEN (nobody)');
        return {
          site: s,
          weekStart: monday,
          status: v.status,
          stations: stationsOf(s).map((x) => x.name),
          people: v.people.map((x) => ({ id: x.userId, name: x.name, contract: EMPLOYMENT_LABEL[x.employmentType], pensumPercent: x.pensumPercent })),
          shifts: v.shifts
            .sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin)
            .map((x) => ({ id: x.id, date: x.date, weekday: weekday(x.date), personId: x.userId, person: name(x.userId), start: formatTime(x.startMin), end: formatTime(x.endMin), breakMin: x.breakMin, station: x.station })),
          atOtherSite: v.elsewhere.map((x) => ({ date: x.date, person: name(x.userId), site: x.site, start: formatTime(x.startMin), end: formatTime(x.endMin) })),
          absences: v.absences.map((a) => ({ person: name(a.userId), from: a.startDate, to: a.endDate, type: a.type })),
          ...(planner
            ? {
                availability: v.availability.map((a) => ({ person: name(a.userId), date: a.date, kind: a.kind, from: a.fromMin === null ? null : formatTime(a.fromMin), to: a.toMin === null ? null : formatTime(a.toMin) })),
                warnings: v.violations.map((x) => ({ severity: x.severity, message: x.message })),
              }
            : {}),
        };
      }),
  );

  server.registerTool(
    'request_holiday',
    { title: 'Request holiday', description: 'Asks the management (Leitung) for holiday. Staff requests are decided in the app; a planner entering their own is approved at once.', inputSchema: { startDate: isoDate, endDate: isoDate, note: z.string().max(300).optional() } },
    ({ startDate, endDate, note }) =>
      run(async () => {
        const id = await requestAbsence(db, p, { userId: p.userId, startDate, endDate, type: 'VACATION', note: note ?? null }, now());
        return { id, status: planner ? 'APPROVED' : 'REQUESTED' };
      }),
  );

  server.registerTool(
    'request_shift_change',
    {
      title: 'Request a shift change',
      description: 'Asks the Leitung to change or cancel one of my published shifts (shiftId from get_my_shifts). For CHANGE give the new start and end.',
      inputSchema: { shiftId: z.string().uuid(), kind: z.enum(['CHANGE', 'CANCEL']), start: time.optional(), end: time.optional(), reason: z.string().min(3).max(300) },
    },
    ({ shiftId, kind, start, end, reason }) =>
      run(async () => {
        if (kind === 'CHANGE' && (!start || !end)) throw new ToolError('A change needs the new start and end time.');
        const id = await requestChange(db, p, { kind: kind === 'CHANGE' ? 'SHIFT_CHANGE' : 'SHIFT_CANCEL', shiftId, startMin: start ? minutes(start) : null, endMin: end ? minutes(end) : null, reason }, now());
        return { id, status: 'REQUESTED' };
      }),
  );

  if (!planner) return server;

  // --- For the Leitung (planners) ----------------------------------------------------------------
  server.registerTool(
    'list_team',
    {
      title: 'Team of a restaurant',
      description: 'Everyone who works at a restaurant: id, contract, pensum, home restaurant, other restaurants with the weekdays they work there, usual station and times, last working day.',
      inputSchema: { site: siteId },
      annotations: { readOnlyHint: true },
    },
    ({ site }) =>
      run(async () => {
        const team = await listTeam(db, site, { asOf: todayIso(now()) });
        const days = await getSiteDays(db, team.map((m) => m.userId));
        const daysAt = (id: string, s: string) => {
          const d = days.get(id)?.get(s);
          return d && d.length > 0 && d.length < 7 ? d.map((x) => WEEKDAYS[x - 1]) : 'every day';
        };
        return team.map((m) => ({
          id: m.userId,
          name: m.name,
          contract: EMPLOYMENT_LABEL[m.employmentType],
          pensumPercent: m.pensumPercent,
          homeSite: m.site,
          worksAt: [m.site, ...m.extraSites].map((s) => ({ site: s, days: daysAt(m.userId, s) })),
          usualStation: m.usualStation,
          usualTime: m.usualFromMin === null ? null : `${formatTime(m.usualFromMin)}–${formatTime(m.usualToMin!)}`,
          lastDay: m.lastDay,
        }));
      }),
  );

  server.registerTool(
    'find_gaps',
    { title: 'Gaps in a week', description: 'Lunch/Dinner services of a week that have fewer people than needed, with who could fill each one and at what time. Candidates come in priority order: Pensum staff with hours left first; take the first one that fits.', inputSchema: { site: siteId, week: isoDate }, annotations: { readOnlyHint: true } },
    ({ site, week }) =>
      run(async () => {
        const gaps = await listGaps(db, p, site, mondayOf(week));
        return gaps.map((g) => ({
          date: g.date,
          weekday: weekday(g.date),
          service: g.service,
          missing: g.missing,
          // already sorted: Pensum staff with open hours first
          candidates: g.candidates.map((c) => ({
            personId: c.userId,
            name: c.name,
            start: formatTime(c.startMin),
            end: formatTime(c.endMin),
            priority: pensumTier(c.leftMinutes !== null, c.leftMinutes) + 1,
            pensum: c.leftMinutes !== null,
            hoursLeftThisWeek: c.leftMinutes === null ? null : Math.round(c.leftMinutes / 15) / 4,
          })),
        }));
      }),
  );

  server.registerTool(
    'suggest_week',
    {
      title: 'Suggest a week (draft)',
      description: "Fills an EMPTY draft week with the app's own suggestion (needs, availability, contracts, rest times; Pensum staff first). Use it as a starting point, then adjust with save_shift / delete_shift. Does not publish.",
      inputSchema: { site: siteId, week: isoDate },
    },
    ({ site, week }) =>
      run(async () => {
        const monday = mondayOf(week);
        await requireDraft(db, site, monday);
        const r = await suggestWeek(db, p, site, monday, now());
        return { created: r.created, gaps: r.gaps };
      }),
  );

  server.registerTool(
    'save_shift',
    {
      title: 'Add or change a shift (draft only)',
      description:
        'Adds a shift, or changes one when id is given. Only in DRAFT weeks from next week on. personId from get_week/list_team, or null for an open shift. ' +
        'station must be one of the stations from get_week. The legal break is added automatically. Does not publish. ' +
        'Give the shift to a person with a Pensum who still has hours this week before an Aushilfe or the Leitung (see find_gaps priority).',
      inputSchema: { id: z.string().uuid().optional(), site: siteId, date: isoDate, personId: z.string().uuid().nullable(), start: time, end: time, station: z.string(), breakMin: z.number().int().min(0).max(180).optional() },
    },
    ({ id, site, date, personId, start, end, station, breakMin }) =>
      run(async () => {
        await requireDraft(db, site, date);
        if (id) {
          const [old] = await db.select().from(shifts).where(eq(shifts.id, id)).limit(1);
          if (!old) throw new ToolError('Shift not found.');
          await requireDraft(db, old.site, old.workDate);
        }
        const startMin = minutes(start);
        const endMin = minutes(end);
        const saved = await saveShift(db, p, { id, site, date, userId: personId, startMin, endMin, breakMin: breakMin ?? requiredBreakMin(startMin, endMin), station, roleLabel: null }, now());
        return { id: saved, saved: true };
      }),
  );

  server.registerTool(
    'delete_shift',
    { title: 'Delete a shift (draft only)', description: 'Removes a shift from a DRAFT week.', inputSchema: { id: z.string().uuid() }, annotations: { destructiveHint: true } },
    ({ id }) =>
      run(async () => {
        const [old] = await db.select().from(shifts).where(eq(shifts.id, id)).limit(1);
        if (!old) throw new ToolError('Shift not found.');
        await requireDraft(db, old.site, old.workDate);
        await deleteShift(db, p, id, now());
        return { deleted: true };
      }),
  );

  server.registerTool(
    'list_open_requests',
    { title: 'Open holiday requests', description: 'Holiday requests of a restaurant that wait for a decision (decided in the app).', inputSchema: { site: siteId }, annotations: { readOnlyHint: true } },
    ({ site }) =>
      run(async () => (await listPendingAbsences(db, p, site)).map((a) => ({ person: a.name, from: a.startDate, to: a.endDate, type: a.type, note: a.note }))),
  );

  return server;
}
