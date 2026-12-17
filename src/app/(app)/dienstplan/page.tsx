import Link from 'next/link';
import { headers } from 'next/headers';
import { formatTime, mondayOf, addDays, stationsOf, ROSTER_SITES, isFrozen, firstPlannableWeek } from '@/domain/roster';
import { isPlanner } from '@/domain/roles';
import { formatDay, todayIso } from '@/lib/dates';
import { withBase } from '@/lib/base-path';
import { requirePrincipal } from '@/server/auth/current';
import { db } from '@/server/db';
import { getProfile, getWeekView, listMyShifts, sitesFor } from '@/server/services/roster-service';
import { listGaps } from '@/server/services/suggest-service';
import { Icon } from '@/components/Icon';
import { GapPanel } from './GapPanel';
import { SharePdfButton } from './SharePdfButton';
import { CalendarConnect } from './CalendarConnect';
import { getCalendarToken } from '@/server/services/calendar-service';
import { WeekPlanner } from './WeekPlanner';
import { getT } from '@/i18n/server';

export async function generateMetadata() {
  const t = await getT();
  return { title: t('Dienstplan') };
}

/**
 * A short fingerprint of everything the PDF shows. When a shift, holiday or person changes, it
 * changes too, so the share button loads the PDF again instead of sharing an old copy.
 */
function planVersion(view: { shifts: readonly { id: string; userId: string | null; date: string; startMin: number; endMin: number; breakMin: number; station: string; roleLabel: string | null }[]; absences: readonly { id?: string; userId: string; startDate: string; endDate: string; type: string }[]; people: readonly { userId: string; name: string }[]; elsewhere: readonly { id: string; date: string; startMin: number; endMin: number }[] }): string {
  const text = [
    ...view.shifts.map((s) => `${s.id}:${s.userId}:${s.date}:${s.startMin}:${s.endMin}:${s.breakMin}:${s.station}:${s.roleLabel ?? ''}`),
    ...view.absences.map((a) => `a${a.id ?? ''}:${a.userId}:${a.startDate}:${a.endDate}:${a.type}`),
    ...view.people.map((x) => `p${x.userId}:${x.name}`),
    ...view.elsewhere.map((e) => `e${e.id}:${e.date}:${e.startMin}:${e.endMin}`),
  ]
    .sort()
    .join('|');
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `${text.length}-${(h >>> 0).toString(36)}`;
}

