import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { DINNER_WINDOW, LUNCH_WINDOW } from '../../domain/availability';
import {
  ABSENCE_LABEL,
  EMPLOYMENT_LABEL,
  formatTime,
  isLunch,
  shiftNetMinutes,
  stationsOf,
  weekDates,
  weekdayShort,
  weeklyTargetCorridor,
  type Absence,
  type RosterPerson,
  type Shift,
} from '../../domain/roster';
import { countWeekdays, dailyCreditMinutes } from '../../domain/hours';
import { LOGO_PNG_BASE64 } from './logo-data';

/**
 * The weekly plan as PDF (A4 landscape), in the layout of the paper plan the restaurants know,
 * with the extras that make it useful at a glance:
 *   page 1  the station plan: who stands where, Lunch / Dinner per day, how many people per service
 *   page 2  the plan by person: times, holidays, hours against the contract, people and hours per day,
 *           and below it holidays, special days, open shifts and the week's totals
 * A draft carries an "ENTWURF" watermark so nobody takes it for the final plan.
 */
const W = 841.89;
const H = 595.28;
const M = 28;
const NAVY = rgb(0.035, 0.078, 0.114);
const RED = rgb(0xac / 255, 0x20 / 255, 0x25 / 255);
const MUTED = rgb(0.45, 0.45, 0.45);
const FAINT = rgb(0.62, 0.62, 0.62);
const HEAD = rgb(0.875, 0.898, 0.855); // day header
const HEAD2 = rgb(0.914, 0.933, 0.898); // Lunch / Dinner header
const GREY = rgb(0.92, 0.92, 0.91);
const PAPER = rgb(0.965, 0.965, 0.95);
const LINE = rgb(1, 1, 1);
const OK = rgb(0.12, 0.42, 0.23);
const WARN = rgb(0.76, 0.5, 0.05);

const hex = (c: string) => rgb(parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255);

