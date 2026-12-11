'use client';

import { useRouter } from 'next/navigation';
import { useActionState, useState, useTransition } from 'react';
import { EMPLOYMENT_LABEL, ROSTER_SITES, type EmploymentType } from '@/domain/roster';
import { absenceStepAction, createStaffAction, saveBalanceAction, saveProfileAction } from '../../../actions';
import { useT } from '@/i18n/client';

const TYPES: EmploymentType[] = ['FULL_TIME', 'PART_TIME', 'ON_CALL', 'MANAGEMENT'];

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const hhmm = (min: number | null) => (min === null ? '' : `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`);

/** One person's settings, grouped: contract, restaurants and days, suggestion defaults. */
export function ProfileForm({ member }: { member: { userId: string; name: string; email: string; site: string; extraSites: string[]; employmentType: EmploymentType; pensumPercent: number | null; active: boolean; usualStation: string | null; usualFromMin: number | null; usualToMin: number | null; phone: string | null; lastDay: string | null; stations: string[]; siteDays: Record<string, number[]> } }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveProfileAction, undefined);
  const [type, setType] = useState<EmploymentType>(member.employmentType);
  // Ticking "also works in …" shows that restaurant's weekdays at once
  const [extra, setExtra] = useState<string[]>(member.extraSites);
  const id = (k: string) => `${k}-${member.userId}`;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="userId" value={member.userId} />
      <input type="hidden" name="site" value={member.site} />

      <fieldset className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4">
        <legend className="mb-1 text-sm font-semibold text-navy">{t('Vertrag')}</legend>
        <div>
          <label className="label" htmlFor={id('ty')}>{t('Art')}</label>
          <select id={id('ty')} name="employmentType" className="w-full" value={type} onChange={(e) => setType(e.target.value as EmploymentType)}>
            {TYPES.map((ty) => <option key={ty} value={ty}>{t(EMPLOYMENT_LABEL[ty])}</option>)}
          </select>
        </div>
        {type === 'FULL_TIME' || type === 'PART_TIME' ? (
          <div>
            <label className="label" htmlFor={id('pe')}>{t('Pensum (%)')}</label>
            <input id={id('pe')} name="pensum" inputMode="numeric" className="w-full" defaultValue={member.pensumPercent ?? ''} placeholder="%" />
          </div>
        ) : <span />}
        <div>
          <label className="label" htmlFor={id('ph')}>{t('Handy (WhatsApp)')}</label>
          <input id={id('ph')} name="phone" inputMode="tel" className="w-full" placeholder="079 123 45 67" defaultValue={member.phone ?? ''} />
        </div>
        <div>
          <label className="label" htmlFor={id('ld')}>{t('Letzter Arbeitstag')}</label>
          <input id={id('ld')} name="lastDay" type="date" className="w-full" defaultValue={member.lastDay ?? ''} />
        </div>
        <label className="col-span-full flex items-center gap-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={member.active} className="min-h-0 accent-brand-600" /> {t('aktiv (erscheint im Dienstplan)')}
        </label>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-semibold text-navy">{t('Restaurants und Wochentage')}</legend>
        {ROSTER_SITES.filter((s) => s.id !== member.site).map((s) => (
          <label key={s.id} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="extraSite"
              value={s.id}
              checked={extra.includes(s.id)}
              onChange={(e) => setExtra(e.target.checked ? [...extra, s.id] : extra.filter((x) => x !== s.id))}
              className="min-h-0 accent-brand-600"
            />
            {t('Arbeitet auch in {site}', { site: s.name })}
          </label>
        ))}
        {[member.site, ...extra].map((siteId) => {
          const site = ROSTER_SITES.find((s) => s.id === siteId);
          if (!site) return null;
          const allowed = member.siteDays[siteId] ?? [];
          return (
            <div key={siteId} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-btn bg-surface-sunken px-3 py-2">
              <input type="hidden" name={`daysSite:${siteId}`} value="1" />
              <span className="w-24 text-sm font-semibold text-navy">{site.name}{siteId === member.site ? '' : ' +'}</span>
              {WEEKDAYS.map((d, i) => (
                <label key={d} className="flex items-center gap-1 text-sm">
                  <input type="checkbox" name={`days:${siteId}`} value={i + 1} defaultChecked={allowed.length === 0 || allowed.includes(i + 1)} className="min-h-0 accent-brand-600" /> {t(d)}
                </label>
              ))}
            </div>
          );
        })}
        <p className="text-xs text-charcoal-muted">{t('Alle Tage angehakt = keine Einschränkung. Die Person erscheint im Dienstplan jedes angehakten Restaurants.')}</p>
      </fieldset>

      <fieldset className="grid grid-cols-3 items-end gap-2">
        <legend className="mb-1 text-sm font-semibold text-navy">{t('Für Planvorschläge')}</legend>
        <div>
          <label className="label" htmlFor={id('us')}>{t('Übliche Station')}</label>
          <select id={id('us')} name="usualStation" className="w-full" defaultValue={member.usualStation ?? ''}>
            <option value="">{t('Keine feste')}</option>
            {member.stations.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor={id('uf')}>{t('Übliche Zeit von')}</label>
          <input id={id('uf')} name="usualFrom" inputMode="numeric" className="w-full" placeholder="17:00" defaultValue={hhmm(member.usualFromMin)} />
        </div>
        <div>
          <label className="label" htmlFor={id('ut')}>{t('bis')}</label>
          <input id={id('ut')} name="usualTo" inputMode="numeric" className="w-full" placeholder="21:30" defaultValue={hhmm(member.usualToMin)} />
        </div>
      </fieldset>

      <div className="flex items-center gap-3">
        <button className="btn-primary min-h-0 px-4 py-1.5 text-sm" disabled={pending}>{state?.saved ? t('Gespeichert ✓') : t('Speichern')}</button>
        {state?.error && <p className="text-sm text-danger-500">{state.error}</p>}
      </div>
    </form>
  );
}