export default async function RosterPage({ searchParams }: { searchParams: Promise<{ site?: string; woche?: string }> }) {
  const t = await getT();
  const p = await requirePrincipal();
  const params = await searchParams;
  const database = await db();
  const sites = await sitesFor(database, p);
  const planner = isPlanner(p);
  const profile = await getProfile(database, p.userId);

  if (sites.length === 0) {
    return (
      <div className="mx-auto max-w-md space-y-3">
        <h1 className="text-2xl">{t('Dienstplan')}</h1>
        <p className="card">{t('Sie sind noch keinem Team zugeordnet. Bitte bei der Leitung melden.')}</p>
      </div>
    );
  }
  const site = sites.find((s) => s.id === params.site) ?? sites.find((s) => s.id === profile?.site) ?? sites[0]!;
  const today = todayIso();
  // The Leitung opens the first week that can still be planned (next week); staff see the current week
  const week = mondayOf(params.woche && /^\d{4}-\d{2}-\d{2}$/.test(params.woche) ? params.woche : planner ? firstPlannableWeek(today) : today);
  const view = await getWeekView(database, p, site.id, week);
  const mine = profile ? await listMyShifts(database, p, today, addDays(today, 14)) : [];
  const frozen = isFrozen(week, today); // the current and past weeks are planned already
  // After publishing the Leitung still changes single shifts of the running week, from today on
  const over = addDays(week, 6) < today;
  const running = frozen && !over;
  const gaps = planner && !view.hidden && !frozen ? await listGaps(database, p, site.id, week) : [];
  const href = (w: string, s = site.id) => `/dienstplan?site=${s}&woche=${w}`;
  // Private calendar link (Apple / Google Calendar) for people on the roster
  let calendarUrl: string | null = null;
  if (profile) {
    const h = await headers();
    const host = h.get('host');
    const proto = h.get('x-forwarded-proto') ?? (host?.startsWith('localhost') ? 'http' : 'https');
    if (host) calendarUrl = `${proto}://${host}${withBase(`/kalender/${await getCalendarToken(database, p.userId)}.ics`)}`;
  }
  const station = (s: string) => stationsOf(site.id).find((x) => x.name === s);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl">{t('Dienstplan')}</h1>
        <div className="flex flex-wrap gap-2">
          {profile && (
            <Link href="/dienstplan/verfuegbarkeit" className="btn-secondary min-h-0 px-3 py-1.5 text-sm">
              {t('Ferien')}
            </Link>
          )}
          {profile && (
            <Link href="/dienstplan/stunden" className="btn-secondary min-h-0 px-3 py-1.5 text-sm">
              {t('Meine Stunden')}
            </Link>
          )}
          {planner && (
            <Link href="/dienstplan/bedarf" className="btn-secondary min-h-0 px-3 py-1.5 text-sm">
              {t('Bedarf')}
            </Link>
          )}
          {planner && (
            <Link href="/dienstplan/uebersicht" className="btn-secondary min-h-0 px-3 py-1.5 text-sm">
              {t('Übersicht')}
            </Link>
          )}
          {planner && (
            <Link href="/dienstplan/team" className="btn-secondary min-h-0 px-3 py-1.5 text-sm">
              {t('Mitarbeiter')}
            </Link>
          )}
        </div>
      </div>

      {mine.length > 0 && (
        <section className="card">
          <h2 className="mb-2 text-lg">{t('Meine nächsten Schichten')}</h2>
          <ul className="divide-y divide-surface-line">
            {mine.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-1.5">
                <span className="font-medium text-navy">{formatDay(s.date, t.lang)}</span>
                <span className="rounded px-2 py-0.5 text-sm font-semibold" style={{ background: station(s.station)?.color ?? '#e3e1df', color: station(s.station)?.textColor ?? '#09141d' }}>
                  {formatTime(s.startMin)}–{formatTime(s.endMin)} · {s.roleLabel ?? s.station}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {calendarUrl && <CalendarConnect httpsUrl={calendarUrl} />}

      {/* everyone who works at more than one restaurant switches between their schedules */}
      {sites.length > 1 && (
        <div className="flex gap-2">
          {sites.map((s) => (
            <Link key={s.id} href={href(week, s.id)} className={`chip px-3 py-1 ${s.id === site.id ? 'bg-brand-600 text-white' : 'bg-white text-charcoal ring-1 ring-surface-line'}`}>
              {s.name}
            </Link>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <Link href={href(addDays(week, -7))} className="btn-secondary px-3" aria-label={t('Vorwoche')}>←</Link>
        <div className="text-center">
          <div className="font-semibold text-navy">{t('Woche ab')} {formatDay(week, t.lang)}</div>
          <div className="text-xs text-charcoal-muted">{site.name}</div>
        </div>
        <Link href={href(addDays(week, 7))} className="btn-secondary px-3" aria-label={t('Folgewoche')}>→</Link>
      </div>

      {view.hidden ? (
        <p className="card text-charcoal-muted">{t('Diese Woche ist noch nicht veröffentlicht.')}</p>
      ) : (
        <>
          <WeekPlanner
            site={site.id}
            weekStart={week}
            status={view.status}
            people={view.people}
            shifts={view.shifts}
            availability={view.availability}
            absences={view.absences}
            violations={view.violations}
            elsewhere={view.elsewhere}
            editable={planner && !over}
            running={running}
            lockedBefore={today}
          />
          {planner && running && <p className="rounded-btn bg-navy-50 p-3 text-sm text-navy">{t('Laufende Woche: Schichten ab heute können Sie weiter ändern, auch wenn die Woche veröffentlicht ist. Vergangene Tage bleiben, wie sie waren.')}</p>}
          {planner && over && <p className="rounded-btn bg-navy-50 p-3 text-sm text-navy">{t('Diese Woche ist vorbei. Geleistete Stunden korrigieren Sie unter „Stunden“.')}</p>}
          {planner && !frozen && <GapPanel site={site.id} gaps={gaps} />}
          {view.status === 'PUBLISHED' && <SharePdfButton url={withBase(`/dienstplan/pdf?site=${site.id}&woche=${week}`)} fileName={`Asiaway-Service-${week}-${site.name}.pdf`} version={planVersion(view)} />}
          {/* a draft cannot be shared yet; the Leitung can still look at it as PDF before publishing */}
          {view.status !== 'PUBLISHED' && planner && (
            <a href={withBase(`/dienstplan/pdf?site=${site.id}&woche=${week}`)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-charcoal-muted hover:text-navy">
              <Icon name="eye" className="h-4 w-4" /> {t('Entwurf als PDF ansehen')}
            </a>
          )}
        </>
      )}
    </div>
  );
}
