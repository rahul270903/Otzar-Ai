import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './schema.js'
import type { AppEnv } from '../config/env.js'

export type OtzarDatabase = NodePgDatabase<typeof schema>

export interface DatabaseHandle {
  db: OtzarDatabase
  executeRaw: (sqlText: string) => Promise<void>
  close: () => Promise<void>
  driver: 'postgres' | 'pglite'
}

export async function createDatabaseHandle(env: AppEnv): Promise<DatabaseHandle> {
  if (env.USE_PGLITE === 'true' || (!env.DATABASE_URL && env.NODE_ENV === 'test')) {
    const { PGlite } = await import('@electric-sql/pglite')
    const { drizzle: drizzlePglite } = await import('drizzle-orm/pglite')
    const pglite = new PGlite()
    const db = drizzlePglite(pglite, { schema }) as unknown as OtzarDatabase
    return {
      db,
      executeRaw: async (sqlText: string) => {
        await pglite.exec(sqlText)
      },
      close: async () => {
        await pglite.close()
      },
      driver: 'pglite',
    }
  }

  const connectionString =
    env.DATABASE_URL ?? 'postgresql://otzar:otzar_dev_password@localhost:5432/otzar_ai'
  const pool = new Pool({ connectionString })
  const db = drizzlePg(pool, { schema })
  return {
    db,
    executeRaw: async (sqlText: string) => {
      await pool.query(sqlText)
    },
    close: async () => {
      await pool.end()
    },
    driver: 'postgres',
  }
}
