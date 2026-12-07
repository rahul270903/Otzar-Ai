import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv } from '../config/env.js'
import { createDatabaseHandle, type DatabaseHandle } from './client.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

function resolveMigrationsDir(): string {
  const localDir = join(__dirname, 'migrations')
  if (existsSync(localDir)) return localDir
  return resolve(__dirname, '..', '..', 'src', 'db', 'migrations')
}

export async function runMigrations(handle: DatabaseHandle): Promise<void> {
  const dir = resolveMigrationsDir()
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
  for (const file of files) {
    const sql = readFileSync(join(dir, file), 'utf8')
    await handle.executeRaw(sql)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const env = loadEnv()
  const handle = await createDatabaseHandle(env)
  try {
    await runMigrations(handle)
    console.log(`OTZAR Ai migrations applied successfully via ${handle.driver}.`)
  } finally {
    await handle.close()
  }
}
