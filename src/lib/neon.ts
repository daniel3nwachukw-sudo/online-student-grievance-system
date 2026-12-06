import 'server-only';

import pg from 'pg';

const { Pool } = pg;

declare global {
  // eslint-disable-next-line no-var
  var __neonMigrationPool: pg.Pool | undefined;
}

export const neonPool =
  globalThis.__neonMigrationPool ||
  new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL?.includes('sslmode=require')
      ? { rejectUnauthorized: false }
      : undefined,
  });

if (process.env.NODE_ENV !== 'production') {
  globalThis.__neonMigrationPool = neonPool;
}
