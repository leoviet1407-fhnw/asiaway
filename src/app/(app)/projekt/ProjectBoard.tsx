'use client';

import { useActionState, useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { APPROACHES, APPROACH_LABEL, PROJECT_SITES, PROJECT_SITE_LABEL, TASK_STATUSES, TASK_STATUS_LABEL, type Approach, type ProjectSite, type TaskStatus } from '@/domain/project';
import type { ProjectTask } from '@/server/services/project-service';
import { deleteProjectTaskAction, saveProjectTaskAction, setProjectTaskStatusAction } from '../../actions';
import { useT } from '@/i18n/client';

type Phase = { phase: number; title: string; goal: string };

const STATUS_STYLE: Record<TaskStatus, string> = {
  TODO: 'bg-surface-sunken text-charcoal',
  DOING: 'bg-info-50 text-info-500',
  BLOCKED: 'bg-brand-600 text-white',
  DONE: 'bg-ok-50 text-ok-500',
};

const SITE_STYLE: Record<ProjectSite, string> = {
  BOTH: 'bg-surface-sunken text-charcoal',
  OERLIKON: 'bg-brand-50 text-brand-700',
  WINTERTHUR: 'bg-navy text-white',
};

const APPROACH_STYLE: Record<Approach, string> = {
  SUMUP: 'bg-ok-50 text-ok-500',
  VERIFY: 'bg-warn-50 text-warn-500',
  APP: 'bg-info-50 text-info-500',
  PARTNER: 'bg-navy-50 text-navy',
  ORG: 'bg-surface-sunken text-charcoal-muted',
};

export function ProjectBoard({ tasks, phases, today }: { tasks: ProjectTask[]; phases: readonly Phase[]; today: string }) {
  const t = useT();
  const [hideDone, setHideDone] = useState(false);
  const [site, setSite] = useState<'ALL' | ProjectSite>('ALL');
  // A restaurant's view shows its own tasks and those for both.
  const forSite = (x: ProjectTask) => site === 'ALL' || x.site === site || x.site === 'BOTH';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('Restaurant')}>
        {(['ALL', 'OERLIKON', 'WINTERTHUR'] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSite(s)}
            aria-pressed={site === s}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ${site === s ? 'bg-navy text-white' : 'border border-surface-line bg-white text-navy'}`}
          >
            {s === 'ALL' ? t('Alle') : t(PROJECT_SITE_LABEL[s])}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5 text-xs">
          {APPROACHES.map((a) => (
            <span key={a} className={`chip ${APPROACH_STYLE[a]}`}>
              {t(APPROACH_LABEL[a])}
            </span>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} className="min-h-0 accent-brand-600" />
          {t('Erledigte ausblenden')}
        </label>
      </div>
      {phases.map((ph) => {
        const all = tasks.filter((x) => x.phase === ph.phase && forSite(x));
        const shown = hideDone ? all.filter((x) => x.status !== 'DONE') : all;
        const done = all.filter((x) => x.status === 'DONE').length;
        return (
          <section key={ph.phase} className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="h-site">
                {ph.phase}. {t(ph.title)}
              </h2>
              <span className="shrink-0 text-sm text-charcoal-muted">
                {done} / {all.length}
              </span>
            </div>
            <p className="text-sm text-charcoal-muted">{t(ph.goal)}</p>
            <ul className="space-y-2">
              {shown.map((task) => (
                <TaskRow key={task.id} task={task} phases={phases} today={today} />
              ))}
            </ul>
            <NewTask phase={ph.phase} phases={phases} />
          </section>
        );
      })}
    </div>
  );
}

function TaskRow({ task, phases, today }: { task: ProjectTask; phases: readonly Phase[]; today: string }) {
  const t = useT();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const late = task.status !== 'DONE' && task.dueDate !== null && task.dueDate < today;

  const setStatus = (status: string) =>
    start(async () => {
      const r = await setProjectTaskStatusAction(task.id, status);
      if (!r.ok) setError(r.error);
      else {
        setError(null);
        router.refresh();
      }
    });

  if (editing) {
    return (
      <li className="card">
        <TaskForm task={task} phase={task.phase} phases={phases} onDone={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li className={`card space-y-1.5 ${task.status === 'DONE' ? 'opacity-70' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className={`font-semibold text-navy ${task.status === 'DONE' ? 'line-through' : ''}`}>{task.title}</div>
          {task.detail && <p className="text-sm text-charcoal">{task.detail}</p>}
        </div>
        <select
          aria-label={t('Status')}
          value={task.status}
          disabled={pending}
          onChange={(e) => setStatus(e.target.value)}
          className={`min-h-0 rounded-full border-0 py-1 pl-3 pr-8 text-xs font-semibold ${STATUS_STYLE[task.status]}`}
        >
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(TASK_STATUS_LABEL[s])}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className={`chip ${SITE_STYLE[task.site]}`}>{t(PROJECT_SITE_LABEL[task.site])}</span>
        <span className={`chip ${APPROACH_STYLE[task.approach]}`}>{t(APPROACH_LABEL[task.approach])}</span>
        {task.owner && <span className="chip bg-navy-50 text-navy">{task.owner}</span>}
        {task.dueDate && (
          <span className={`chip ${late ? 'bg-warn-50 text-warn-500' : 'bg-surface-sunken text-charcoal-muted'}`}>
            {late ? t('Überfällig') + ' · ' : ''}
            {task.dueDate.split('-').reverse().join('.')}
          </span>
        )}
        <button type="button" onClick={() => setEditing(true)} className="ml-auto text-sm font-semibold text-brand-600 hover:underline">
          {t('Bearbeiten')}
        </button>
      </div>
      {task.note && <p className="rounded-btn bg-surface-sunken p-2 text-sm">{task.note}</p>}
      {error && <p className="text-sm text-danger-500">{error}</p>}
    </li>
  );
}

