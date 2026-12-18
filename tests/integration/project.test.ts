import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Principal } from '@/domain/roles';
import { canSeeProject } from '@/domain/roles';
import type { AppDatabase } from '@/server/db/client';
import { users } from '@/server/db/schema';
import { loadPrincipalForUser } from '@/server/auth/session';
import { seedSampleData } from '@/server/seed/sample-data';
import { createProjectTask, deleteProjectTask, listProjectTasks, setProjectTaskStatus, updateProjectTask } from '@/server/services/project-service';
import { createTestDatabase } from '../helpers/db';

describe('SumUp project tracker', () => {
  let db: AppDatabase;
  let close: () => Promise<void>;
  let admin: Principal;
  let planner: Principal;
  let staff: Principal;
  const principal = async (email: string) => {
    const [u] = await db.select().from(users).where(eq(users.email, email));
    return (await loadPrincipalForUser(db, u!.id))!;
  };

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    await seedSampleData(db, { password: 'test-password', withOrders: false });
    admin = await principal('admin@asiaway.test');
    planner = await principal('besteller@asiaway.test');
    staff = await principal('oerlikon@asiaway.test');
  }, 60_000);
  afterAll(async () => close());

  it('only admins and Xuan see it', async () => {
    expect(canSeeProject(admin)).toBe(true);
    expect(canSeeProject(planner)).toBe(false);
    expect(canSeeProject(staff)).toBe(false);
    expect(canSeeProject({ ...staff, email: 'Xuan.Truong@asiaway.ch' })).toBe(true);
    await expect(listProjectTasks(db, staff)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(setProjectTaskStatus(db, planner, '00000000-0000-0000-0000-000000000000', 'DONE')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('comes with the plan and can be edited', async () => {
    const tasks = await listProjectTasks(db, admin);
    expect(tasks.length).toBeGreaterThan(25);
    expect(tasks.some((x) => x.title.includes('Printer routing Winterthur') && x.site === 'WINTERTHUR')).toBe(true);
    const due = (title: string) => tasks.find((x) => x.title === title)?.dueDate;
    expect(due('Hypersoft off')).toBe('2027-01-31');
    expect(due('Test week Winterthur / Hyakai')).toBe('2027-01-31');
    expect(due('Hyakai Italian tapas menu (EG)')).toBe('2027-01-15');
    expect(due('Bar printer with SumUp')).toBe('2026-12-23');
    const xuan = { ...staff, email: 'xuan.truong@asiaway.ch' };
    const id = await createProjectTask(db, xuan, { phase: 1, site: 'WINTERTHUR', title: 'Order paper rolls', detail: '', approach: 'ORG', status: 'TODO', owner: 'Xuan', dueDate: '2027-01-20', note: '' });
    await setProjectTaskStatus(db, admin, id, 'DOING');
    await updateProjectTask(db, admin, id, { phase: 1, site: 'WINTERTHUR', title: 'Order paper rolls', detail: '', approach: 'ORG', status: 'DONE', owner: 'Xuan', dueDate: '', note: 'done' });
    const row = (await listProjectTasks(db, admin)).find((x) => x.id === id)!;
    expect(row).toMatchObject({ site: 'WINTERTHUR', status: 'DONE', dueDate: null, note: 'done' });
    await expect(setProjectTaskStatus(db, admin, id, 'NOPE')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await deleteProjectTask(db, admin, id);
    expect((await listProjectTasks(db, admin)).some((x) => x.id === id)).toBe(false);
  });
});
