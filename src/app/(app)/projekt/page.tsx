import { requireProjectViewer } from '@/server/auth/current';
import { db } from '@/server/db';
import { listProjectTasks } from '@/server/services/project-service';
import { PROJECT_PHASES } from '@/domain/project';
import { getT } from '@/i18n/server';
import { ProjectBoard } from './ProjectBoard';

export async function generateMetadata() {
  const t = await getT();
  return { title: t('Projekt SumUp') };
}

export default async function ProjectPage() {
  const t = await getT();
  const p = await requireProjectViewer();
  const tasks = await listProjectTasks(await db(), p);
  const done = tasks.filter((x) => x.status === 'DONE').length;
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const blocked = tasks.filter((x) => x.status === 'BLOCKED').length;
  const verify = tasks.filter((x) => x.approach === 'VERIFY' && x.status !== 'DONE').length;
  const today = new Date().toISOString().slice(0, 10);
  const late = tasks.filter((x) => x.status !== 'DONE' && x.dueDate && x.dueDate < today).length;
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div>
        <h1 className="text-2xl">{t('Projekt: Hypersoft → SumUp')}</h1>
        <p className="text-sm text-charcoal-muted">{t('Umstellung der Kasse in beiden Restaurants parallel. Nur Admin und Xuan sehen diese Seite.')}</p>
      </div>
      <section className="grid gap-2 sm:grid-cols-2">
        <div className="card space-y-1">
          <div className="font-semibold text-navy">{t('Oerlikon · Asiaway')}</div>
          <p className="text-sm">{t('Eine asiatische Küche (Thai und Vietnamesisch).')}</p>
          <p className="text-sm">{t('Montag nur Vietnamesisch, Dienstag nur Thai, Mittwoch bis Sonntag beides.')}</p>
        </div>
        <div className="card space-y-1">
          <div className="font-semibold text-navy">{t('Winterthur · Hyakai')}</div>
          <p className="text-sm">{t('EG: italienische Tapas, eigene Küche.')}</p>
          <p className="text-sm">{t('OG: asiatisches Restaurant, Thai und Vietnamesisch aus einer Küche.')}</p>
        </div>
      </section>
      <section className="card space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className="font-semibold text-navy">{t('Fortschritt')}</span>
          <span className="text-sm text-charcoal-muted">
            {done} / {tasks.length} {t('erledigt')} · {pct} %
          </span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-surface-sunken" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-ok-500" style={{ width: `${pct}%` }} />
        </div>
        <div className="grid grid-cols-3 gap-2 text-center text-sm">
          <div className="rounded-btn bg-info-50 p-2">
            <div className="text-xl font-semibold text-info-500">{verify}</div>
            <div className="text-charcoal-muted">{t('Fragen an SumUp')}</div>
          </div>
          <div className="rounded-btn bg-brand-50 p-2">
            <div className="text-xl font-semibold text-brand-700">{blocked}</div>
            <div className="text-charcoal-muted">{t('Blockiert')}</div>
          </div>
          <div className="rounded-btn bg-warn-50 p-2">
            <div className="text-xl font-semibold text-warn-500">{late}</div>
            <div className="text-charcoal-muted">{t('Überfällig')}</div>
          </div>
        </div>
      </section>
      <ProjectBoard tasks={tasks} phases={PROJECT_PHASES} today={today} />
    </div>
  );
}
