'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { formatTime, weekdayShort, type Shift } from '@/domain/roster';
import { formatOvertime, formatWorked } from '@/domain/hours';
import { correctShiftAction, deleteEntryAction, monthStepAction, requestChangeAction, saveEntryAction } from '../../../actions';
import { useT } from '@/i18n/client';
import { TimeField } from '@/components/TimeField';

interface Entry {
  id: string;
  date: string;
  startMin: number;
  endMin: number;
  breakMin: number;
  shiftId: string | null;
  note: string | null;
  netMinutes: number;
}

interface Props {
  userId: string;
  month: string;
  today: string;
  planned: (Shift & { entryId: string | null })[];
  entries: Entry[];
  approved: boolean;
  /** Plus hours of the month still waiting for the Leitung; 0 = nothing to approve. */
  overtimeToApprove: number;
  isPlanner: boolean;
  isSelf: boolean;
}

const dm = (iso: string, lang: import('@/i18n/translate').Lang) => `${weekdayShort(iso, lang)} ${iso.slice(8)}.${iso.slice(5, 7)}.`;

/** Confirm the planned shifts, correct them, and add extra hours. */
export function HoursEditor(props: Props) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState({ start: '', end: '', breakMin: '0', note: '' });
  const [extra, setExtra] = useState({ date: props.today, start: '', end: '', breakMin: '0', note: '' });
  const locked = props.approved;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: () => void) =>
    start(async () => {
      setError(null);
      setNotice(null);
      const r = await fn();
      if (!r.ok) setError(r.error ?? t('Fehler'));
      else {
        done?.();
        router.refresh();
      }
    });

  const entryOf = (shift: Shift & { entryId: string | null }) => props.entries.find((e) => e.id === shift.entryId);
  const extras = props.entries.filter((e) => !e.shiftId);
  const monthOpen = (date: string) => date <= props.today;

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-btn bg-danger-50 p-3 text-danger-500">{error}</p>}
      {notice && <p role="status" className="rounded-btn bg-ok-50 p-3 text-ok-500">{notice}</p>}
      {!props.isPlanner && <p className="rounded-btn bg-navy-50 p-3 text-sm text-navy">{t('Ihre Schichten zählen automatisch wie geplant. War es anders (länger oder kürzer)? Dann „Ändern“ und eine Änderung anfragen – die Leitung bestätigt sie.')}</p>}

      <section className="space-y-2">
        <h2 className="h-site">{t('Geplante Schichten')}</h2>
        {props.planned.length === 0 ? (
          <p className="card text-sm text-charcoal-muted">{t('In diesem Monat gibt es keine veröffentlichten Schichten.')}</p>
        ) : (
          <ul className="divide-y divide-surface-line overflow-hidden rounded-btn border border-surface-line bg-white">
            {props.planned.map((s) => {
              const e = entryOf(s);
              const open = monthOpen(s.date);
              return (
                <li key={s.id} className="px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-navy">{dm(s.date, t.lang)} · {formatTime(s.startMin)}–{formatTime(s.endMin)}</div>
                      <div className="text-xs text-charcoal-muted">{s.roleLabel ?? s.station}</div>
                      {e && (
                        <div className={`text-sm ${e.startMin !== s.startMin || e.endMin !== s.endMin || e.breakMin !== s.breakMin ? 'font-semibold text-brand-600' : 'text-ok-500'}`}>
                          {t('erfasst:')} {formatTime(e.startMin)}–{formatTime(e.endMin)}{e.breakMin ? `, ${e.breakMin} Min. Pause` : ''} ({formatWorked(e.netMinutes)}){e.note ? ` · ${e.note}` : ''}
                        </div>
                      )}
                    </div>
                    {!locked && open && editing !== s.id && (
                      <div className="flex gap-2">
                        <button
                          className="btn-secondary min-h-0 px-3 py-1.5 text-sm"
                          onClick={() => {
                            setEditing(s.id);
                            setForm({ start: formatTime(e?.startMin ?? s.startMin), end: formatTime(e?.endMin ?? s.endMin), breakMin: String(e?.breakMin ?? s.breakMin), note: e?.note ?? '' });
                          }}
                        >
                          {t('Ändern')}
                        </button>
                      </div>
                    )}
                    {!open && (
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-charcoal-muted">{t('noch nicht gearbeitet')}</span>
                        {props.isSelf && !props.isPlanner && (
                          <Link href={`/dienstplan/anfragen?shift=${s.id}`} className="btn-secondary min-h-0 px-3 py-1.5 text-sm">{t('Ändern')}</Link>
                        )}
                      </div>
                    )}
                  </div>
                  {editing === s.id && (
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <TimeField id={`s-${s.id}`} label={t('Beginn')} value={form.start} onChange={(v) => setForm({ ...form, start: v })} />
                      <TimeField id={`e-${s.id}`} label={t('Ende')} value={form.end} onChange={(v) => setForm({ ...form, end: v })} />
                      <div><label className="label" htmlFor={`b-${s.id}`}>{t('Pause (Min.)')}</label><input id={`b-${s.id}`} inputMode="numeric" className="w-full" value={form.breakMin} onChange={(ev) => setForm({ ...form, breakMin: ev.target.value })} /></div>
                      <div className="sm:col-span-3"><input aria-label={t('Notiz')} className="w-full" placeholder={props.isPlanner ? t('Notiz (z. B. Gäste blieben länger)') : t('Grund (z. B. Gäste blieben länger)')} value={form.note} onChange={(ev) => setForm({ ...form, note: ev.target.value })} /></div>
                      <div className="flex gap-2 sm:col-span-3">
                        <button className="btn-primary" disabled={pending} onClick={() => run(() => (props.isPlanner ? correctShiftAction(s.id, { start: form.start, end: form.end, breakMin: Number(form.breakMin), note: form.note }) : requestChangeAction({ kind: 'WORKED_TIME', shiftId: s.id, start: form.start, end: form.end, breakMin: Number(form.breakMin), reason: form.note })), () => { setEditing(null); if (!props.isPlanner) setNotice(t('Angefragt. Die Leitung entscheidet.')); })}>{props.isPlanner ? t('Speichern') : t('Änderung anfragen')}</button>
                        <button className="btn-secondary" onClick={() => setEditing(null)}>{t('Abbrechen')}</button>
                        {e && props.isPlanner && <button className="btn-danger ml-auto" disabled={pending} onClick={() => run(() => deleteEntryAction(e.id), () => setEditing(null))}>{t('Eintrag löschen')}</button>}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="h-site">{t('Zusätzliche Arbeitszeit')}</h2>
        {extras.length > 0 && (
          <ul className="divide-y divide-surface-line overflow-hidden rounded-btn border border-surface-line bg-white">
            {extras.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <div>
                  <div className="font-semibold text-navy">{dm(e.date, t.lang)} · {formatTime(e.startMin)}–{formatTime(e.endMin)} ({formatWorked(e.netMinutes)})</div>
                  {e.note && <div className="text-xs text-charcoal-muted">{e.note}</div>}
                </div>
                {!locked && props.isPlanner && (
                  <button className="btn-ghost min-h-0 px-2 py-1 text-sm text-brand-600" disabled={pending} onClick={() => run(() => deleteEntryAction(e.id))}>
                    {t('Löschen')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!locked && (
          <div className="card grid grid-cols-2 gap-2 sm:grid-cols-5">
            <div className="col-span-2 sm:col-span-1"><label className="label" htmlFor="x-date">{t('Tag')}</label><input id="x-date" type="date" className="w-full" value={extra.date} max={props.today} min={`${props.month}-01`} onChange={(ev) => setExtra({ ...extra, date: ev.target.value })} /></div>
            <div className="col-span-2 sm:col-span-1"><TimeField id="x-start" label={t('Beginn')} value={extra.start} onChange={(v) => setExtra({ ...extra, start: v })} /></div>
            <div className="col-span-2 sm:col-span-1"><TimeField id="x-end" label={t('Ende')} value={extra.end} onChange={(v) => setExtra({ ...extra, end: v })} /></div>
            <div><label className="label" htmlFor="x-break">{t('Pause (Min.)')}</label><input id="x-break" inputMode="numeric" className="w-full" value={extra.breakMin} onChange={(ev) => setExtra({ ...extra, breakMin: ev.target.value })} /></div>
            <div className="col-span-2 sm:col-span-5"><input aria-label={t('Notiz')} className="w-full" placeholder={props.isPlanner ? t('Wofür? (z. B. Inventur, Event)') : t('Grund (Pflicht, z. B. Inventur, Event)')} value={extra.note} onChange={(ev) => setExtra({ ...extra, note: ev.target.value })} /></div>
            <div className="col-span-2 sm:col-span-5">
              <button className="btn-primary" disabled={pending} onClick={() => run(() => (props.isPlanner ? saveEntryAction({ userId: props.userId, date: extra.date, start: extra.start, end: extra.end, breakMin: Number(extra.breakMin), note: extra.note }) : requestChangeAction({ kind: 'WORKED_TIME', date: extra.date, start: extra.start, end: extra.end, breakMin: Number(extra.breakMin), reason: extra.note })), () => { setExtra({ ...extra, start: '', end: '', note: '' }); if (!props.isPlanner) setNotice(t('Angefragt. Die Leitung entscheidet.')); })}>
                {props.isPlanner ? t('Hinzufügen') : t('Anfragen')}
              </button>
            </div>
          </div>
        )}
      </section>

      {props.isPlanner && locked && (
        <section className="card flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm">{t('Überstunden freigegeben – der Monat ist gesperrt.')}</div>
          <button className="btn-secondary" disabled={pending} onClick={() => run(() => monthStepAction(props.userId, props.month, 'reopen'))}>{t('Wieder öffnen')}</button>
        </section>
      )}
      {props.isPlanner && !locked && props.overtimeToApprove > 0 && (
        <section className="card flex flex-wrap items-center justify-between gap-3 border-warn-500/40 bg-warn-50">
          <div className="text-sm">
            <div className="font-semibold text-navy">{t('Überstunden diesen Monat: {h}', { h: formatOvertime(props.overtimeToApprove) })}</div>
            <div className="text-charcoal-muted">{t('Erst nach der Freigabe zählen sie zum Saldo. Stunden ohne Überstunden brauchen keine Freigabe.')}</div>
          </div>
          <button className="btn-primary" disabled={pending} onClick={() => run(() => monthStepAction(props.userId, props.month, 'approve'))}>{t('Überstunden freigeben')}</button>
        </section>
      )}
    </div>
  );
}
