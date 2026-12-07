import { and, eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AppEnv } from '../config/env.js'
import type { OtzarDatabase } from '../db/client.js'
import {
  legalEntities,
  notifications,
  organizations,
  permissions,
  roles,
  userRoleAssignments,
  users,
} from '../db/schema.js'
import { ApiHttpError, assertPermission, buildAuthMiddleware } from '../middleware/authContext.js'
import { recordAuditEvent } from '../services/auditService.js'
import { hashPassword } from '../services/security.js'

const CreateEntitySchema = z.object({
  code: z.string().min(2),
  name: z.string().min(2),
  legalName: z.string().min(2),
  taxId: z.string().min(2),
  entityType: z.enum(['Parent', 'Subsidiary', 'BusinessUnit', 'Branch']).default('Subsidiary'),
  parentEntityId: z.string().uuid().optional(),
  baseCurrency: z.enum(['USD', 'EUR', 'GBP', 'SGD', 'AED']).default('USD'),
  country: z.string().min(2),
  industry: z.string().default('Enterprise Operations'),
  address: z.string().default(''),
})

const CreateUserSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  title: z.string().min(2),
  department: z.string().min(2),
  roleId: z.string().uuid(),
  entityId: z.string().uuid().nullable().optional(),
})

const CreateRoleSchema = z.object({
  key: z.string().min(2),
  label: z.string().min(2),
  description: z.string().default('Custom role'),
  approvalLimitCents: z.number().int().nonnegative().nullable().default(0),
  permissions: z.array(z.object({ module: z.string(), action: z.string() })).default([]),
})

export async function registerOrgRoutes(
  app: FastifyInstance,
  db: OtzarDatabase,
  env: AppEnv,
) {
  app.get('/api/v1/organizations/current', async (req, reply) => {
    await buildAuthMiddleware(req, reply, db, env)
    const auth = req.auth!
    const [org] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, auth.organizationId))
      .limit(1)
    return { organization: org }
  })

  app.get('/api/v1/entities', async (req, reply) => {
    await buildAuthMiddleware(req, reply, db, env)
    const auth = req.auth!
    const list = await db
      .select()
      .from(legalEntities)
      .where(eq(legalEntities.organizationId, auth.organizationId))
    return {
      items: list.filter((e) => auth.allowedEntityIds.includes(e.id)),
    }
  })

  app.post('/api/v1/entities', async (req, reply) => {
    await buildAuthMiddleware(req, reply, db, env)
    const auth = req.auth!
    assertPermission(auth, 'Governance', 'Manage')
    const body = CreateEntitySchema.parse(req.body)

    const [created] = await db
      .insert(legalEntities)
      .values({
        organizationId: auth.organizationId,
        code: body.code,
        name: body.name,
        legalName: body.legalName,
        taxId: body.taxId,
        entityType: body.entityType,
        parentEntityId: body.parentEntityId,
        baseCurrency: body.baseCurrency,
        supportedCurrencies: [body.baseCurrency, 'USD'],
        country: body.country,
        industry: body.industry,
        address: body.address,
      })
      .returning()

    await recordAuditEvent(db, {
      organizationId: auth.organizationId,
      entityId: created.id,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'CREATE_ENTITY',
      module: 'Multi-Entity',
      recordType: 'LegalEntity',
      recordId: created.id,
      correlationId: auth.correlationId,
      summary: `Created legal entity ${created.code} — ${created.name}.`,
    })

    return reply.status(201).send({ entity: created })
  })

  app.get('/api/v1/users', async (req, reply) => {
    await buildAuthMiddleware(req, reply, db, env)
    const auth = req.auth!
    assertPermission(auth, 'Governance', 'View')
    const list = await db
      .select({
        id: users.id,
        organizationId: users.organizationId,
        defaultEntityId: users.defaultEntityId,
        name: users.name,
        email: users.email,
        title: users.title,
        department: users.department,
        status: users.status,
        active: users.active,
        lastActiveAt: users.lastActiveAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.organizationId, auth.organizationId))
    return { items: list }
  })

  app.post('/api/v1/users', async (req, reply) => {
    await buildAuthMiddleware(req, reply, db, env)
    const auth = req.auth!
    assertPermission(auth, 'Governance', 'Manage')
    const body = CreateUserSchema.parse(req.body)

    const [role] = await db
      .select()
      .from(roles)
      .where(and(eq(roles.id, body.roleId), eq(roles.organizationId, auth.organizationId)))
      .limit(1)
    if (!role) throw new ApiHttpError(404, 'ROLE_NOT_FOUND', 'Role not found in organization.')

    const [created] = await db
      .insert(users)
      .values({
        organizationId: auth.organizationId,
        defaultEntityId: body.entityId ?? auth.entityId,
        name: body.name,
        email: body.email.toLowerCase(),
        passwordHash: hashPassword(body.password),
        title: body.title,
        department: body.department,
        status: 'Active',
        active: true,
      })
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        title: users.title,
        department: users.department,
        status: users.status,
      })

    await db.insert(userRoleAssignments).values({
      organizationId: auth.organizationId,
      userId: created.id,
      roleId: role.id,
      entityId: body.entityId ?? null,
    })

    await recordAuditEvent(db, {
      organizationId: auth.organizationId,
      entityId: auth.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'CREATE_USER',
      module: 'Governance',
      recordType: 'User',
      recordId: created.id,
      correlationId: auth.correlationId,
      summary: `Created user ${created.email} with role ${role.key}.`,
    })

    return reply.status(201).send({ user: created })
  })

  app.patch('/api/v1/users/:id/status', async (req, reply) => {
    await buildAuthMiddleware(req, reply, db, env)
    const auth = req.auth!
    assertPermission(auth, 'Governance', 'Manage')
    const { id } = req.params as { id: string }
    const { active } = z.object({ active: z.boolean() }).parse(req.body)

    const [updated] = await db
      .update(users)
      .set({ active, status: active ? 'Active' : 'Inactive', updatedAt: new Date() })
      .where(and(eq(users.id, id), eq(users.organizationId, auth.organizationId)))
      .returning({ id: users.id, active: users.active, status: users.status })

    if (!updated) throw new ApiHttpError(404, 'USER_NOT_FOUND', 'User not found in organization.')
    return { user: updated }
  })

  app.get('/api/v1/roles', async (req, reply) => {
    await buildAuthMiddleware(req, reply, db, env)
    const auth = req.auth!
    const list = await db
      .select()
      .from(roles)
      .where(eq(roles.organizationId, auth.organizationId))
    return { items: list }
  })

  app.post('/api/v1/roles', async (req, reply) => {
    await buildAuthMiddleware(req, reply, db, env)
    const auth = req.auth!
    assertPermission(auth, 'Governance', 'Manage')
    const body = CreateRoleSchema.parse(req.body)

    const [created] = await db
      .insert(roles)
      .values({
        organizationId: auth.organizationId,
        key: body.key,
        label: body.label,
        description: body.description,
        approvalLimitCents: body.approvalLimitCents,
        isCustom: true,
      })
      .returning()

    if (body.permissions.length > 0) {
      await db.insert(permissions).values(
        body.permissions.map((p) => ({ roleId: created.id, module: p.module, action: p.action })),
      )
    }

    return reply.status(201).send({ role: created })
  })

  app.get('/api/v1/notifications', async (req, reply) => {
    await buildAuthMiddleware(req, reply, db, env)
    const auth = req.auth!
    const list = await db
      .select()
      .from(notifications)
      .where(eq(notifications.organizationId, auth.organizationId))
    return { items: list }
  })
}
