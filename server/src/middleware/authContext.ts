import { and, eq, inArray } from 'drizzle-orm'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { AppEnv } from '../config/env.js'
import type { OtzarDatabase } from '../db/client.js'
import { legalEntities, permissions, roles, userRoleAssignments, users } from '../db/schema.js'
import { verifyAccessToken } from '../services/security.js'

export interface AuthContext {
  userId: string
  organizationId: string
  email: string
  name: string
  roleKey: string
  approvalLimitCents: number | null
  entityId: string
  allowedEntityIds: string[]
  permissions: Set<string> // "Module:Action"
  correlationId: string
}

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthContext
  }
}

export class ApiHttpError extends Error {
  statusCode: number
  code: string
  constructor(statusCode: number, code: string, message: string) {
    super(message)
    this.statusCode = statusCode
    this.code = code
  }
}

export async function buildAuthMiddleware(
  req: FastifyRequest,
  _reply: FastifyReply,
  db: OtzarDatabase,
  env: AppEnv,
): Promise<void> {
  const authHeader = req.headers.authorization
  if (!authHeader?.startsWith('Bearer ')) {
    throw new ApiHttpError(401, 'UNAUTHORIZED', 'Missing or invalid Authorization Bearer token.')
  }
  const token = authHeader.slice(7).trim()
  let claims
  try {
    claims = await verifyAccessToken(token, env)
  } catch {
    throw new ApiHttpError(401, 'INVALID_TOKEN', 'Access token is invalid or expired.')
  }

  const [user] = await db.select().from(users).where(eq(users.id, claims.sub)).limit(1)
  if (!user || !user.active || user.status !== 'Active') {
    throw new ApiHttpError(403, 'USER_INACTIVE', 'User account is inactive or suspended.')
  }

  const assignments = await db
    .select()
    .from(userRoleAssignments)
    .where(and(eq(userRoleAssignments.userId, user.id), eq(userRoleAssignments.organizationId, user.organizationId)))

  if (assignments.length === 0) {
    throw new ApiHttpError(403, 'NO_ROLE_ASSIGNED', 'User has no assigned role in this organization.')
  }

  const orgEntities = await db
    .select()
    .from(legalEntities)
    .where(eq(legalEntities.organizationId, user.organizationId))

  const hasOrgWideRole = assignments.some((a) => a.entityId === null)
  const allowedEntityIds = hasOrgWideRole
    ? orgEntities.map((e) => e.id)
    : Array.from(new Set(assignments.map((a) => a.entityId).filter((id): id is string => Boolean(id))))

  const requestedEntityId =
    (typeof req.headers['x-entity-id'] === 'string' && req.headers['x-entity-id'].trim()) ||
    user.defaultEntityId ||
    allowedEntityIds[0]

  if (!requestedEntityId || !allowedEntityIds.includes(requestedEntityId)) {
    throw new ApiHttpError(
      403,
      'ENTITY_ACCESS_DENIED',
      'Requested legal entity does not belong to your organization or is outside your entity permissions.',
    )
  }

  const roleIds = Array.from(
    new Set(
      assignments
        .filter((a) => a.entityId === null || a.entityId === requestedEntityId)
        .map((a) => a.roleId),
    ),
  )

  const assignedRoles = roleIds.length > 0 ? await db.select().from(roles).where(inArray(roles.id, roleIds)) : []
  const rolePerms = roleIds.length > 0 ? await db.select().from(permissions).where(inArray(permissions.roleId, roleIds)) : []

  const permSet = new Set<string>(
    rolePerms.map((p) => `${p.module.toLowerCase()}:${p.action.toLowerCase()}`),
  )
  const primaryRole = assignedRoles[0]
  const hasUnlimited = assignedRoles.some((r) => r.approvalLimitCents === null)
  const approvalLimitCents = hasUnlimited
    ? null
    : assignedRoles.reduce((max, r) => Math.max(max, r.approvalLimitCents ?? 0), 0)

  req.auth = {
    userId: user.id,
    organizationId: user.organizationId,
    email: user.email,
    name: user.name,
    roleKey: primaryRole?.key ?? 'ReadOnly',
    approvalLimitCents,
    entityId: requestedEntityId,
    allowedEntityIds,
    permissions: permSet,
    correlationId: req.id,
  }
}

export function assertPermission(auth: AuthContext, module: string, action: string): void {
  const m = module.toLowerCase()
  const a = action.toLowerCase()
  if (
    auth.permissions.has('*:manage') ||
    auth.permissions.has(`${m}:manage`) ||
    auth.permissions.has(`${m}:${a}`)
  ) {
    return
  }
  throw new ApiHttpError(
    403,
    'FORBIDDEN',
    `Role ${auth.roleKey} lacks "${module}:${action}" permission.`,
  )
}
