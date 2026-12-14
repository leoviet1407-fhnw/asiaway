-- Settings per restaurant that the Leitung can change in the app.
-- vacation_max_per_day: how many people of the site may be on holiday on the same day
-- (NULL = no limit). A holiday limit for a period (vacation_rules) overrides it on its days.
CREATE TABLE site_settings (
  site                 text PRIMARY KEY,
  vacation_max_per_day integer CHECK (vacation_max_per_day BETWEEN 0 AND 60)
);