const DAY_NAMES = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const dm = (iso: string) => `${iso.slice(8)}.${iso.slice(5, 7)}.`;
const dmy = (iso: string) => `${iso.slice(8)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const hoursText = (min: number) => `${(Math.round(min / 6) / 10).toFixed(1)} h`;

/** ISO week number (KW). */
function isoWeek(iso: string): number {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function safe(font: PDFFont, text: string): string {
  let out = '';
  for (const ch of text.normalize('NFC')) {
    try {
      font.encodeText(ch);
      out += ch;
    } catch {
      out += ch.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, '?');
    }
  }
  return out;
}

export interface RosterPdfInput {
  siteId: string;
  siteName: string;
  weekStart: string;
  people: readonly RosterPerson[];
  shifts: readonly Shift[];
  /** The same people's shifts at the other site(s) this week: they count towards the weekly hours. */
  elsewhere?: readonly (Shift & { site: string; siteName?: string; siteShort?: string })[];
  generatedAt: Date;
  /** A draft gets an "ENTWURF" watermark. */
  status?: 'DRAFT' | 'PUBLISHED';
  absences?: readonly Pick<Absence, 'userId' | 'startDate' | 'endDate' | 'type'>[];
  /**
   * People whose main site is another one (planned here now and then). On the person page they are
   * listed only in a week they have a shift here.
   */
  guests?: readonly string[];
  /** Holidays, Silvester, closed days. */
  specialDays?: readonly { date: string; label: string; closed: boolean }[];
}

/**
 * The order of people in the PDF: the Leitung (Geschäftsleitung, e.g. Xuan) on top, then everybody
 * with a Pensum from high to low (100 %, 80 %, 70 %, 50 %), the Aushilfen at the bottom; by name within a group.
 */
export function orderPeople<T extends Pick<RosterPerson, 'name' | 'employmentType' | 'pensumPercent'>>(people: readonly T[]): T[] {
  const group = (p: T) => (p.employmentType === 'MANAGEMENT' ? 0 : p.employmentType === 'ON_CALL' ? 2 : 1);
  return [...people].sort((a, b) => group(a) - group(b) || (group(a) === 1 ? (b.pensumPercent ?? 0) - (a.pensumPercent ?? 0) : 0) || a.name.localeCompare(b.name, 'de'));
}

export async function renderRosterPdf(input: RosterPdfInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Dienstplan ${input.siteName} ${input.weekStart}`);
  pdf.setAuthor('AsiaWay');
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await pdf.embedPng(Buffer.from(LOGO_PNG_BASE64, 'base64'));
  const dates = weekDates(input.weekStart);
  const names = new Map(input.people.map((p) => [p.userId, p.name]));
  const stations = stationsOf(input.siteId);
  const stationOf = (name: string) => stations.find((s) => s.name === name);
  const absences = input.absences ?? [];
  const specials = new Map((input.specialDays ?? []).map((s) => [s.date, s]));
  const draft = input.status === 'DRAFT';
  const kw = isoWeek(input.weekStart);
  const range = `${Number(dates[0]!.slice(8))}. ${dates[0]!.slice(5, 7) === dates[6]!.slice(5, 7) ? '' : MONTHS[Number(dates[0]!.slice(5, 7)) - 1] + ' '}– ${Number(dates[6]!.slice(8))}. ${MONTHS[Number(dates[6]!.slice(5, 7)) - 1]} ${dates[6]!.slice(0, 4)}`;

  const pages: PDFPage[] = [];
  const text = (page: PDFPage, value: string, x: number, y: number, size: number, font = regular, color = NAVY) => page.drawText(safe(font, value), { x, y, size, font, color });
  const centered = (page: PDFPage, value: string, cx: number, y: number, size: number, font = regular, color = NAVY) => {
    const v = safe(font, value);
    page.drawText(v, { x: cx - font.widthOfTextAtSize(v, size) / 2, y, size, font, color });
  };
  /** The text cut with "…" so it fits into the width. */
  const fit = (value: string, font: PDFFont, size: number, width: number) => {
    let v = safe(font, value);
    if (font.widthOfTextAtSize(v, size) <= width) return v;
    while (v.length > 1 && font.widthOfTextAtSize(`${v}…`, size) > width) v = v.slice(0, -1);
    return `${v.trimEnd()}…`;
  };
  /** The text broken into lines that fit into the width (a word too long is cut with "…"). */
  const wrap = (value: string, font: PDFFont, size: number, width: number): string[] => {
    const lines: string[] = [];
    let line = '';
    for (const word of safe(font, value).split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    return lines.map((l) => fit(l, font, size, width));
  };
  const box = (page: PDFPage, x: number, y: number, w: number, h: number, color: ReturnType<typeof rgb>) => page.drawRectangle({ x, y, width: w, height: h, color, borderColor: LINE, borderWidth: 0.8 });

  const newPage = (title: string) => {
    const page = pdf.addPage([W, H]);
    pages.push(page);
    text(page, title, M, H - M - 8, 17, bold, RED);
    text(page, `${input.siteName} · KW ${kw} · ${range}`, M, H - M - 23, 9.5, bold, NAVY);
    const lh = 24;
    const lw = (lh * logo.width) / logo.height;
    page.drawImage(logo, { x: W - M - lw, y: H - M - lh + 4, width: lw, height: lh });
    // status pill under the logo
    const label = draft ? 'Entwurf' : 'Veröffentlicht';
    const pw = bold.widthOfTextAtSize(label, 7) + 14;
    page.drawRectangle({ x: W - M - pw, y: H - M - lh - 14, width: pw, height: 11, color: draft ? rgb(1, 0.93, 0.78) : rgb(0.86, 0.94, 0.88) });
    centered(page, label, W - M - pw / 2, H - M - lh - 11.5, 7, bold, draft ? WARN : OK);
    return page;
  };

  const labelW = 150;
  const colW = (W - 2 * M - labelW) / 14;
  const top = H - M - 44;
  const bottom = 40;

  const dayHeader = (page: PDFPage, labels: [string, string?]): number => {
    const y = top;
    box(page, M, y - 32, labelW, 32, HEAD);
    text(page, labels[0], M + 5, y - 20, 8, bold);
    if (labels[1]) text(page, labels[1], M + 80, y - 20, 8, bold);
    dates.forEach((d, i) => {
      const x = M + labelW + i * 2 * colW;
      const special = specials.get(d);
      box(page, x, y - 22, 2 * colW, 22, special ? rgb(0.98, 0.9, 0.9) : HEAD);
      centered(page, `${DAY_NAMES[i]} ${dm(d)}`, x + colW, y - 9, 7.4, bold);
      if (special) centered(page, fit(`${special.label}${special.closed ? ' · geschlossen' : ''}`, regular, 5.6, 2 * colW - 4), x + colW, y - 17.5, 5.6, bold, RED);
      box(page, x, y - 32, colW, 10, HEAD2);
      box(page, x + colW, y - 32, colW, 10, HEAD2);
      centered(page, 'Lunch', x + colW / 2, y - 29.5, 5.8, regular, MUTED);
      centered(page, 'Dinner', x + colW * 1.5, y - 29.5, 5.8, regular, MUTED);
    });
    return y - 32;
  };

  const covers = (s: Shift, w: { fromMin: number; toMin: number }) => s.userId !== null && s.startMin < w.toMin && s.endMin > w.fromMin;
  // where the site's stations name their area, only those count as service (not Office or cleaning)
  const servesGuests = (s: Shift) => !stations.some((st) => st.group) || Boolean(stationOf(s.station)?.group);
  const peopleIn = (date: string, w: { fromMin: number; toMin: number }) => new Set(input.shifts.filter((s) => s.date === date && covers(s, w) && servesGuests(s)).map((s) => s.userId)).size;

  // ---- Page 1: station plan ------------------------------------------------------------
  {
    // One row per station. Each cell lists its people by start time; a shift's task (if any) is a
    // small line under the time instead of a row of its own, so free-text tasks never split the plan.
    // The page is laid out at scale 1 first; when that leaves room, everything (rows and text) grows
    // until the plan fills the sheet, so it stays readable on the wall and on a phone.
    const task = (s: Shift) => s.roleLabel?.trim() || null;
    /** The small third line: the break (if any) and the task (if any). */
    const smallLine = (s: Shift) => [s.breakMin > 0 ? `Pause ${s.breakMin}'` : '', task(s) ?? ''].filter(Boolean).join(' · ') || null;
    const used = stations.map((station) => ({ station, inStation: input.shifts.filter((s) => s.station === station.name) })).filter((r) => r.inStation.length > 0);
    const cellOf = (inStation: readonly Shift[], d: string, lunch: boolean) => inStation.filter((s) => s.date === d && isLunch(s.startMin) === lunch).sort((a, b) => a.startMin - b.startMin);
    const entryH = (s: Shift, k: number) => (smallLine(s) ? 20 : 13.2) * k;
    const cellH = (list: readonly Shift[], k: number) => list.reduce((n, s) => n + entryH(s, k), 0);
    const titleSize = (k: number) => Math.min(7.2 * k, 9.5);
    const titleLinesOf = (title: string, k: number) => wrap(title, bold, titleSize(k), labelW - 12).slice(0, 4);
    const rowHOf = (r: (typeof used)[number], k: number) =>
      Math.max(17 * k, titleLinesOf(r.station.title, k).length * titleSize(k) * 1.25 + 8, ...dates.flatMap((d) => [cellOf(r.inStation, d, true), cellOf(r.inStation, d, false)].map((l) => cellH(l, k) + 4.5 * k)));
    // service counts per area (EG / OG …) next to the total, where a site has more than one area
    const groupsIn = (date: string, w: { fromMin: number; toMin: number }) => {
      const out = new Map<string, Set<string>>();
      for (const s of input.shifts) {
        const g = stationOf(s.station)?.group;
        if (!g || s.date !== date || !covers(s, w)) continue;
        if (!out.has(g)) out.set(g, new Set());
        out.get(g)!.add(s.userId!);
      }
      const order = (g: string) => stations.findIndex((st) => st.group === g);
      return [...out].sort((a, b) => order(a[0]) - order(b[0])).map(([g, ids]) => `${g} ${ids.size}`);
    };
    const anyBreakdown = dates.some((d) => [LUNCH_WINDOW, DINNER_WINDOW].some((w) => groupsIn(d, w).length > 1));
    const countH = (k: number) => (anyBreakdown ? 22 : 14) * Math.min(k, 1.3);
    const totalH = (k: number) => used.reduce((n, r) => n + rowHOf(r, k), 0) + 4 + countH(k);
    const room = top - 32 - (bottom + 6);
    let k = 1.7;
    while (k > 1 && totalH(k) > room) k = Math.round((k - 0.05) * 100) / 100;
    if (totalH(k) > room) k = 1; // too much for one page even at scale 1: it continues on the next page
    /** The largest size up to `want` (never below `min`) at which the text fits the width. */
    const sizeFor = (value: string, font: PDFFont, want: number, min: number, width: number) => {
      const w1 = font.widthOfTextAtSize(safe(font, value), 1);
      return Math.max(min, Math.min(want, (width * 0.97) / w1));
    };

    let page = newPage('Dienstplan · Stationen');
    let y = dayHeader(page, ['STATIONEN']);
    const ensure = (need: number) => {
      if (y - need < bottom + 6) {
        page = newPage('Dienstplan · Stationen (Fortsetzung)');
        y = dayHeader(page, ['STATIONEN']);
      }
    };
    for (const r of used) {
      const { station, inStation } = r;
      const rowH = rowHOf(r, k);
      ensure(rowH);
      const ink = station.textColor ? hex(station.textColor) : NAVY;
      box(page, M, y - rowH, labelW, rowH, hex(station.color));
      // the station's full title, wrapped, in the label column
      const ts = titleSize(k);
      const lines = titleLinesOf(station.title, k);
      lines.forEach((line, n) => text(page, line, M + 6, y - rowH / 2 + ((lines.length - 1) / 2 - n) * ts * 1.25 - ts * 0.35, ts, bold, ink));
      dates.forEach((d, i) => {
        for (const lunch of [true, false]) {
          const x = M + labelW + i * 2 * colW + (lunch ? 0 : colW);
          const list = cellOf(inStation, d, lunch);
          box(page, x, y - rowH, colW, rowH, list.length ? hex(station.color) : GREY);
          // the cell is shared out in proportion to what each person shows (a task line takes more room),
          // each person centred in their band, a thin line between persons
          const stretch = rowH / Math.max(1, cellH(list, k));
          let cursor = y;
          list.forEach((s, n) => {
            const band = entryH(s, k) * stretch;
            const mid = cursor - band / 2;
            if (n > 0) page.drawLine({ start: { x: x + 4, y: cursor }, end: { x: x + colW - 4, y: cursor }, thickness: 0.5, color: ink, opacity: 0.35 });
            const label = smallLine(s);
            const name = s.userId ? (names.get(s.userId) ?? '?') : 'OFFEN';
            const nameSize = sizeFor(name, bold, Math.min(6.8 * k, 9.5), 6.8, colW - 4);
            const time = `${formatTime(s.startMin)}-${formatTime(s.endMin)}`;
            const timeSize = sizeFor(time, regular, Math.min(5.2 * k, 7.8), 4.6, colW - 3);
            const taskSize = 4.6 * Math.min(k, 1.3);
            // the block (name, time, task) centred on the band
            const block = nameSize * 0.72 + 2 * k + timeSize * 0.72 + (label ? 2 * k + taskSize * 0.72 : 0);
            const nameY = mid + block / 2 - nameSize * 0.72;
            centered(page, fit(name, bold, nameSize, colW - 3), x + colW / 2, nameY, nameSize, bold, s.userId ? ink : RED);
            const timeY = nameY - 2 * k - timeSize * 0.72 - 0.6;
            centered(page, fit(time, regular, timeSize, colW - 3), x + colW / 2, timeY, timeSize, regular, ink);
            if (label) {
              const v = fit(label, regular, taskSize, colW - 4);
              page.drawText(v, { x: x + colW / 2 - regular.widthOfTextAtSize(v, taskSize) / 2, y: timeY - 2 * k - taskSize * 0.72 - 0.4, size: taskSize, font: regular, color: ink, opacity: 0.7 });
            }
            cursor -= band;
          });
        }
      });
      y -= rowH;
    }
    if (input.shifts.length === 0) text(page, 'Für diese Woche sind noch keine Schichten geplant.', M, y - 20, 9);
    // How many people work each service, and per area where the site has several
    if (input.shifts.length > 0) {
      const ch = countH(k);
      const cs = Math.min(k, 1.3);
      ensure(ch + 4);
      y -= 4;
      box(page, M, y - ch, labelW, ch, HEAD);
      text(page, 'Personen im Service', M + 5, y - ch / 2 - 2.5 * cs, 7 * cs, bold);
      dates.forEach((d, i) => {
        for (const lunch of [true, false]) {
          const x = M + labelW + i * 2 * colW + (lunch ? 0 : colW);
          const w = lunch ? LUNCH_WINDOW : DINNER_WINDOW;
          const n = peopleIn(d, w);
          const parts = groupsIn(d, w);
          box(page, x, y - ch, colW, ch, HEAD2);
          const split = anyBreakdown && parts.length > 1;
          centered(page, n > 0 ? String(n) : '–', x + colW / 2, split ? y - 9.5 * cs : y - ch / 2 - 2.6 * cs, 7.4 * cs, bold, n > 0 ? NAVY : FAINT);
          if (split) {
            const v = parts.join(' · ');
            const size = sizeFor(v, regular, 5.4 * cs, 4.2, colW - 3);
            centered(page, fit(v, regular, size, colW - 3), x + colW / 2, y - ch + 4 * cs, size, regular, MUTED);
          }
        }
      });
    }
  }

  // ---- Page 2: plan by person ------------------------------------------------------------
  const guests = new Set(input.guests ?? []);
  const team = orderPeople(input.people).filter((p) => !guests.has(p.userId) || input.shifts.some((s) => s.userId === p.userId));
  // a row for everyone on the team, also without a shift this week (their row shows dashes);
  // such a row is a bit lower, so a full team still fits on one page
  const inWeek = (p: RosterPerson) =>
    input.shifts.some((s) => s.userId === p.userId) ||
    (input.elsewhere ?? []).some((s) => s.userId === p.userId) ||
    (input.absences ?? []).some((a) => a.userId === p.userId && a.startDate <= dates[6]! && a.endDate >= dates[0]!);
  const byPerson = team;
  const minutesHere = (id: string) => input.shifts.filter((s) => s.userId === id).reduce((n, s) => n + shiftNetMinutes(s), 0);
  const elsewhereOf = (id: string) => (input.elsewhere ?? []).filter((s) => s.userId === id);
  // the weekly hours over every site: that is what the contract target is about
  const minutesOf = (id: string) => minutesHere(id) + elsewhereOf(id).reduce((n, s) => n + shiftNetMinutes(s), 0);
  const absenceOn = (id: string, date: string) => absences.find((a) => a.userId === id && a.startDate <= date && date <= a.endDate);
  /** Holiday and sick weekdays of the week: they count as worked against the contract, as in the month totals. */
  const creditOf = (id: string, pensum: number) => {
    const days = absences.filter((a) => a.userId === id && (a.type === 'VACATION' || a.type === 'SICK')).reduce((n, a) => n + countWeekdays(a.startDate, a.endDate, dates[0]!, dates[6]!), 0);
    const types = [...new Set(absences.filter((a) => a.userId === id && a.startDate <= dates[6]! && a.endDate >= dates[0]! && (a.type === 'VACATION' || a.type === 'SICK')).map((a) => ABSENCE_LABEL[a.type]))];
    return { days, minutes: days * dailyCreditMinutes(pensum), label: types.join('/') };
  };
  {
    let page = newPage('Dienstplan · Mitarbeitende');
    const nameW = 64;
    const contractW = 40;
    const hoursW = labelW - nameW - contractW;
    const headerFor = (p: PDFPage) => {
      const y = dayHeader(p, ['MITARBEITENDE']);
      // replace the single label block by three columns
      box(p, M, y, labelW, 32, HEAD);
      text(p, 'Name', M + 5, y + 12, 7.5, bold);
      text(p, 'Vertrag', M + nameW + 3, y + 12, 7.5, bold);
      text(p, 'Stunden', M + nameW + contractW + 3, y + 12, 7.5, bold);
      return y;
    };
    let y = headerFor(page);
    const cellsOf = (id: string) => {
      const mine = input.shifts.filter((s) => s.userId === id);
      return (d: string, lunch: boolean) => mine.filter((s) => s.date === d && isLunch(s.startMin) === lunch).sort((a, b) => a.startMin - b.startMin);
    };
    const hasNoteOf = (id: string) => elsewhereOf(id).length > 0 || absences.some((a) => a.userId === id && a.startDate <= dates[6]! && a.endDate >= dates[0]!);
    const heightOf = (person: RosterPerson, compact: boolean) => {
      if (!inWeek(person)) return compact ? 13 : 18; // no shift: a low row with dashes
      const cell = cellsOf(person.userId);
      // a shift with a break needs a second line
      const most = Math.max(1, ...dates.flatMap((d) => [cell(d, true), cell(d, false)].map((l) => l.reduce((n, s) => n + (s.breakMin > 0 ? 1.45 : 1), 0))));
      // a little taller when the hours box also says how much is worked at the other site
      return compact ? Math.max(hasNoteOf(person.userId) ? 24 : 19, most * 8 + 6) : Math.max(hasNoteOf(person.userId) ? 28 : 22, most * 9 + 8);
    };
    // a large team gets slightly lower rows, so the table and its summary still fit on this page
    const FOOTER = 180; // day totals, legend and the four summary columns
    const compact = byPerson.reduce((n, x) => n + heightOf(x, false), 0) > y - bottom - FOOTER;
    for (const person of byPerson) {
      const mine = input.shifts.filter((s) => s.userId === person.userId);
      const cell = cellsOf(person.userId);
      const abroad = elsewhereOf(person.userId);
      const hasNote = hasNoteOf(person.userId);
      const rowH = heightOf(person, compact);
      if (y - rowH < bottom + 30) {
        page = newPage('Dienstplan · Mitarbeitende (Fortsetzung)');
        y = headerFor(page);
      }
      box(page, M, y - rowH, nameW, rowH, PAPER);
      text(page, fit(person.name, bold, 8, nameW - 6), M + 4, y - rowH / 2 - 2.5, 8, bold);
      box(page, M + nameW, y - rowH, contractW, rowH, PAPER);
      const hasPensum = (person.employmentType === 'FULL_TIME' || person.employmentType === 'PART_TIME') && person.pensumPercent;
      text(page, fit(hasPensum ? `${person.pensumPercent} %` : person.employmentType === 'MANAGEMENT' ? 'Leitung' : EMPLOYMENT_LABEL[person.employmentType], regular, 6.8, contractW - 4), M + nameW + 3, y - rowH / 2 - 2.5, 6.8);
      // hours against the contract
      box(page, M + nameW + contractW, y - rowH, hoursW, rowH, PAPER);
      const worked = minutesOf(person.userId);
      const credit = hasPensum ? creditOf(person.userId, person.pensumPercent!) : { days: 0, minutes: 0, label: '' };
      const hx = M + nameW + contractW + 3;
      // small notes under the total: what is worked at the other site, holiday / sick days credited
      const notes: string[] = [];
      if (abroad.length > 0) notes.push(`davon ${hoursText(abroad.reduce((n, s) => n + shiftNetMinutes(s), 0))} ${[...new Set(abroad.map((s) => s.siteShort ?? s.siteName ?? s.site))].join(', ')}`);
      if (credit.days > 0) notes.push(`+${credit.days} ${credit.days === 1 ? 'Tag' : 'Tage'} ${credit.label}`);
      const lift = notes.length > 0 ? 3 : 0;
      text(page, worked > 0 ? hoursText(worked) : '–', hx, y - rowH / 2 + 1 + lift, 7.5, bold, worked > 0 ? NAVY : FAINT);
      notes.slice(0, 1).forEach((note) => text(page, fit(note, regular, 5, hoursW - 4), hx, y - rowH / 2 - 4, 5, regular, FAINT));
      if (hasPensum) {
        const c = weeklyTargetCorridor(person.pensumPercent!);
        // holiday and sick weekdays count as worked, so a week off does not look under-planned
        // (credited days fill the target up to its top, never past it: a week with holidays is not "too much")
        const counted = Math.max(worked, Math.min(worked + credit.minutes, c.maxMin));
        const tone = worked > c.maxMin ? RED : counted < c.minMin ? WARN : OK;
        const barW = hoursW - 8;
        const barY = y - rowH / 2 - (notes.length > 0 ? 10 : 8);
        const scaleW = (m: number) => Math.min(barW, (m / (c.maxMin * 1.15)) * barW);
        page.drawRectangle({ x: hx, y: barY, width: barW, height: 3, color: rgb(0.85, 0.85, 0.83) });
        // credited days in a lighter shade after the worked hours
        if (credit.minutes > 0) page.drawRectangle({ x: hx, y: barY, width: scaleW(counted), height: 3, color: tone, opacity: 0.4 });
        page.drawRectangle({ x: hx, y: barY, width: scaleW(worked), height: 3, color: tone });
      }
      dates.forEach((d, i) => {
        const x0 = M + labelW + i * 2 * colW;
        const away = absenceOn(person.userId, d);
        if (away && mine.every((s) => s.date !== d)) {
          // holiday / sick leave: one band over the whole day
          box(page, x0, y - rowH, 2 * colW, rowH, away.type === 'VACATION' ? rgb(0.84, 0.88, 0.95) : rgb(0.95, 0.86, 0.86));
          centered(page, ABSENCE_LABEL[away.type], x0 + colW, y - rowH / 2 - 2, 6.4, bold, away.type === 'VACATION' ? rgb(0.2, 0.3, 0.55) : RED);
          return;
        }
        for (const lunch of [true, false]) {
          const x = x0 + (lunch ? 0 : colW);
          const list = cell(d, lunch);
          if (list.length === 0) {
            box(page, x, y - rowH, colW, rowH, GREY);
            const there = abroad.filter((s) => s.date === d && isLunch(s.startMin) === lunch);
            if (there.length > 0) {
              // working at the other site: shown in grey so nobody plans the person twice
              const o = there[0]!;
              centered(page, `${formatTime(o.startMin)} - ${formatTime(o.endMin)}`, x + colW / 2, y - rowH / 2 + 1, 5.6, regular, FAINT);
              centered(page, fit(`in ${o.siteName ?? o.site}`, regular, 4.8, colW - 4), x + colW / 2, y - rowH / 2 - 5, 4.8, regular, FAINT);
            } else centered(page, '-', x + colW / 2, y - rowH / 2 - 2, 7, regular, FAINT);
          }
          // a shift with a break gets a taller band, for its "Pause" line
          const weight = (s: Shift) => (s.breakMin > 0 ? 1.45 : 1);
          const unit = rowH / Math.max(1, list.reduce((n, s) => n + weight(s), 0));
          let cursor = y;
          list.forEach((s) => {
            const st = stationOf(s.station);
            const band = unit * weight(s);
            box(page, x, cursor - band, colW, band, hex(st?.color ?? '#e3e1df'));
            const ink = st?.textColor ? hex(st.textColor) : NAVY;
            const mid = cursor - band / 2;
            const timeY = s.breakMin > 0 ? mid + 1 : mid - 2;
            centered(page, `${formatTime(s.startMin)} - ${formatTime(s.endMin)}`, x + colW / 2, timeY, 6, bold, ink);
            if (s.breakMin > 0) centered(page, `Pause ${s.breakMin}'`, x + colW / 2, timeY - 6.4, 4.8, regular, ink);
            cursor -= band;
          });
        }
      });
      y -= rowH;
    }
    // totals per day
    if (y - 30 < bottom) {
      page = newPage('Dienstplan · Mitarbeitende (Fortsetzung)');
      y = headerFor(page);
    }
    y -= 3;
    for (const row of ['Personen', 'Stunden'] as const) {
      box(page, M, y - 13, labelW, 13, HEAD);
      text(page, row === 'Personen' ? 'Personen pro Tag' : 'Stunden pro Tag', M + 5, y - 9.5, 7, bold);
      dates.forEach((d, i) => {
        const x = M + labelW + i * 2 * colW;
        box(page, x, y - 13, 2 * colW, 13, HEAD2);
        const dayShifts = input.shifts.filter((s) => s.date === d && s.userId);
        const value = row === 'Personen' ? String(new Set(dayShifts.map((s) => s.userId)).size) : hoursText(dayShifts.reduce((n, s) => n + shiftNetMinutes(s), 0));
        centered(page, value, x + colW, y - 9.5, 7.2, bold);
      });
      y -= 13;
    }
    // Legend
    y -= 12;
    if (y - 28 < bottom) {
      page = newPage('Dienstplan · Mitarbeitende (Fortsetzung)');
      y = top - 10;
    }
    let lx = M;
    text(page, 'LEGENDE', lx, y - 8, 7, bold);
    lx += 46;
    for (const s of stations) {
      const w = Math.min(150, regular.widthOfTextAtSize(safe(regular, s.name), 6.5) + 14);
      box(page, lx, y - 12, w, 12, hex(s.color));
      centered(page, s.name, lx + w / 2, y - 8.5, 6.5, bold, s.textColor ? hex(s.textColor) : NAVY);
      lx += w + 4;
    }
    text(page, "Pause 30' = Pause in Minuten, nicht zeitlich festgelegt: jede Person nimmt sie, wann sie möchte. Die Pause ist in den Stunden schon abgezogen.", M, y - 25, 6.4, regular, MUTED);

    // What the Leitung wants to know at a glance, in four short columns
    y -= 44;
    const colWidth = (W - 2 * M) / 4;
    const need = 14 + 5 * 10;
    if (y - need < bottom) {
      page = newPage('Dienstplan · Mitarbeitende (Fortsetzung)');
      y = top - 6;
    }
    const column = (index: number, heading: string, items: { t: string; c?: ReturnType<typeof rgb> }[]) => {
      const x = M + index * colWidth;
      page.drawRectangle({ x, y: y - 2, width: colWidth - 8, height: 0.8, color: RED });
      text(page, heading, x, y - 12, 7, bold, RED);
      items.slice(0, 5).forEach((it, k) => text(page, fit(it.t, regular, 7, colWidth - 12), x, y - 23 - k * 10, 7, regular, it.c ?? NAVY));
      if (items.length > 5) text(page, `… und ${items.length - 5} weitere`, x, y - 23 - 5 * 10, 6.4, regular, MUTED);
    };
    const listed = new Set(byPerson.map((p) => p.userId));
    const weekAbs = absences.filter((a) => a.startDate <= dates[6]! && a.endDate >= dates[0]! && listed.has(a.userId));
    column(0, 'FERIEN & ABWESENHEIT', weekAbs.length ? weekAbs.map((a) => ({ t: `${names.get(a.userId) ?? '?'}: ${ABSENCE_LABEL[a.type]} ${dm(a.startDate < dates[0]! ? dates[0]! : a.startDate)}${a.endDate > a.startDate ? `–${dm(a.endDate > dates[6]! ? dates[6]! : a.endDate)}` : ''}` })) : [{ t: 'Keine', c: MUTED }]);
    const sp = dates.filter((d) => specials.has(d));
    column(1, 'BESONDERE TAGE', sp.length ? sp.map((d) => ({ t: `${weekdayShort(d)} ${dm(d)}: ${specials.get(d)!.label}${specials.get(d)!.closed ? ' (geschlossen)' : ''}` })) : [{ t: 'Keine', c: MUTED }]);
    const openShifts = input.shifts.filter((s) => !s.userId);
    column(2, 'OFFENE SCHICHTEN', openShifts.length ? openShifts.map((s) => ({ t: `${weekdayShort(s.date)} ${dm(s.date)} ${formatTime(s.startMin)}–${formatTime(s.endMin)} · ${s.station}`, c: RED })) : [{ t: 'Keine, alles besetzt', c: OK }]);
    const planned = input.shifts.filter((s) => s.userId);
    column(3, 'IN DIESER WOCHE', [
      { t: `${planned.length} Schichten · ${hoursText(planned.reduce((n, s) => n + shiftNetMinutes(s), 0))}` },
      { t: `${new Set(planned.map((s) => s.userId)).size} Personen im Einsatz` },
      ...(draft ? [{ t: 'Entwurf: noch nicht für Mitarbeitende sichtbar', c: WARN }] : []),
    ]);
  }

  // Footer on every page
  const stamp = `${input.siteName} · ${new Intl.DateTimeFormat('de-CH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Zurich' }).format(input.generatedAt)}`;
  pages.forEach((p, i) => {
    // the draft mark lies on top of everything so it is never hidden by a coloured cell
    if (draft) p.drawText('ENTWURF', { x: 190, y: 110, size: 120, font: bold, color: RED, opacity: 0.07, rotate: degrees(28) });
    text(p, 'asiaway - Gastro App', M, 20, 6.5, regular, FAINT);
    centered(p, stamp, W / 2, 20, 6.5, regular, FAINT);
    const right = `Seite ${i + 1} / ${pages.length}`;
    text(p, right, W - M - regular.widthOfTextAtSize(right, 6.5), 20, 6.5, regular, FAINT);
  });
  return pdf.save();
}
