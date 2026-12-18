-- SumUp project: both restaurants in parallel instead of Winterthur first.
-- Go-live: Oerlikon (Asiaway) 15.01.2027, Winterthur (Hyakai) 01.02.2027.
--   Oerlikon   = Asiaway (one Asian kitchen; Mon Vietnamese only, Tue Thai only, Wed-Sun both)
--   Winterthur = Hyakai  (EG Italian tapas with its own kitchen, OG Asian restaurant: Thai + Vietnamese)
-- site: which restaurant a task is for (BOTH, OERLIKON, WINTERTHUR).
ALTER TABLE project_tasks ADD COLUMN site text NOT NULL DEFAULT 'BOTH' CHECK (site IN ('BOTH', 'OERLIKON', 'WINTERTHUR'));

-- The first plan was never edited: replace it. Tasks someone already changed stay.
DELETE FROM project_tasks WHERE updated_by IS NULL;

INSERT INTO project_tasks (phase, sort, site, title, detail, approach, status, owner, due_date) VALUES
-- 0: clarify with SumUp before buying anything
(0, 10, 'BOTH', 'Confirm SumUp for Switzerland', 'CHF, MWST 8.1 % / 2.6 % takeaway, monthly price per device, contract length. One offer for both restaurants.', 'VERIFY', 'TODO', 'Admin', '2026-12-23'),
(0, 20, 'BOTH', 'SumUp accounts: one login, two restaurants', 'Two business profiles (Asiaway Oerlikon, Hyakai Winterthur) under one login, grouped as an Organisation. Ask: available in Switzerland? One API key per profile or one for both?', 'VERIFY', 'TODO', 'Admin', '2026-12-23'),
(0, 30, 'BOTH', 'Ask SumUp: order on a handheld at the table', 'Can staff take the order on a phone/handheld at the table and send it straight to the kitchen printer? Which devices?', 'VERIFY', 'TODO', 'Admin', '2026-12-23'),
(0, 40, 'BOTH', 'Ask SumUp: QR orders wait for staff confirmation', 'Guest orders by QR, staff comes to the table and confirms, then it goes to the kitchen; guest pays at the end. SumUp QR Order & Pay normally sends paid orders straight to the kitchen.', 'VERIFY', 'TODO', 'Admin', '2026-12-23'),
(0, 50, 'OERLIKON', 'Ask SumUp: menu by weekday', 'Oerlikon: Monday only Vietnamese, Tuesday only Thai, Wednesday to Sunday both. Can categories be shown or hidden by weekday, on the till and on QR ordering?', 'VERIFY', 'TODO', 'Admin', '2026-12-23'),
(0, 60, 'BOTH', 'Ask SumUp: Epson TM-m30 for the kitchens', 'Officially supported for kitchen printing over LAN cable? Works with iPad or only Android?', 'VERIFY', 'TODO', 'Admin', '2026-12-23'),
(0, 70, 'BOTH', 'Ask SumUp: Uber Eats orders into the till', 'Can Uber Eats orders come into SumUp (directly or via Deliverect) so they print in the right kitchen? Monthly cost?', 'VERIFY', 'TODO', 'Admin', '2026-12-23'),
(0, 80, 'BOTH', 'Ask SumUp: staff clock-in / clock-out', 'Clock-in on the till with a timesheet export? If not: clock-in in this staff app.', 'VERIFY', 'TODO', 'Admin', '2027-01-08'),
(0, 90, 'BOTH', 'Hypersoft: contract end and data export', 'Notice period and end date for both restaurants. Export menu, prices and 12 months of sales per item.', 'ORG', 'TODO', 'Xuan', '2026-12-23'),
-- 1: till, printers and kitchens
(1, 10, 'OERLIKON', 'Hardware list Oerlikon', '1 POS, 1 card terminal, 1 kitchen printer (Asian kitchen) on the network. Check: printer for receipts / bar, network cable to the kitchen.', 'ORG', 'TODO', 'Xuan', '2026-12-23'),
(1, 20, 'WINTERTHUR', 'Hardware list Winterthur', '1 POS, 3 card terminals, 1 iPad, kitchen printer Italian kitchen (EG), kitchen printer Asian kitchen (OG), Wi-Fi on both floors.', 'ORG', 'TODO', 'Xuan', '2026-12-23'),
(1, 30, 'BOTH', 'Kitchen printers on the network', 'Epson TM-m30 with LAN cable, fixed IP in the router. Add it in SumUp and in Uber Eats, test a print from both at the same time.', 'ORG', 'TODO', '', '2027-01-08'),
(1, 40, 'OERLIKON', 'Printer routing Oerlikon', 'All Thai and Vietnamese dishes print in the Asian kitchen, drinks at the bar.', 'SUMUP', 'TODO', '', '2027-01-08'),
(1, 50, 'WINTERTHUR', 'Printer routing Winterthur', 'Italian tapas print in the Italian kitchen (EG), Thai and Vietnamese dishes in the Asian kitchen (OG), drinks at the bar. Test one mixed order.', 'SUMUP', 'TODO', '', '2027-01-23'),
(1, 60, 'BOTH', 'Table plans', 'Oerlikon; Winterthur EG (tapas) and OG (Asian). Same numbers as the table cards.', 'SUMUP', 'TODO', '', '2027-01-08'),
(1, 70, 'BOTH', 'Pay at the table', 'Card terminal at the table, split bill, tips, receipt by e-mail or print.', 'SUMUP', 'TODO', '', '2027-01-08'),
(1, 80, 'BOTH', 'Staff logins and rights on the till', 'PIN per person; cancel, discount and refund only for the Leitung.', 'SUMUP', 'TODO', '', '2027-01-08'),
(1, 90, 'BOTH', 'Offline test', 'What happens when the internet drops: can we still order, print and take cards?', 'VERIFY', 'TODO', '', '2027-01-12'),
-- 2: menus
(2, 10, 'OERLIKON', 'Asiaway menu in SumUp', 'Import asiaway-sumup-items-oerlikon.csv: categories Thai and Vietnamese, prices, options (spice level, extras), allergens.', 'SUMUP', 'DOING', '', '2027-01-06'),
(2, 20, 'OERLIKON', 'Day menus Oerlikon', 'Monday only Vietnamese, Tuesday only Thai, Wednesday to Sunday both. Same on till, QR and website. If SumUp cannot switch by day: hide the other category every morning (opening checklist).', 'VERIFY', 'TODO', '', '2027-01-08'),
(2, 30, 'WINTERTHUR', 'Hyakai Asian menu (OG)', 'Thai and Vietnamese together on one menu, from the current Winterthur items.', 'SUMUP', 'TODO', '', '2027-01-20'),
(2, 40, 'WINTERTHUR', 'Hyakai Italian tapas menu (EG)', 'Dishes, prices, wines and drinks, allergens. Then into SumUp with its own categories.', 'ORG', 'TODO', '', '2027-01-10'),
(2, 45, 'OERLIKON', 'Website Asiaway: hours, partners, new menu', 'Opening hours, delivery partners (Uber Eats ...), new menu with the day menus (Mon Vietnamese, Tue Thai).', 'ORG', 'TODO', '', '2027-01-15'),
(2, 50, 'WINTERTHUR', 'Hyakai name and website', 'SumUp profile and receipts, QR pages, table cards, website (hours, partners, new menus), Google profile.', 'ORG', 'TODO', '', '2027-01-28'),
-- 3: QR ordering and Uber Eats
(3, 10, 'BOTH', 'QR codes on the tables', 'One code per table in both restaurants. Decide what happens to the current QR menu cards.', 'SUMUP', 'TODO', '', '2027-01-12'),
(3, 20, 'BOTH', 'QR order flow: guest orders, staff confirms, kitchen', 'Depends on the SumUp answer in phase 0. Fallback: QR shows the menu only and staff order on the handheld.', 'VERIFY', 'BLOCKED', '', NULL),
(3, 30, 'OERLIKON', 'QR shows only the menu of the day', 'Monday Vietnamese, Tuesday Thai, rest of the week both.', 'VERIFY', 'TODO', '', '2027-01-12'),
(3, 40, 'BOTH', 'Uber Eats on the kitchen printer', 'Uber Eats tablet prints on the kitchen printer over the network. It prints the whole order on one printer (no Thai / Italian split) unless orders come in through SumUp.', 'ORG', 'TODO', '', '2027-01-08'),
(3, 50, 'BOTH', 'Test QR ordering one weekend', 'Real guests, count mistakes, how long until the kitchen gets the order.', 'ORG', 'TODO', '', NULL),
-- 4: SumUp sales into the staff app
(4, 10, 'BOTH', 'SumUp API keys into Vercel', 'One key per restaurant profile, created at me.sumup.com and stored in Vercel by the Admin (never in a chat).', 'ORG', 'TODO', 'Admin', NULL),
(4, 20, 'BOTH', 'Connect SumUp sales to the staff app', 'Sales API: sold items per day, per restaurant and per kitchen (Italian / Asian by category).', 'APP', 'TODO', 'Admin', NULL),
(4, 30, 'BOTH', 'Daily closing: POS gross from SumUp', 'Tagesabschluss fills the SOLL automatically instead of typing it.', 'APP', 'TODO', 'Admin', NULL),
(4, 40, 'BOTH', 'Refill list from today''s sales', 'Drinks and cakes sold today = what to bring from the storage for tomorrow.', 'APP', 'TODO', 'Admin', NULL),
(4, 50, 'BOTH', 'Napkins and table paper', 'Not sold items: estimate from guests / tables served (amount per guest), correct monthly.', 'APP', 'TODO', 'Admin', NULL),
-- 5: recipes and supplier orders
(5, 10, 'BOTH', 'Recipes Asian dishes', 'Grams per portion, shared by Asiaway Oerlikon and Hyakai OG. Start with the 20 best-selling dishes.', 'ORG', 'TODO', 'Xuan', NULL),
(5, 20, 'WINTERTHUR', 'Recipes Italian tapas', 'Grams per portion for every tapa.', 'ORG', 'TODO', '', NULL),
(5, 30, 'WINTERTHUR', 'Italian suppliers', 'Suppliers for the Italian kitchen: contacts, order days, minimum order, item list with barcodes.', 'ORG', 'TODO', '', '2027-01-20'),
(5, 40, 'WINTERTHUR', 'Staff app: Winterthur as Italian kitchen and Asian kitchen', 'Replace Winterthur Thai / Vietnamese with Italian kitchen (EG) and Asian kitchen (OG): orders, goods-in, daily closing and roster stations.', 'APP', 'TODO', 'Admin', '2027-01-26'),
(5, 50, 'BOTH', 'Suggested supplier order from consumption', 'Per kitchen: sales x recipe = ingredients used. Suggested order = target stock minus what is left.', 'APP', 'TODO', 'Admin', NULL),
(5, 60, 'BOTH', 'Leitung confirms, order is sent to the supplier', 'Existing order flow: review, PDF, e-mail to the supplier.', 'APP', 'DONE', '', NULL),
-- 6: stock
(6, 10, 'BOTH', 'Goods-in by barcode', 'Deliveries are checked in by scanning (already in the app).', 'APP', 'DONE', '', NULL),
(6, 20, 'BOTH', 'Stock per item and kitchen', 'Stock = goods-in minus consumption from sales minus waste. Shows what is in the storage.', 'APP', 'TODO', 'Admin', NULL),
(6, 30, 'BOTH', 'Stock count and waste', 'Count screen (weekly drinks, monthly all), waste entry. The count corrects the stock.', 'APP', 'TODO', 'Admin', NULL),
(6, 40, 'BOTH', 'Low-stock alerts', 'Warning on the start page when an item is below its minimum.', 'APP', 'TODO', 'Admin', NULL),
-- 7: staff
(7, 10, 'BOTH', 'Roster and holidays in the staff app', 'Plan per site, availability, holidays, PDF (already in the app).', 'APP', 'DONE', '', NULL),
(7, 20, 'WINTERTHUR', 'Roster stations Hyakai', 'Italian kitchen and service EG, Asian kitchen and service OG instead of Thai / Vietnamese.', 'APP', 'TODO', 'Admin', '2027-01-20'),
(7, 30, 'BOTH', 'Clock in / clock out', 'On SumUp if it has it (phase 0), otherwise in the staff app on the phone at the restaurant. Feeds the hours.', 'VERIFY', 'TODO', '', NULL),
(7, 40, 'BOTH', 'Plan 2 weeks in advance', 'Rule: the week after next is published every Monday. Reminder for the Leitung when it is late.', 'APP', 'TODO', 'Xuan', '2027-01-15'),
(7, 50, 'BOTH', 'Staff needed from SumUp sales per hour', 'Use real sales per hour to set how many people are needed (Bedarf).', 'APP', 'TODO', '', NULL),
-- 8: training and start (both restaurants in parallel)
(8, 10, 'BOTH', 'Training and one-page guide (DE / TH)', 'Order, send to kitchen, pay at table, split bill, cancel, day menus. Like SOP-01.', 'ORG', 'TODO', '', '2027-01-12'),
(8, 20, 'OERLIKON', 'Test week Oerlikon', 'SumUp next to Hypersoft for one week, check printing, day menus and closing.', 'ORG', 'TODO', '', '2027-01-14'),
(8, 30, 'WINTERTHUR', 'Test week Winterthur / Hyakai', 'SumUp test with both kitchens, mixed orders tapas + Asian.', 'ORG', 'TODO', '', '2027-01-30'),
(8, 40, 'OERLIKON', 'Go-live Asiaway Oerlikon', 'SumUp live, new menu and website online. Check the first Z-report against the Tagesabschluss.', 'ORG', 'TODO', '', '2027-01-15'),
(8, 50, 'WINTERTHUR', 'Go-live Hyakai Winterthur', 'SumUp live in both kitchens, Hyakai menus and website online. Check the first Z-report against the Tagesabschluss.', 'ORG', 'TODO', '', '2027-02-01'),
(8, 60, 'BOTH', 'Hypersoft off', 'After both go-lives and the Hypersoft contract end. Keep the data export.', 'ORG', 'TODO', 'Xuan', '2027-02-28');