export function NewMemberForm({ site }: { site: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(createStaffAction, undefined);
  const [type, setType] = useState<EmploymentType>('PART_TIME');
  return (
    <form action={action} className="card grid gap-3 sm:grid-cols-2">
      <h3 className="text-lg sm:col-span-2">{t('Mitarbeiter hinzufügen')}</h3>
      <input type="hidden" name="site" value={site} />
      <input type="hidden" name="active" value="on" />
      <div>
        <label className="label" htmlFor="nm-name">{t('Name')}</label>
        <input id="nm-name" name="name" required className="w-full" />
      </div>
      <div>
        <label className="label" htmlFor="nm-email">{t('E-Mail (Login)')}</label>
        <input id="nm-email" name="email" type="email" required className="w-full" />
      </div>
      <div>
        <label className="label" htmlFor="nm-type">{t('Vertrag')}</label>
        <select id="nm-type" name="employmentType" className="w-full" value={type} onChange={(e) => setType(e.target.value as EmploymentType)}>
          {TYPES.map((ty) => (
            <option key={ty} value={ty}>{t(EMPLOYMENT_LABEL[ty])}</option>
          ))}
        </select>
      </div>
      {ROSTER_SITES.filter((s) => s.id !== site).map((s) => (
        <label key={s.id} className="flex items-center gap-1 text-sm sm:col-span-2">
          <input type="checkbox" name="extraSite" value={s.id} className="min-h-0 accent-brand-600" /> {t('Arbeitet auch in {site}', { site: s.name })}
        </label>
      ))}
      {(type === 'FULL_TIME' || type === 'PART_TIME') && (
        <div>
          <label className="label" htmlFor="nm-pensum">{t('Pensum (%)')}</label>
          <input id="nm-pensum" name="pensum" inputMode="numeric" className="w-full" defaultValue="100" />
        </div>
      )}
      {state?.error && <p role="alert" className="rounded-btn bg-danger-50 p-2 text-sm text-danger-500 sm:col-span-2">{state.error}</p>}
      {state?.password && (
        <div className="rounded-btn bg-ok-50 p-3 text-sm sm:col-span-2">
          <p className="font-semibold text-ok-500">{t('Angelegt. Login jetzt weitergeben – das Passwort wird nur einmal angezeigt:')}</p>
          <p className="mt-1 break-all font-mono">{state.email}<br />{state.password}</p>
        </div>
      )}
      <div className="sm:col-span-2">
        <button className="btn-primary" disabled={pending}>{t('Anlegen')}</button>
      </div>
    </form>
  );
}

export function AbsenceDecision({ id, startDate, endDate }: { id: string; startDate?: string; endDate?: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [rejecting, setRejecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const go = (step: 'approve' | 'reject') =>
    start(async () => {
      setError(null);
      const r = await absenceStepAction(id, step, step === 'reject' ? { note, suggestedStart: from, suggestedEnd: to || from } : undefined);
      if (!r.ok) setError(r.error);
      else router.refresh();
    });
  if (!rejecting) {
    return (
      <div className="flex flex-col items-end gap-1">
        <div className="flex gap-2">
          <button className="btn-primary min-h-0 px-3 py-1.5 text-sm" disabled={pending} onClick={() => go('approve')}>{t('Genehmigen')}</button>
          <button className="btn-secondary min-h-0 px-3 py-1.5 text-sm" disabled={pending} onClick={() => setRejecting(true)}>{t('Ablehnen …')}</button>
        </div>
        {error && <p className="text-sm text-danger-500">{error}</p>}
      </div>
    );
  }
  return (
    <div className="w-full space-y-2 rounded-btn border border-surface-line bg-surface-sunken p-3 sm:max-w-md">
      <div>
        <label className="label" htmlFor={`rn-${id}`}>{t('Grund (sieht die Person)')}</label>
        <input id={`rn-${id}`} className="w-full" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('z. B. Schon 2 Personen in den Ferien')} maxLength={300} />
      </div>
      <fieldset>
        <legend className="label">{t('Andere Tage vorschlagen (optional)')}</legend>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" className="min-w-0 flex-1" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={t('Von')} />
          <span className="text-sm">–</span>
          <input type="date" className="min-w-0 flex-1" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label={t('Bis')} />
        </div>
        {startDate && endDate && <p className="mt-1 text-xs text-charcoal-muted">{t('Die Person kann den Vorschlag annehmen, selbst andere Tage wählen oder auf die Ferien verzichten.')}</p>}
      </fieldset>
      {error && <p className="text-sm text-danger-500">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary min-h-0 px-3 py-1.5 text-sm" disabled={pending} onClick={() => go('reject')}>{from ? t('Ablehnen mit Vorschlag') : t('Ablehnen')}</button>
        <button className="btn-secondary min-h-0 px-3 py-1.5 text-sm" disabled={pending} onClick={() => setRejecting(false)}>{t('Abbrechen')}</button>
      </div>
    </div>
  );
}

export { ROSTER_SITES };

export function BalanceForm({ userId, year, vacationDays, vacationCarry, overtimeCarryHours }: { userId: string; year: number; vacationDays: number; vacationCarry: number; overtimeCarryHours: number }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveBalanceAction, undefined);
  return (
    <form action={action} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[repeat(3,1fr)_auto]">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="year" value={year} />
      <div><label className="label" htmlFor={`vd-${userId}`}>{t('Ferientage')} {year}</label><input id={`vd-${userId}`} name="vacationDays" inputMode="decimal" className="w-full" defaultValue={vacationDays} /></div>
      <div><label className="label" htmlFor={`vc-${userId}`}>{t('Übertrag Ferien')}</label><input id={`vc-${userId}`} name="vacationCarry" inputMode="decimal" className="w-full" defaultValue={vacationCarry} /></div>
      <div><label className="label" htmlFor={`oc-${userId}`}>{t('Überstunden Vorjahr (h)')}</label><input id={`oc-${userId}`} name="overtimeCarryHours" inputMode="decimal" className="w-full" defaultValue={overtimeCarryHours} /></div>
      <button className="btn-secondary min-h-0 px-3 py-1.5 text-sm" disabled={pending}>{state?.saved ? t('Gespeichert ✓') : t('Speichern')}</button>
      {state?.error && <p className="col-span-full text-sm text-danger-500">{state.error}</p>}
    </form>
  );
}
