import { asc, eq } from 'drizzle-orm';
import { canSeeProject, type Principal } from '../../domain/roles';
import { DomainError } from '../../domain/errors';
import type { AppDatabase } from '../db/client';
import { projectTasks } from '../db/schema';
import { audit } from '../audit';
import { APPROACHES, PROJECT_PHASES, PROJECT_SITES, TASK_STATUSES, type Approach, type ProjectSite, type TaskStatus } from '../../domain/project';

export interface ProjectTask {
  id: string;
  phase: number;
  sort: number;
  site: ProjectSite;
  title: string;
  detail: string;
  approach: Approach;
  status: TaskStatus;
  owner: string;
  dueDate: string | null;
  note: string;
  updatedAt: string;
}

export interface TaskInput {
  phase: number;
  site: string;
  title: string;
  detail: string;
  approach: string;
  status: string;
  owner: string;
  dueDate: string;
  note: string;
}

function guard(p: Principal): void {
  if (!canSeeProject(p)) throw new DomainError('FORBIDDEN', 'Nur Admin und Xuan.');
}

function clean(input: TaskInput) {
  const title = input.title.trim();
  if (!title) throw new DomainError('VALIDATION_FAILED', 'Titel fehlt.');
  if (!PROJECT_PHASES.some((ph) => ph.phase === input.phase)) throw new DomainError('VALIDATION_FAILED', 'Phase ungültig.');
  if (!(PROJECT_SITES as readonly string[]).includes(input.site)) throw new DomainError('VALIDATION_FAILED', 'Restaurant ungültig.');
  if (!(APPROACHES as readonly string[]).includes(input.approach)) throw new DomainError('VALIDATION_FAILED', 'Art ungültig.');
  if (!(TASK_STATUSES as readonly string[]).includes(input.status)) throw new DomainError('VALIDATION_FAILED', 'Status ungültig.');
  const due = input.dueDate.trim();
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new DomainError('VALIDATION_FAILED', 'Datum ungültig.');
  return {
    phase: input.phase,
    site: input.site,
    title: title.slice(0, 200),
    detail: input.detail.trim().slice(0, 2000),
    approach: input.approach,
    status: input.status,
    owner: input.owner.trim().slice(0, 60),
    dueDate: due || null,
    note: input.note.trim().slice(0, 2000),
  };
}

export async function listProjectTasks(db: AppDatabase, p: Principal): Promise<ProjectTask[]> {
  guard(p);
  const rows = await db.select().from(projectTasks).orderBy(asc(projectTasks.phase), asc(projectTasks.sort), asc(projectTasks.title));
  return rows.map((r) => ({
    id: r.id,
    phase: r.phase,
    sort: r.sort,
    site: r.site as ProjectSite,
    title: r.title,
    detail: r.detail,
    approach: r.approach as Approach,
    status: r.status as TaskStatus,
    owner: r.owner,
    dueDate: r.dueDate,
    note: r.note,
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function createProjectTask(db: AppDatabase, p: Principal, input: TaskInput): Promise<string> {
  guard(p);
  const values = clean(input);
  const siblings = await db.select({ sort: projectTasks.sort }).from(projectTasks).where(eq(projectTasks.phase, values.phase));
  const sort = siblings.reduce((m, s) => Math.max(m, s.sort), 0) + 10;
  const [row] = await db.insert(projectTasks).values({ ...values, sort, updatedBy: p.userId }).returning({ id: projectTasks.id });
  await audit(db, p.userId, 'project.create', 'project_task', row!.id, { title: values.title });
  return row!.id;
}

export async function updateProjectTask(db: AppDatabase, p: Principal, id: string, input: TaskInput): Promise<void> {
  guard(p);
  const values = clean(input);
  const done = await db
    .update(projectTasks)
    .set({ ...values, updatedAt: new Date(), updatedBy: p.userId })
    .where(eq(projectTasks.id, id))
    .returning({ id: projectTasks.id });
  if (done.length === 0) throw new DomainError('NOT_FOUND', 'Aufgabe nicht gefunden.');
  await audit(db, p.userId, 'project.update', 'project_task', id, { status: values.status });
}

export async function setProjectTaskStatus(db: AppDatabase, p: Principal, id: string, status: string): Promise<void> {
  guard(p);
  if (!(TASK_STATUSES as readonly string[]).includes(status)) throw new DomainError('VALIDATION_FAILED', 'Status ungültig.');
  const done = await db
    .update(projectTasks)
    .set({ status, updatedAt: new Date(), updatedBy: p.userId })
    .where(eq(projectTasks.id, id))
    .returning({ id: projectTasks.id });
  if (done.length === 0) throw new DomainError('NOT_FOUND', 'Aufgabe nicht gefunden.');
  await audit(db, p.userId, 'project.status', 'project_task', id, { status });
}

export async function deleteProjectTask(db: AppDatabase, p: Principal, id: string): Promise<void> {
  guard(p);
  await db.delete(projectTasks).where(eq(projectTasks.id, id));
  await audit(db, p.userId, 'project.delete', 'project_task', id);
}
