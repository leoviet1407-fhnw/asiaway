import { describe, expect, it } from 'vitest';
import { easterSunday, swissHolidays, vacationConflict, vacationLimitOn, needFor } from '@/domain/season';
import { findGaps, pensumTier, suggestShifts } from '@/domain/suggest';
import { dayHoursOf, type AvailabilityDay } from '@/domain/roster';

describe('holiday season', () => {
  it('computes Easter and the Zürich holidays', () => {
    expect(easterSunday(2026)).toBe('2026-04-05');
    expect(easterSunday(2027)).toBe('2027-03-28');
    const h = Object.fromEntries(swissHolidays(2026).map((x) => [x.label, x.date]));
    expect(h['Karfreitag']).toBe('2026-04-03');
    expect(h['Ostermontag']).toBe('2026-04-06');
    expect(h['Auffahrt']).toBe('2026-05-14');
    expect(h['Pfingstmontag']).toBe('2026-05-25');
    expect(h['Weihnachten']).toBe('2026-12-25');
  });

  it('a special day replaces the weekday need; closed means nobody', () => {
    const base = { lunchPeople: 3, dinnerPeople: 5 };
    expect(needFor(base, null)).toEqual(base);
    expect(needFor(base, { date: 'd', label: 'Silvester', closed: false, lunchPeople: 0, dinnerPeople: 8 })).toEqual({ lunchPeople: 0, dinnerPeople: 8 });
    expect(needFor(base, { date: 'd', label: 'Weihnachten', closed: true, lunchPeople: 2, dinnerPeople: 2 })).toEqual({ lunchPeople: 0, dinnerPeople: 0 });
  });

  it('blocks a holiday request on the first day the limit is full', () => {
    const rules = [{ label: 'Weihnachtszeit', startDate: '2026-12-20', endDate: '2027-01-02', maxPeople: 2 }];
    const others = [
      { userId: 'a', startDate: '2026-12-24', endDate: '2026-12-27' },
      { userId: 'b', startDate: '2026-12-25', endDate: '2026-12-31' },
    ];
    expect(vacationConflict({ rules, others, userId: 'c', startDate: '2026-12-21', endDate: '2026-12-23' })).toBeNull();
    expect(vacationConflict({ rules, others, userId: 'c', startDate: '2026-12-23', endDate: '2026-12-28' })).toMatchObject({ date: '2026-12-25', count: 2, max: 2 });
    expect(vacationConflict({ rules, others, userId: 'c', startDate: '2027-02-01', endDate: '2027-02-03' })).toBeNull();
  });

  it('a standard limit per day applies where no period limit does', () => {
    const rules = [{ label: 'Weihnachtszeit', startDate: '2026-12-20', endDate: '2027-01-02', maxPeople: 3 }];
    expect(vacationLimitOn('2026-12-24', rules, 1)).toEqual({ label: 'Weihnachtszeit', maxPeople: 3 }); // the period wins, even if looser
    expect(vacationLimitOn('2027-02-01', rules, 1)).toEqual({ label: 'Standard-Limite', maxPeople: 1 });
    expect(vacationLimitOn('2027-02-01', rules, null)).toBeNull();
    const others = [{ userId: 'a', startDate: '2027-02-02', endDate: '2027-02-02' }];
    expect(vacationConflict({ rules, dailyMax: 1, others, userId: 'c', startDate: '2027-02-01', endDate: '2027-02-03' })).toMatchObject({ date: '2027-02-02', label: 'Standard-Limite', count: 1, max: 1 });
    expect(vacationConflict({ rules, dailyMax: 2, others, userId: 'c', startDate: '2027-02-01', endDate: '2027-02-03' })).toBeNull();
    expect(vacationConflict({ rules, others, userId: 'c', startDate: '2027-02-01', endDate: '2027-02-03' })).toBeNull(); // no standard limit set
  });
});

