import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { orderPeople, renderRosterPdf } from '@/server/pdf/roster-pdf';
import type { RosterPerson, Shift } from '@/domain/roster';

const person = (userId: string, over: Partial<RosterPerson> = {}): RosterPerson => ({ userId, name: userId, employmentType: 'FULL_TIME', pensumPercent: 100, ...over });
const shift = (id: string, userId: string | null, date: string, start: number, end: number, station = 'EG Thai', breakMin = 0): Shift => ({ id, userId, date, startMin: start, endMin: end, breakMin, station, roleLabel: null });

describe('roster PDF', () => {
  const people = [person('Anna'), person('Ben', { employmentType: 'PART_TIME', pensumPercent: 80 }), person('Cem', { employmentType: 'ON_CALL', pensumPercent: null }), person('Dora', { employmentType: 'MANAGEMENT', pensumPercent: null })];
  const shifts = [
    shift('1', 'Anna', '2026-12-21', 630, 870),
    shift('2', 'Anna', '2026-12-21', 1050, 1320),
    shift('3', 'Ben', '2026-12-22', 630, 1080, 'Buffet', 30),
    shift('4', null, '2026-12-23', 1050, 1320, '1. OG'), // an open shift
  ];

  it('renders two pages with holidays, special days, the notes and the draft mark', async () => {
    const pdf = await renderRosterPdf({
      siteId: 'winterthur', siteName: 'Winterthur', weekStart: '2026-12-21', people, shifts, generatedAt: new Date('2026-12-14T09:00:00Z'),
      status: 'DRAFT',
      absences: [{ userId: 'Cem', startDate: '2026-12-22', endDate: '2026-12-24', type: 'VACATION' }, { userId: 'Dora', startDate: '2026-12-25', endDate: '2026-12-25', type: 'SICK' }],
      specialDays: [{ date: '2026-12-25', label: 'Weihnachten', closed: true }],
    });
    expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe('%PDF-');
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(2);
  });

  it('counts and shows the shifts a person works at the other site', async () => {
    const pdf = await renderRosterPdf({
      siteId: 'oerlikon', siteName: 'Oerlikon', weekStart: '2026-12-21', people: [person('Ben', { employmentType: 'PART_TIME', pensumPercent: 80 })],
      shifts: [shift('1', 'Ben', '2026-12-22', 630, 870, 'Service')],
      elsewhere: [{ ...shift('2', 'Ben', '2026-12-21', 1050, 1320), site: 'winterthur', siteName: 'Winterthur', siteShort: 'Winti' }],
      generatedAt: new Date(), status: 'PUBLISHED',
    });
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(2);
  });

  it('renders an empty published week and a week without people', async () => {
    const a = await renderRosterPdf({ siteId: 'oerlikon', siteName: 'Oerlikon', weekStart: '2026-12-28', people, shifts: [], generatedAt: new Date(), status: 'PUBLISHED' });
    const b = await renderRosterPdf({ siteId: 'oerlikon', siteName: 'Oerlikon', weekStart: '2026-12-28', people: [], shifts: [], generatedAt: new Date() });
    expect(a.byteLength).toBeGreaterThan(2000);
    expect(b.byteLength).toBeGreaterThan(2000);
  });

  it('fits a very full week by continuing on another page instead of overflowing', async () => {
    const many: Shift[] = [];
    let id = 0;
    for (const station of ['EG Thai', 'Buffet', '1. OG', 'Sonntag OG', 'Reinigung', 'Office'])
      for (let d = 21; d <= 27; d++) for (let k = 0; k < 6; k++) many.push({ ...shift(String(id++), 'Anna', `2026-12-${d}`, 600 + k * 60, 900 + k * 60, station), roleLabel: k % 2 ? 'Service, food runner, Tische' : null });
    const pdf = await renderRosterPdf({ siteId: 'winterthur', siteName: 'Winterthur', weekStart: '2026-12-21', people, shifts: many, generatedAt: new Date() });
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(2);
  });

  it('lists a person from the other site only in a week they work here', async () => {
    const render = (s: Shift[]) => renderRosterPdf({ siteId: 'oerlikon', siteName: 'Oerlikon', weekStart: '2026-12-21', people: [person('Anna'), person('Gast')], guests: ['Gast'], shifts: s, generatedAt: new Date(),
      absences: [{ userId: 'Anna', startDate: '2026-12-21', endDate: '2026-12-22', type: 'VACATION' }] });
    const without = await render([shift('1', 'Anna', '2026-12-23', 630, 870, 'Service')]);
    const withGuest = await render([shift('1', 'Anna', '2026-12-23', 630, 870, 'Service'), shift('2', 'Gast', '2026-12-24', 630, 870, 'Service')]);
    expect(withGuest.byteLength).toBeGreaterThan(without.byteLength);
  });

  it('orders people: Leitung on top, then Pensum from high to low, Aushilfen at the bottom', () => {
    const mix = [
      person('Zoe', { employmentType: 'ON_CALL', pensumPercent: null }),
      person('Yen', { employmentType: 'PART_TIME', pensumPercent: 70 }),
      person('Verni', { employmentType: 'PART_TIME', pensumPercent: 50 }),
      person('Xuan', { employmentType: 'MANAGEMENT', pensumPercent: null }),
      person('Mersi', { employmentType: 'PART_TIME', pensumPercent: 80 }),
      person('April', { employmentType: 'FULL_TIME', pensumPercent: 100 }),
      person('Belle', { employmentType: 'PART_TIME', pensumPercent: 80 }),
      person('Anna', { employmentType: 'ON_CALL', pensumPercent: null }),
      person('Edmond', { employmentType: 'FULL_TIME', pensumPercent: 100 }),
    ];
    expect(orderPeople(mix).map((p) => p.name)).toEqual(['Xuan', 'April', 'Edmond', 'Belle', 'Mersi', 'Yen', 'Verni', 'Anna', 'Zoe']);
  });
});
