-- Project tracker for the move from Hypersoft to SumUp (only admins and Xuan see it).
-- approach: how the task gets done
--   SUMUP   = built into SumUp, only set up
--   VERIFY  = not sure SumUp can do it: ask SumUp first
--   APP     = we build it in this staff app
--   PARTNER = an outside tool or partner
--   ORG     = organisation / people, no software
CREATE TABLE project_tasks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phase       integer NOT NULL CHECK (phase BETWEEN 0 AND 20),
  sort        integer NOT NULL DEFAULT 0,
  title       text NOT NULL,
  detail      text NOT NULL DEFAULT '',
  approach    text NOT NULL DEFAULT 'APP' CHECK (approach IN ('SUMUP', 'VERIFY', 'APP', 'PARTNER', 'ORG')),
  status      text NOT NULL DEFAULT 'TODO' CHECK (status IN ('TODO', 'DOING', 'BLOCKED', 'DONE')),
  owner       text NOT NULL DEFAULT '',
  due_date    date,
  note        text NOT NULL DEFAULT '',
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid
);
CREATE INDEX project_tasks_phase ON project_tasks (phase, sort);

INSERT INTO project_tasks (phase, sort, title, detail, approach, status, owner, due_date) VALUES
-- Phase 0: clarify with SumUp before buying anything
(0, 10, 'Confirm SumUp POS Pro (restaurant) for Switzerland', 'CHF, MWST 8.1 % / 2.6 % takeaway, monthly price per device, contract length. Get an offer for Winterthur.', 'VERIFY', 'TODO', 'Admin', '2027-01-08'),
(0, 20, 'Ask SumUp: order on a handheld at the table', 'Can staff take the order on a phone/handheld at the table and send it straight to the kitchen printers? Which devices?', 'VERIFY', 'TODO', 'Admin', '2027-01-08'),
(0, 30, 'Ask SumUp: QR orders wait for staff confirmation', 'Our wish: guest orders by QR, staff comes to the table, confirms, then it goes to the kitchen and the guest pays at the end. SumUp QR Order & Pay normally sends paid orders straight to the kitchen. Ask if a hold/confirm step and pay-later exist.', 'VERIFY', 'TODO', 'Admin', '2027-01-08'),
(0, 40, 'Ask SumUp: staff clock-in / clock-out', 'Does SumUp POS Pro have clock-in on the till with a timesheet export? If not: clock-in in this staff app (it already has the roster and hours).', 'VERIFY', 'TODO', 'Admin', '2027-01-08'),
(0, 50, 'Ask SumUp: API access for our staff app', 'Sales API + webhooks (sales per item, per day, per restaurant). Needed for refill list, supplier orders, stock and daily closing.', 'VERIFY', 'TODO', 'Admin', '2027-01-08'),
(0, 60, 'Hypersoft: contract end and data export', 'Notice period and end date. Export menu, prices and 12 months of sales per item (for forecasts and recipes).', 'ORG', 'TODO', 'Xuan', '2027-01-15'),
(0, 70, 'Hardware list Winterthur', 'Terminals for pay at table, handhelds, 2 kitchen printers (Thai EG, Vietnam 1. OG), bar printer?, Wi-Fi on both floors, spare device.', 'ORG', 'TODO', 'Xuan', '2027-01-15'),
-- Phase 1: SumUp till in Winterthur
(1, 10, 'Menu in SumUp', 'Import items (asiaway-sumup-items-winterthur.csv), categories, prices, options (spice level, extras), allergens.', 'SUMUP', 'DOING', '', NULL),
(1, 20, 'Kitchen printer routing Thai / Vietnam', 'Printer roles per product category: Thai dishes print in the Thai kitchen, Vietnamese dishes in the Vietnam kitchen, drinks at the bar. Test one mixed order.', 'SUMUP', 'TODO', '', NULL),
(1, 30, 'Table plan both floors', 'Tables EG Thai and 1. OG Vietnam, same numbers as the table cards.', 'SUMUP', 'TODO', '', NULL),
(1, 40, 'Pay at the table', 'SumUp card terminal at the table, split bill, tips, receipt by e-mail or print.', 'SUMUP', 'TODO', '', NULL),
(1, 50, 'Staff logins and rights on the till', 'PIN per person; cancel, discount and refund only for the Leitung.', 'SUMUP', 'TODO', '', NULL),
(1, 60, 'Offline test', 'What happens when the internet drops: can we still order, print and take cards?', 'VERIFY', 'TODO', '', NULL),
(1, 70, 'Training and one-page guide (DE / TH)', 'Order, send to kitchen, pay at table, split bill, cancel. Like SOP-01.', 'ORG', 'TODO', '', NULL),
(1, 80, 'Go-live date and Hypersoft off', 'Test week with both systems, then switch. Check the first Z-report against the Tagesabschluss.', 'ORG', 'TODO', '', NULL),
-- Phase 2: QR ordering
(2, 10, 'QR codes on the tables', 'One code per table. Decide what happens to the current QR menu cards (menu only, or replace).', 'SUMUP', 'TODO', '', NULL),
(2, 20, 'QR order flow: guest orders, staff confirms, kitchen', 'Depends on the SumUp answer in phase 0. Fallback: QR shows the menu only and staff order on the handheld.', 'VERIFY', 'BLOCKED', '', NULL),
(2, 30, 'Test QR ordering one weekend', 'Real guests, count mistakes, how long until the kitchen gets the order.', 'ORG', 'TODO', '', NULL),
-- Phase 3: SumUp sales into the staff app
(3, 10, 'Connect SumUp sales to the staff app', 'Daily import of sales per item and restaurant (API or CSV export as a start).', 'APP', 'TODO', 'Admin', NULL),
(3, 20, 'Daily closing: POS gross from SumUp', 'Tagesabschluss fills the SOLL automatically instead of typing it.', 'APP', 'TODO', 'Admin', NULL),
(3, 30, 'Refill list from today''s sales', 'Drinks and cakes sold today = what to bring from the storage for tomorrow.', 'APP', 'TODO', 'Admin', NULL),
(3, 40, 'Napkins and table paper', 'Not sold items: estimate from guests / tables served (amount per guest), set once, correct monthly.', 'APP', 'TODO', 'Admin', NULL),
-- Phase 4: recipes and supplier orders
(4, 10, 'Recipes: ingredients per dish', 'Start with the 20 best-selling dishes (most of the sales), then the rest. Grams per portion.', 'ORG', 'TODO', 'Xuan', NULL),
(4, 20, 'Suggested supplier order from consumption', 'Sales x recipe = ingredients used. Suggested order = target stock minus what is left.', 'APP', 'TODO', 'Admin', NULL),
(4, 30, 'Leitung confirms, order is sent to the supplier', 'Existing order flow: review, PDF, e-mail to the supplier.', 'APP', 'DONE', '', NULL),
-- Phase 5: stock in the storage
(5, 10, 'Goods-in by barcode', 'Deliveries are checked in by scanning (already in the app).', 'APP', 'DONE', '', NULL),
(5, 20, 'Stock per item in the storage', 'Stock = goods-in minus consumption from sales minus waste. Shows what is in the storage.', 'APP', 'TODO', 'Admin', NULL),
(5, 30, 'Stock count and waste', 'Count screen (weekly drinks, monthly all), waste/breakage entry. The count corrects the stock.', 'APP', 'TODO', 'Admin', NULL),
(5, 40, 'Low-stock alerts', 'Warning on the start page when an item is below its minimum.', 'APP', 'TODO', 'Admin', NULL),
-- Phase 6: staff
(6, 10, 'Roster and holidays in the staff app', 'Plan per site, availability, holidays, PDF (already in the app).', 'APP', 'DONE', '', NULL),
(6, 20, 'Clock in / clock out', 'On SumUp if it has it (phase 0), otherwise in the staff app on the phone at the restaurant. Feeds the hours.', 'VERIFY', 'TODO', '', NULL),
(6, 30, 'Plan 2 weeks in advance', 'Rule: the week after next is published every Monday. Reminder for the Leitung when it is late.', 'APP', 'TODO', 'Xuan', NULL),
(6, 40, 'Staff needed from SumUp sales per hour', 'Use real sales per hour to set how many people are needed (Bedarf).', 'APP', 'TODO', '', NULL),
-- Phase 7: Oerlikon
(7, 10, 'Roll out to Oerlikon', 'Same steps as Winterthur once Winterthur runs well for a month.', 'ORG', 'TODO', '', NULL);
