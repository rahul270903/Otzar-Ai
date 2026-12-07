import { randomUUID } from 'node:crypto'
import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'
import { sql } from 'drizzle-orm'
import Fastify, { type FastifyInstance } from 'fastify'
import { ZodError } from 'zod'
import type { AppEnv } from './config/env.js'
import type { OtzarDatabase } from './db/client.js'
import { ApiHttpError } from './middleware/authContext.js'
import { registerAuthRoutes } from './routes/authRoutes.js'
import { registerFinanceRoutes } from './routes/financeRoutes.js'
import { registerIntegrationRoutes } from './routes/integrationRoutes.js'
import { registerOrgRoutes } from './routes/orgRoutes.js'
import { registerTreasuryAiGovRoutes } from './routes/treasuryAiGovRoutes.js'

export interface BuildAppOptions {
  db: OtzarDatabase
  env: AppEnv
  logger?: boolean
}

export async function buildApp({ db, env, logger = false }: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger
      ? {
          level: env.NODE_ENV === 'production' ? 'info' : 'debug',
          redact: ['req.headers.authorization', 'req.headers.cookie'],
        }
      : false,
    genReqId: (req) => {
      const header = req.headers['x-correlation-id']
      return typeof header === 'string' && header.length > 0 ? header : randomUUID()
    },
  })

  await app.register(cors, {
    origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  })

  await app.register(cookie)

  await app.register(rateLimit, {
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_WINDOW_MS,
  })

  await app.register(swagger, {
    openapi: {
      info: {
        title: 'OTZAR Ai & KESAFOR Ai Enterprise Finance API',
        description:
          'Production-oriented Phase 6 REST API for multi-entity General Ledger, AP/AR, Banking, KESAFOR Treasury, AI Intelligence, Governance & Audit Logging.',
        version: '1.0.0',
      },
      servers: [{ url: `http://localhost:${env.PORT}` }],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
    },
  })

  await app.register(swaggerUi, {
    routePrefix: '/docs',
  })

  app.addHook('onSend', async (req, reply) => {
    reply.header('x-correlation-id', req.id)
  })

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ApiHttpError) {
      return reply.status(err.statusCode).send({
        error: {
          code: err.code,
          message: err.message,
          correlationId: req.id,
        },
      })
    }

    if (err instanceof ZodError) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request payload or query parameters failed validation.',
          details: err.flatten(),
          correlationId: req.id,
        },
      })
    }

    const pgCode = (err as { code?: string })?.code
    if (pgCode === '23505') {
      return reply.status(409).send({
        error: {
          code: 'CONFLICT',
          message: 'Record violates a uniqueness constraint (duplicate code, reference, or email).',
          correlationId: req.id,
        },
      })
    }
    if (pgCode === '23503') {
      return reply.status(400).send({
        error: {
          code: 'FOREIGN_KEY_VIOLATION',
          message: 'Referenced parent record does not exist.',
          correlationId: req.id,
        },
      })
    }

    req.log.error({ err, correlationId: req.id }, 'Unhandled server error')
    const statusCode = (err as { statusCode?: number })?.statusCode ?? 500
    return reply.status(statusCode).send({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: env.NODE_ENV === 'production' ? 'Internal server error.' : (err as Error).message,
        ...(env.NODE_ENV === 'test' ? { stack: (err as Error).stack } : {}),
        correlationId: req.id,
      },
    })
  })

  const healthHandler = async () => {
    await db.execute(sql`select 1`)
    return {
      status: 'ok',
      service: 'otzar-ai-backend',
      version: 'v1',
      database: env.USE_PGLITE === 'true' ? 'pglite' : 'postgresql',
      timestamp: new Date().toISOString(),
    }
  }

  app.get('/health', healthHandler)
  app.get('/api/v1/health', healthHandler)

  await registerAuthRoutes(app, db, env)
  await registerOrgRoutes(app, db, env)
  registerFinanceRoutes(app, db, env)
  registerTreasuryAiGovRoutes(app, db, env)
  registerIntegrationRoutes(app, db, env)

  return app
}