function NewTask({ phase, phases }: { phase: number; phases: readonly Phase[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-ghost min-h-0 px-2 py-1 text-sm">
        + {t('Aufgabe hinzufügen')}
      </button>
    );
  return (
    <div className="card">
      <TaskForm phase={phase} phases={phases} onDone={() => setOpen(false)} />
    </div>
  );
}

function TaskForm({ task, phase, phases, onDone }: { task?: ProjectTask; phase: number; phases: readonly Phase[]; onDone: () => void }) {
  const t = useT();
  const router = useRouter();
  const [state, action, pending] = useActionState(saveProjectTaskAction, undefined);
  const [deleting, startDelete] = useTransition();
  useEffect(() => {
    if (state?.saved) {
      router.refresh();
      onDone();
    }
  }, [state, router, onDone]);
  const remove = () => {
    if (!task || !confirm(t('Diese Aufgabe löschen?'))) return;
    startDelete(async () => {
      await deleteProjectTaskAction(task.id);
      router.refresh();
      onDone();
    });
  };
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      {task && <input type="hidden" name="id" value={task.id} />}
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`title-${task?.id ?? phase}`}>
          {t('Aufgabe')}
        </label>
        <input id={`title-${task?.id ?? phase}`} name="title" defaultValue={task?.title} required className="w-full" />
      </div>
      <div className="sm:col-span-2">
        <label className="label">{t('Beschreibung')}</label>
        <textarea name="detail" defaultValue={task?.detail} rows={2} className="w-full" />
      </div>
      <div>
        <label className="label">{t('Phase')}</label>
        <select name="phase" defaultValue={task?.phase ?? phase} className="w-full">
          {phases.map((ph) => (
            <option key={ph.phase} value={ph.phase}>
              {ph.phase}. {t(ph.title)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">{t('Restaurant')}</label>
        <select name="site" defaultValue={task?.site ?? 'BOTH'} className="w-full">
          {PROJECT_SITES.map((s) => (
            <option key={s} value={s}>
              {t(PROJECT_SITE_LABEL[s])}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">{t('Art')}</label>
        <select name="approach" defaultValue={task?.approach ?? 'APP'} className="w-full">
          {APPROACHES.map((a) => (
            <option key={a} value={a}>
              {t(APPROACH_LABEL[a])}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">{t('Status')}</label>
        <select name="status" defaultValue={task?.status ?? 'TODO'} className="w-full">
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(TASK_STATUS_LABEL[s])}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">{t('Wer')}</label>
          <input name="owner" defaultValue={task?.owner} className="w-full" placeholder="Xuan" />
        </div>
        <div>
          <label className="label">{t('Bis')}</label>
          <input type="date" name="dueDate" defaultValue={task?.dueDate ?? ''} className="w-full" />
        </div>
      </div>
      <div className="sm:col-span-2">
        <label className="label">{t('Notiz')}</label>
        <textarea name="note" defaultValue={task?.note} rows={2} className="w-full" placeholder={t('z. B. Antwort von SumUp')} />
      </div>
      {state?.error && <p className="text-sm text-danger-500 sm:col-span-2">{state.error}</p>}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button className="btn-primary" disabled={pending}>
          {t('Speichern')}
        </button>
        <button type="button" className="btn-secondary" onClick={onDone}>
          {t('Abbrechen')}
        </button>
        {task && (
          <button type="button" className="btn-danger ml-auto" onClick={remove} disabled={deleting}>
            {t('Löschen')}
          </button>
        )}
      </div>
    </form>
  );
}