describe('roster suggestion', () => {
  const people = [
    { userId: 'full', name: 'Voll', employmentType: 'FULL_TIME' as const, pensumPercent: 100, plannedMinutes: 0 },
    { userId: 'part', name: 'Teil', employmentType: 'PART_TIME' as const, pensumPercent: 50, plannedMinutes: 0 },
    { userId: 'casual', name: 'Aushilfe', employmentType: 'ON_CALL' as const, pensumPercent: null, plannedMinutes: 0 },
  ];
  const week = '2026-11-09';
  const days = ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15'];
  const whole = (userId: string, date: string): AvailabilityDay => ({ userId, date, kind: 'AVAILABLE', fromMin: null, toMin: null });
  const needs = days.map((_, i) => (i < 5 ? { lunchPeople: 1, dinnerPeople: 1 } : { lunchPeople: 0, dinnerPeople: 0 }));

  it('fills Lunch and Dinner, keeps contracts and reports gaps', () => {
    const offers = days.slice(0, 5).flatMap((d) => [whole('full', d), whole('part', d)]);
    const { shifts, gaps } = suggestShifts({ weekStart: week, people, needs, offers, away: () => false });
    expect(gaps).toEqual([]);
    expect(shifts.filter((s) => s.service === 'LUNCH')).toHaveLength(5);
    expect(shifts.filter((s) => s.service === 'DINNER')).toHaveLength(5);
    const hours = (id: string) => shifts.filter((s) => s.userId === id).reduce((n, s) => n + (s.endMin - s.startMin), 0);
    expect(hours('part')).toBeLessThanOrEqual(21 * 60 + 45); // 50 % of 42.5 h, with the slack of one shift
    expect(shifts.some((s) => s.userId === 'casual')).toBe(false);
  });

  it('respects holidays, time windows and missing people', () => {
    const offers: AvailabilityDay[] = [
      { userId: 'full', date: days[0]!, kind: 'AVAILABLE', fromMin: 12 * 60, toMin: 14 * 60 + 30 }, // only 2.5 h: too short for a shift
      { userId: 'part', date: days[1]!, kind: 'AVAILABLE', fromMin: 17 * 60 + 30, toMin: 22 * 60 },
      { userId: 'full', date: days[2]!, kind: 'AVAILABLE', fromMin: null, toMin: null },
    ];
    const { shifts, gaps } = suggestShifts({ weekStart: week, people, needs, offers, away: (u, d) => u === 'full' && d === days[2] });
    expect(shifts).toEqual([{ userId: 'part', date: days[1], startMin: 17 * 60 + 30, endMin: 22 * 60, service: 'DINNER' }]);
    expect(gaps.some((g) => g.date === days[0] && g.service === 'LUNCH')).toBe(true);
    expect(gaps.some((g) => g.date === days[2])).toBe(true); // on holiday
  });

  it('uses a person\'s usual times and lets a long block cover both services', () => {
    const usual = [
      { ...people[0]!, usualFromMin: 12 * 60, usualToMin: 21 * 60 }, // 12:00–21:00 covers lunch and dinner
      { userId: 'yen', name: 'Yen', employmentType: 'PART_TIME' as const, pensumPercent: 70, plannedMinutes: 0, usualFromMin: 17 * 60, usualToMin: 21 * 60 + 30 },
    ];
    const offers = [whole('full', days[0]!), whole('yen', days[0]!)];
    const one = [{ lunchPeople: 1, dinnerPeople: 2 }, ...needs.slice(1).map(() => ({ lunchPeople: 0, dinnerPeople: 0 }))];
    const { shifts, gaps } = suggestShifts({ weekStart: week, people: usual, needs: one, offers, away: () => false });
    expect(shifts).toEqual([
      { userId: 'full', date: days[0], startMin: 12 * 60, endMin: 21 * 60, service: 'LUNCH' },
      { userId: 'yen', date: days[0], startMin: 17 * 60, endMin: 21 * 60 + 30, service: 'DINNER' },
    ]);
    expect(gaps).toEqual([]);
  });

  it('lists who can fill a gap, most useful first', () => {
    const offers = [whole('full', days[0]!), whole('part', days[0]!), whole('casual', days[0]!)];
    const planned = [{ userId: 'full', date: days[0]!, startMin: 10 * 60 + 30, endMin: 14 * 60 + 30 }];
    const g = findGaps({ weekStart: week, people, needs: [{ lunchPeople: 1, dinnerPeople: 2 }, ...needs.slice(1).map(() => ({ lunchPeople: 0, dinnerPeople: 0 }))], offers, away: (u) => u === 'part', planned });
    expect(g).toHaveLength(1); // lunch is covered, dinner is short by 2
    expect(g[0]).toMatchObject({ date: days[0], service: 'DINNER', missing: 2 });
    expect(g[0]!.candidates.map((c) => c.userId)).toEqual(['full', 'casual']); // part is on holiday; full already works that day
  });

  it('always prioritises Pensum staff: hours open first, Aushilfe next, a full week last', () => {
    expect([pensumTier(true, 60), pensumTier(false, null), pensumTier(true, 0), pensumTier(true, -30)]).toEqual([0, 1, 2, 2]);
    const date = days[0]!;
    const one = [{ lunchPeople: 0, dinnerPeople: 1 }, ...needs.slice(1).map(() => ({ lunchPeople: 0, dinnerPeople: 0 }))];
    // the Aushilfe already works lunch, the part-timer has only 2 h left (too few for the "contract" pass):
    // before this rule the Aushilfe got dinner because she already worked that day
    const short = [people[2]!, { ...people[1]!, plannedMinutes: Math.round(0.5 * 42.5 * 60) - 120 }];
    const lunch = [{ userId: 'casual', date, startMin: 10 * 60 + 30, endMin: 14 * 60 + 30 }];
    const offers = [whole('casual', date), whole('part', date)];
    expect(suggestShifts({ weekStart: week, people: short, needs: one, offers, away: () => false, existing: lunch }).shifts.map((x) => x.userId)).toEqual(['part']);
    // a Pensum person whose week is already full comes after the Aushilfe
    const full = [people[2]!, { ...people[1]!, plannedMinutes: 30 * 60 }];
    expect(suggestShifts({ weekStart: week, people: full, needs: one, offers, away: () => false }).shifts.map((x) => x.userId)).toEqual(['casual']);
    // "Wer kann diese Lücke füllen?" uses the same order
    const g = findGaps({ weekStart: week, people: short, needs: one, offers, away: () => false, planned: lunch });
    expect(g[0]!.candidates.map((c) => c.userId)).toEqual(['part', 'casual']);
  });

  describe('Oerlikon opening hours', () => {
    const OER_WEEK = '2026-11-16'; // Mon 16 – Sun 22 Nov
    const oerDays = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22'];
    const wholeDay = (userId: string, date: string): AvailabilityDay => ({ userId, date, kind: 'AVAILABLE', fromMin: null, toMin: null });
    const crew = [
      { userId: 'k', name: 'Kiet', employmentType: 'FULL_TIME' as const, pensumPercent: 100, plannedMinutes: 0 },
      { userId: 'm', name: 'Mallika', employmentType: 'PART_TIME' as const, pensumPercent: 80, plannedMinutes: 0 },
    ];
    const needs = oerDays.map(() => ({ lunchPeople: 2, dinnerPeople: 2 }));
    const offers = crew.flatMap((p) => oerDays.map((d) => wholeDay(p.userId, d)));
    const run = (people = crew) => suggestShifts({ weekStart: OER_WEEK, people, needs, offers, away: () => false, dayHours: (d) => dayHoursOf('oerlikon', d) });

    it('opening hours: Mon–Fri 11:30–14:30 and 17:30–22:00, Saturday 11:00–22:00, Sunday closed', () => {
      expect(dayHoursOf('oerlikon', '2026-11-16')).toMatchObject({ closed: false, lunch: { fromMin: 690, toMin: 870 }, dinner: { fromMin: 1050, toMin: 1320 }, wholeDay: false });
      expect(dayHoursOf('oerlikon', '2026-11-21')).toMatchObject({ closed: false, wholeDay: true, lunch: { fromMin: 660 } });
      expect(dayHoursOf('oerlikon', '2026-11-22').closed).toBe(true);
      expect(dayHoursOf('winterthur', '2026-11-22').closed).toBe(false); // Winterthur keeps its standard times
    });

    it('staff come 60 min (first person) and 30 min (the others) before opening', () => {
      const { shifts } = run();
      const mon = shifts.filter((x) => x.date === '2026-11-16');
      const lunch = mon.filter((x) => x.service === 'LUNCH').sort((a, b) => a.startMin - b.startMin);
      expect(lunch.map((x) => [x.startMin, x.endMin])).toEqual([[10 * 60 + 30, 14 * 60 + 30], [11 * 60, 14 * 60 + 30]]); // 10:30 and 11:00, to the end of lunch
      const dinner = mon.filter((x) => x.service === 'DINNER').sort((a, b) => a.startMin - b.startMin);
      expect(dinner.map((x) => [x.startMin, x.endMin])).toEqual([[16 * 60 + 30, 22 * 60], [17 * 60, 22 * 60]]); // 16:30 and 17:00
    });

    it('Sunday is closed: nobody is planned and nothing is missing', () => {
      const { shifts, gaps } = run();
      expect(shifts.some((x) => x.date === '2026-11-22')).toBe(false);
      expect(gaps.some((g) => g.date === '2026-11-22')).toBe(false);
    });

    it('Saturday: staff stay the whole day, as far as their remaining hours allow', () => {
      const fresh = run().shifts.filter((x) => x.date === '2026-11-21');
      // plenty of hours left (nothing planned before Saturday in this run is false, so look at the first person)
      expect(fresh.length).toBeGreaterThan(0);
      expect(Math.max(...fresh.map((x) => x.endMin))).toBe(22 * 60); // someone stays until closing
      expect(Math.min(...fresh.map((x) => x.startMin))).toBe(10 * 60); // and the first came 60 min before 11:00
      // a person with only 5 h left stays for 5 h net (plus the legal break), not the whole day
      const tired = suggestShifts({
        weekStart: OER_WEEK, people: [{ ...crew[0]!, plannedMinutes: 100 * 60 - 0 + 0 + (42.5 * 60 - 100 * 60) + 37.5 * 60 }], // 5 h left of 42.5 h
        needs: oerDays.map((_, i) => (i === 5 ? { lunchPeople: 1, dinnerPeople: 0 } : { lunchPeople: 0, dinnerPeople: 0 })),
        offers: oerDays.map((d) => wholeDay('k', d)), away: () => false, dayHours: (d) => dayHoursOf('oerlikon', d),
      }).shifts.find((x) => x.date === '2026-11-21');
      expect(tired).toBeDefined();
      expect(tired!.endMin - tired!.startMin).toBeLessThanOrEqual(5 * 60 + 30); // 5 h + 15–30 min break
      expect(tired!.endMin).toBeGreaterThanOrEqual(14 * 60 + 30); // but at least the lunch service
    });
  });

  describe('everybody works at least one Sunday a month', () => {
    const SUN_WEEK = '2026-11-23'; // Sunday 29 Nov
    const mk = (userId: string, sundays: number) => ({ userId, name: userId, employmentType: 'FULL_TIME' as const, pensumPercent: 100, plannedMinutes: 0, sundays });
    const days = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'];
    const needsSun = (n: number) => days.map((_, i) => (i === 6 ? { lunchPeople: n, dinnerPeople: 0 } : { lunchPeople: 0, dinnerPeople: 0 }));
    const offersFor = (ids: string[]): AvailabilityDay[] => ids.map((id) => ({ userId: id, date: '2026-11-29', kind: 'AVAILABLE', fromMin: null, toMin: null }));

    it('on a Sunday the people with the fewest Sundays this month come first', () => {
      const people = [mk('twice', 2), mk('never', 0), mk('once', 1)];
      const one = suggestShifts({ weekStart: SUN_WEEK, people, needs: needsSun(1), offers: offersFor(['twice', 'never', 'once']), away: () => false });
      expect(one.shifts.map((x) => x.userId)).toEqual(['never']);
      const two = suggestShifts({ weekStart: SUN_WEEK, people, needs: needsSun(2), offers: offersFor(['twice', 'never', 'once']), away: () => false });
      expect(two.shifts.map((x) => x.userId).sort()).toEqual(['never', 'once']);
    });

    it('over a month everybody gets a Sunday: the rotation moves on week by week', () => {
      const ids = ['a', 'b', 'c', 'd'];
      const sundays = new Map(ids.map((id) => [id, 0]));
      for (const sunday of ['2026-11-01', '2026-11-08', '2026-11-15', '2026-11-22']) {
        const monday = new Date(new Date(`${sunday}T00:00:00Z`).getTime() - 6 * 86400000).toISOString().slice(0, 10);
        const people = ids.map((id) => mk(id, sundays.get(id)!));
        const r = suggestShifts({ weekStart: monday, people, needs: [0, 0, 0, 0, 0, 0, 1].map((n) => ({ lunchPeople: n, dinnerPeople: 0 })), offers: ids.map((id) => ({ userId: id, date: sunday, kind: 'AVAILABLE' as const, fromMin: null, toMin: null })), away: () => false });
        for (const sh of r.shifts) sundays.set(sh.userId, sundays.get(sh.userId)! + 1);
      }
      expect([...sundays.values()]).toEqual([1, 1, 1, 1]);
    });
  });
});
