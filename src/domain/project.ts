/** The SumUp project tracker: phases, restaurants, how a task gets done, status. Shared by server and screens. */

/** Both restaurants move to SumUp in parallel. */
export const PROJECT_PHASES: readonly { phase: number; title: string; goal: string }[] = [
  { phase: 0, title: 'Klären mit SumUp', goal: 'Bevor etwas gekauft wird: was kann SumUp selbst, was bauen wir?' },
  { phase: 1, title: 'Kasse, Drucker & Küchen', goal: 'Bestellen am Terminal, jede Bestellung in die richtige Küche, Zahlen am Tisch.' },
  { phase: 2, title: 'Menüs', goal: 'Asiaway mit Tagesmenüs, Hyakai mit italienischen Tapas (EG) und asiatischer Küche (OG).' },
  { phase: 3, title: 'QR-Bestellung & Uber Eats', goal: 'Gast bestellt per QR, Service bestätigt, Küche bekommt es. Uber Eats druckt in der Küche.' },
  { phase: 4, title: 'Verkäufe in die Staff-App', goal: 'Tagesabschluss und Nachfüllliste aus den SumUp-Verkäufen.' },
  { phase: 5, title: 'Rezepte & Lieferantenbestellung', goal: 'Verbrauch pro Küche aus Verkäufen, Vorschlag, Leitung bestätigt, an Lieferant.' },
  { phase: 6, title: 'Lagerbestand', goal: 'Wissen, was im Lager ist.' },
  { phase: 7, title: 'Personal & Zeiterfassung', goal: 'Ein- und Ausstempeln, Plan 2 Wochen im Voraus.' },
  { phase: 8, title: 'Schulung & Start', goal: 'Oerlikon startet am 15.01.2027, Winterthur (Hyakai) am 01.02.2027.' },
];

export const PROJECT_SITES = ['BOTH', 'OERLIKON', 'WINTERTHUR'] as const;
export type ProjectSite = (typeof PROJECT_SITES)[number];
export const PROJECT_SITE_LABEL: Record<ProjectSite, string> = {
  BOTH: 'Beide',
  OERLIKON: 'Oerlikon · Asiaway',
  WINTERTHUR: 'Winterthur · Hyakai',
};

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
