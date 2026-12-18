-- SumUp project: dates and details from the proposal of 18.12.2026.
--   Hypersoft ends 31.01.2027 (not 28.02.2027).
--   Winterthur runs a SumUp test week 25.-31.01.2027 next to Hypersoft, go-live 01.02.2027.
--   Hyakai tapas menu final by 15.01.2027.
--   SumUp sends the negotiated offer on 21.12.2026.
--   The iPad in Winterthur and the bar printer already exist.
-- Dates always move; texts only change where nobody has edited the task yet.

UPDATE project_tasks SET due_date = '2026-12-21'
  WHERE phase = 0 AND title = 'Confirm SumUp for Switzerland';
UPDATE project_tasks SET detail = 'Negotiated offer from SumUp on 21.12.2026: devices, monthly plans, card fees, contract length. CHF, MWST 8.1 % / 2.6 % takeaway. One offer for both restaurants.'
  WHERE phase = 0 AND title = 'Confirm SumUp for Switzerland' AND updated_by IS NULL;

UPDATE project_tasks SET detail = 'Notice period so that Hypersoft ends on 31.01.2027 in both restaurants. Export menu, prices and 12 months of sales per item.'
  WHERE phase = 0 AND title = 'Hypersoft: contract end and data export' AND updated_by IS NULL;

UPDATE project_tasks SET detail = '1 POS, 3 card terminals, iPad (existing, reused), kitchen printer Italian kitchen (EG), kitchen printer Asian kitchen (OG), Wi-Fi on both floors.'
  WHERE phase = 1 AND title = 'Hardware list Winterthur' AND updated_by IS NULL;

UPDATE project_tasks SET due_date = '2027-01-15'
  WHERE phase = 2 AND title = 'Hyakai Italian tapas menu (EG)';

UPDATE project_tasks SET due_date = '2027-01-31'
  WHERE phase = 8 AND title = 'Test week Winterthur / Hyakai';
UPDATE project_tasks SET detail = 'SumUp next to Hypersoft from 25. to 31.01.2027, with both kitchens and mixed orders tapas + Asian. Hypersoft ends on 31.01.'
  WHERE phase = 8 AND title = 'Test week Winterthur / Hyakai' AND updated_by IS NULL;

UPDATE project_tasks SET due_date = '2027-01-31'
  WHERE phase = 8 AND title = 'Hypersoft off';
UPDATE project_tasks SET detail = 'Hypersoft contract ends 31.01.2027. Oerlikon keeps it as fallback until then, Winterthur runs its test week next to it. Keep the data export.'
  WHERE phase = 8 AND title = 'Hypersoft off' AND updated_by IS NULL;

INSERT INTO project_tasks (phase, sort, site, title, detail, approach, status, owner, due_date) VALUES
(1, 15, 'BOTH', 'Reuse existing devices', 'Before ordering: which Hypersoft devices work with SumUp (kitchen printers, cash drawers, tablets, network)? Then go through the hardware list again with the Leitung.', 'VERIFY', 'TODO', 'Admin', '2026-12-23'),
(1, 35, 'BOTH', 'Bar printer with SumUp', 'The existing bar printer should stay. Check that SumUp can print drinks on it. If not: one network printer (about CHF 260).', 'VERIFY', 'TODO', 'Admin', '2026-12-23');
