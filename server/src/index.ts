import { loadEnv } from './config/env.js'
import { createDatabaseHandle } from './db/client.js'
import { runMigrations } from './db/migrate.js'
import { seedDatabase } from './db/seed.js'
import { buildApp } from './app.js'

async function startServer() {
  const env = loadEnv()
  const handle = await createDatabaseHandle(env)
  await runMigrations(handle)

  if (env.AUTO_SEED_DEMO === 'true' || env.USE_PGLITE === 'true') {
    await seedDatabase(handle.db)
  }

  const app = await buildApp({ db: handle.db, env, logger: true })

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Shutting down OTZAR Ai server...')
    await app.close()
    await handle.close()
    process.exit(0)
  }

  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))

  await app.listen({ port: env.PORT, host: env.HOST })
  app.log.info(`OTZAR Ai API listening on http://${env.HOST}:${env.PORT} (OpenAPI docs: /docs)`)
}

startServer().catch((err) => {
  console.error('Failed to start OTZAR Ai backend server:', err)
  process.exit(1)
})
