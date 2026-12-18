import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import postgres from 'postgres';
import { schema } from './schema';

/**
 * Production handle: PostgreSQL over postgres-js. PGlite lives in ./pglite and
 * is never imported from here, so it stays out of production bundles.
 */
export type AppDatabase = PgDatabase<any, typeof schema, any>;

/** Transaction-mode poolers (Neon, Supabase) cannot use prepared statements. */
export function isPooledConnection(connectionString: string): boolean {
  return /-pooler\.|pgbouncer=true|\bpool\b/i.test(connectionString);
}

export function createPostgresDatabase(connectionString: string) {
  const serverless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const client = postgres(connectionString, {
    max: serverless ? 1 : 10,
    prepare: isPooledConnection(connectionString) ? false : undefined,
    idle_timeout: serverless ? 10 : undefined,
    connect_timeout: 10,
  });
  return { db: drizzlePostgres(client, { schema }) as unknown as AppDatabase, client };
}

/** Applied in this order; each file runs once (see migrator.ts). */
export const MIGRATION_FILES = ['0000_init.sql', '0001_closings.sql', '0002_roster.sql', '0003_hours.sql', '0004_order_sites.sql', '0005_order_layout.sql', '0006_staffing_needs.sql', '0007_extra_sites.sql', '0008_planner_and_changes.sql', '0009_season.sql', '0010_usual_and_phone.sql', '0011_one_entry_per_shift.sql', '0012_site_days.sql', '0013_last_day.sql', '0014_onboarding.sql', '0015_item_name_en.sql', '0016_calendar_token.sql', '0017_absence_suggestion.sql', '0018_mcp_oauth.sql', '0019_site_settings.sql', '0020_project_tasks.sql', '0021_project_two_restaurants.sql', '0022_project_new_dates.sql'] as const;
