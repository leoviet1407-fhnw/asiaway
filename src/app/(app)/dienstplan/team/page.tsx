import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ABSENCE_LABEL, EMPLOYMENT_LABEL, ROSTER_SITES, shiftMonth, stationsOf } from '@/domain/roster';
import { isAdmin, isPlanner } from '@/domain/roles';
import { formatDay, monthLabel, todayIso } from '@/lib/dates';
import { requirePrincipal } from '@/server/auth/current';
import { db } from '@/server/db';
import { listPendingAbsences, listTeam } from '@/server/services/roster-service';
import { AbsenceDecision, BalanceForm, NewMemberForm, ProfileForm } from './TeamForms';
import { formatOvertime, vacationNeedsAttention } from '@/domain/hours';
import { getSiteDays } from '@/server/services/pattern-service';
import { getYearlyBalance, teamBalances } from '@/server/services/hours-service';
import { getT } from '@/i18n/server';

export async function generateMetadata() {
  const t = await getT();
  return { title: t('Mitarbeiter') };
}

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

/**
 * Employee management for the Leitung: what needs a decision first (holidays, overtime),
 * then the team as a compact list; each person opens for editing.
 */
export default async function TeamPage({ searchParams }: { searchParams: Promise<{ site?: string; monat?: string }> }) {
  const t = await getT();
  const p = await requirePrincipal();
  if (!isPlanner(p)) redirect('/dienstplan');
  const params = await searchParams;
  const database = await db();
  const site = ROSTER_SITES.find((s) => s.id === params.site) ?? ROSTER_SITES[1]!;
  const today = todayIso();
  // Overtime is approved for a month that is over: last month by default
  const month = params.monat && /^\d{4}-\d{2}$/.test(params.monat) ? params.monat : shiftMonth(today.slice(0, 7), -1);
  const year = Number(today.slice(0, 4));
  const [balances, pending, team] = await Promise.all([
    teamBalances(database, p, site.id, month, today),
    listPendingAbsences(database, p, site.id),
    listTeam(database, site.id, { includeInactive: true }),
  ]);
  const siteDaysMap = await getSiteDays(database, team.map((m) => m.userId));
  const yearly = await Promise.all(team.map((m) => getYearlyBalance(database, m.userId, year)));
  const href = (m: string, s = site.id) => `/dienstplan/team?site=${s}&monat=${m}`;
  const balanceOf = new Map(balances.map((b) => [b.person.userId, b]));
  const overtime = balances.filter((b) => b.hours.overtimeToApprove > 0);
  const siteName = (id: string) => ROSTER_SITES.find((s) => s.id === id)?.name ?? id;
  const daysText = (userId: string, siteId: string) => {
    const d = siteDaysMap.get(userId)?.get(siteId);
    return d && d.length > 0 && d.length < 7 ? ` (${d.map((x) => t(WEEKDAYS[x - 1]!)).join(', ')})` : '';
  };
  const active = team.filter((m) => m.active);
  const inactive = team.filter((m) => !m.active);

  return (
    <div className="space-y-6 pb-8">
      <div>
        <Link href="/dienstplan" className="text-sm text-charcoal-muted hover:text-navy">{t('← Dienstplan')}</Link>
        <h1 className="mt-1 text-2xl">{t('Mitarbeiter')}</h1>
      </div>
      <div className="flex gap-2">
        {ROSTER_SITES.map((s) => (
          <Link key={s.id} href={href(month, s.id)} className={`chip px-3 py-1 ${s.id === site.id ? 'bg-brand-600 text-white' : 'bg-white text-charcoal ring-1 ring-surface-line'}`}>{s.name}</Link>
        ))}
      </div>

      {/* --- Decisions first --- */}
      <section className="space-y-3">
        <h2 className="h-site">{t('Zu entscheiden')}</h2>
        {pending.length === 0 && overtime.length === 0 && <p className="card text-sm text-charcoal-muted">{t('Nichts offen.')}</p>}
        {pending.length > 0 && (
          <ul className="divide-y divide-surface-line overflow-hidden rounded-btn border border-surface-line bg-white">
            {pending.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div>
                  <div className="font-semibold text-navy">{a.name} · {t(ABSENCE_LABEL[a.type])}</div>
                  <div className="text-sm">{formatDay(a.startDate, t.lang)}{a.endDate !== a.startDate && ` – ${formatDay(a.endDate, t.lang)}`}</div>
                </div>
                <AbsenceDecision id={a.id} startDate={a.startDate} endDate={a.endDate} />
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center justify-between gap-2">
          <Link href={href(shiftMonth(month, -1))} className="btn-secondary min-h-0 px-3 py-1" aria-label={t('Vormonat')}>←</Link>
          <span className="text-sm font-semibold text-navy">{t('Überstunden')} {monthLabel(month, t.lang)}</span>
          <Link href={href(shiftMonth(month, 1))} className="btn-secondary min-h-0 px-3 py-1" aria-label={t('Folgemonat')}>→</Link>
        </div>
        {overtime.length === 0 ? (
          <p className="text-sm text-charcoal-muted">{t('Keine Überstunden zum Freigeben.')}</p>
        ) : (
          <ul className="divide-y divide-surface-line overflow-hidden rounded-btn border border-warn-500/40 bg-warn-50">
            {overtime.map(({ person, hours }) => (
              <li key={person.userId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div>
                  <div className="font-semibold text-navy">{person.name}</div>
                  <div className="text-xs text-charcoal-muted">{t('Überstunden')} <strong className="text-ok-500">{formatOvertime(hours.overtimeToApprove)}</strong></div>
                </div>
                <Link href={`/dienstplan/stunden?person=${person.userId}&monat=${month}`} className="btn-primary min-h-0 px-3 py-1.5 text-sm">{t('Prüfen & freigeben')}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* --- The team --- */}
      <section className="space-y-3">
        <h2 className="h-site">{t('Team')} {site.name} <span className="chip ml-1 bg-navy-50 text-navy">{active.length}</span></h2>
        <ul className="divide-y divide-surface-line overflow-hidden rounded-btn border border-surface-line bg-white">
          {[...active, ...inactive].map((m) => {
            const i = team.indexOf(m);
            const b = balanceOf.get(m.userId);
            const home = m.site === site.id;
            return (
              <li key={m.userId} className={m.active ? '' : 'opacity-60'}>
                <details className="group">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 hover:bg-surface-sunken">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-navy">
                        {m.name}
                        {!m.active && <span className="chip ml-2 bg-navy-50 text-navy">{t('inaktiv')}</span>}
                        {m.lastDay && m.active && <span className="chip ml-2 bg-warn-50 text-warn-500">{t('bis')} {formatDay(m.lastDay, t.lang).slice(4)}</span>}
                      </div>
                      <div className="text-xs text-charcoal-muted">
                        {m.pensumPercent ? `${m.pensumPercent} %` : t(EMPLOYMENT_LABEL[m.employmentType])}
                        {' · '}
                        {home ? siteName(m.site) + daysText(m.userId, m.site) : t('Stammhaus {site}', { site: siteName(m.site) })}
                        {m.extraSites.map((x) => ` · ${t('auch')} ${siteName(x)}${daysText(m.userId, x)}`).join('')}
                      </div>
                    </div>
                    {b && (
                      <div className="text-right text-xs text-charcoal-muted">
                        <div>
                          {t('Ferien Rest')}{' '}
                          <span className={b.vacation.remaining < 0 || vacationNeedsAttention(b.vacation, today) ? 'font-bold text-brand-600' : 'font-semibold text-navy'}>{b.vacation.remaining}</span>
                        </div>
                        {b.hours.yearBalanceMinutes !== null && (
                          <div>{t('Saldo')} <span className="font-semibold text-navy">{formatOvertime(b.hours.yearBalanceMinutes)}</span></div>
                        )}
                      </div>
                    )}
                    <span className="text-sm text-brand-600 group-open:hidden">{t('Bearbeiten')}</span>
                    <span className="hidden text-sm text-brand-600 group-open:inline">{t('Schliessen')}</span>
                  </summary>
                  <div className="space-y-4 border-t border-surface-line bg-surface-sunken/40 p-3">
                    <div className="flex flex-wrap gap-2 text-sm">
                      <Link href={`/dienstplan/stunden?person=${m.userId}`} className="btn-secondary min-h-0 px-3 py-1.5">{t('Stunden')}</Link>
                      <Link href={`/dienstplan/verfuegbarkeit?person=${m.userId}`} className="btn-secondary min-h-0 px-3 py-1.5">{t('Ferien & Standardwoche')}</Link>
                      {m.email && <span className="self-center text-xs text-charcoal-muted">{m.email}</span>}
                    </div>
                    <ProfileForm member={{ ...m, stations: stationsOf(m.site).map((s) => s.name), siteDays: Object.fromEntries(siteDaysMap.get(m.userId) ?? []) }} />
                    <div>
                      <div className="mb-1 text-sm font-semibold text-navy">{t('Jahreswerte')} {year}</div>
                      <BalanceForm userId={m.userId} year={year} vacationDays={yearly[i]!.vacationDays} vacationCarry={yearly[i]!.vacationCarry} overtimeCarryHours={yearly[i]!.overtimeCarryMin / 60} />
                    </div>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
        {isAdmin(p) ? (
          <details className="card">
            <summary className="cursor-pointer font-semibold text-navy">{t('＋ Mitarbeiter hinzufügen')}</summary>
            <div className="mt-3"><NewMemberForm site={site.id} /></div>
          </details>
        ) : (
          <p className="text-sm text-charcoal-muted">{t('Neue Mitarbeiter legt ein Admin an.')}</p>
        )}
      </section>
    </div>
  );
}
