/** The SumUp project tracker: phases, how a task gets done, status. Shared by server and screens. */

export const PROJECT_PHASES: readonly { phase: number; title: string; goal: string }[] = [
  { phase: 0, title: 'Klären mit SumUp', goal: 'Bevor etwas gekauft wird: was kann SumUp selbst, was bauen wir?' },
  { phase: 1, title: 'SumUp-Kasse Winterthur', goal: 'Bestellen am Terminal, richtige Küche (Thai / Vietnam), Zahlen am Tisch.' },
  { phase: 2, title: 'QR-Bestellung', goal: 'Gast bestellt per QR, Service bestätigt, Küche bekommt es.' },
  { phase: 3, title: 'Verkäufe in die Staff-App', goal: 'Tagesabschluss und Nachfüllliste aus den SumUp-Verkäufen.' },
  { phase: 4, title: 'Rezepte & Lieferantenbestellung', goal: 'Verbrauch aus Verkäufen, Vorschlag, Leitung bestätigt, an Lieferant.' },
  { phase: 5, title: 'Lagerbestand', goal: 'Wissen, was im Lager ist.' },
  { phase: 6, title: 'Personal & Zeiterfassung', goal: 'Ein- und Ausstempeln, Plan 2 Wochen im Voraus.' },
  { phase: 7, title: 'Oerlikon', goal: 'Gleiche Schritte, wenn Winterthur läuft.' },
];

export const APPROACHES = ['SUMUP', 'VERIFY', 'APP', 'PARTNER', 'ORG'] as const;
export const TASK_STATUSES = ['TODO', 'DOING', 'BLOCKED', 'DONE'] as const;
export type Approach = (typeof APPROACHES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const APPROACH_LABEL: Record<Approach, string> = {
  SUMUP: 'SumUp (Standard)',
  VERIFY: 'SumUp – abklären',
  APP: 'Staff-App',
  PARTNER: 'Partner / extern',
  ORG: 'Organisation',
};

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  TODO: 'Offen',
  DOING: 'In Arbeit',
  BLOCKED: 'Blockiert',
  DONE: 'Erledigt',
};
