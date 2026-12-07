import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AppEnv } from '../config/env.js'
import type { OtzarDatabase } from '../db/client.js'
import { passwordResetTokens, refreshTokens, users } from '../db/schema.js'
import { ApiHttpError, buildAuthMiddleware } from '../middleware/authContext.js'
import { recordAuditEvent } from '../services/auditService.js'
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  signAccessToken,
  verifyPassword,
} from '../services/security.js'

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
})

const RefreshSchema = z.object({
  refreshToken: z.string().min(16).optional(),
})

const ResetRequestSchema = z.object({
  email: z.string().email(),
})

const ResetConfirmSchema = z.object({
  token: z.string().min(16),
  newPassword: z.string().min(8),
})

export async function registerAuthRoutes(
  app: FastifyInstance,
  db: OtzarDatabase,
  env: AppEnv,
) {
  app.post('/api/v1/auth/login', async (req, reply) => {
    const body = LoginSchema.parse(req.body)
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, body.email.toLowerCase()))
      .limit(1)

    if (!user || !verifyPassword(body.password, user.passwordHash)) {
      if (user) {
        await db
          .update(users)
          .set({ failedLoginAttempts: user.failedLoginAttempts + 1 })
          .where(eq(users.id, user.id))
      }
      throw new ApiHttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.')
    }

    if (!user.active || user.status !== 'Active') {
      throw new ApiHttpError(403, 'ACCOUNT_DISABLED', 'User account is inactive or suspended.')
    }

    const accessToken = await signAccessToken(
      { sub: user.id, orgId: user.organizationId, email: user.email },
      env,
    )
    const rawRefresh = generateOpaqueToken()
    const familyId = randomUUID()
    const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_SECONDS * 1000)

    await db.insert(refreshTokens).values({
      userId: user.id,
      tokenHash: sha256Hex(rawRefresh),
      familyId,
      expiresAt,
    })

    await db
      .update(users)
      .set({ failedLoginAttempts: 0, lastActiveAt: new Date() })
      .where(eq(users.id, user.id))

    await recordAuditEvent(db, {
      organizationId: user.organizationId,
      entityId: user.defaultEntityId ?? undefined,
      actorUserId: user.id,
      actorName: user.name,
      actorRole: 'Auth',
      action: 'LOGIN',
      module: 'Authentication',
      recordType: 'User',
      recordId: user.id,
      correlationId: req.id,
      summary: `User ${user.email} signed in.`,
    })

    reply.setCookie('otzar_refresh', rawRefresh, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/api/v1/auth',
      secure: env.NODE_ENV === 'production',
      maxAge: env.REFRESH_TOKEN_TTL_SECONDS,
    })

    return {
      accessToken,
      refreshToken: rawRefresh,
      expiresInSeconds: env.ACCESS_TOKEN_TTL_SECONDS,
      user: {
        id: user.id,
        organizationId: user.organizationId,
        defaultEntityId: user.defaultEntityId,
        name: user.name,
        email: user.email,
        title: user.title,
        department: user.department,
      },
    }
  })

  app.post('/api/v1/auth/refresh', async (req, reply) => {
    const parsed = RefreshSchema.parse(req.body ?? {})
    const rawToken = parsed.refreshToken || req.cookies.otzar_refresh
    if (!rawToken) {
      throw new ApiHttpError(401, 'MISSING_REFRESH_TOKEN', 'Refresh token is required.')
    }

    const tokenHash = sha256Hex(rawToken)
    const [existing] = await db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1)

    if (!existing) {
      throw new ApiHttpError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token not recognized.')
    }

    // Reuse detection: if token already revoked, revoke entire family
    if (existing.revokedAt) {
      await db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(eq(refreshTokens.familyId, existing.familyId))
      throw new ApiHttpError(401, 'REFRESH_TOKEN_REUSED', 'Refresh token reuse detected; session family revoked.')
    }

    if (existing.expiresAt.getTime() < Date.now()) {
      throw new ApiHttpError(401, 'REFRESH_TOKEN_EXPIRED', 'Refresh token expired.')
    }

    const [user] = await db.select().from(users).where(eq(users.id, existing.userId)).limit(1)
    if (!user || !user.active || user.status !== 'Active') {
      throw new ApiHttpError(403, 'ACCOUNT_DISABLED', 'User account is disabled.')
    }

    const newRawRefresh = generateOpaqueToken()
    const [inserted] = await db
      .insert(refreshTokens)
      .values({
        userId: user.id,
        tokenHash: sha256Hex(newRawRefresh),
        familyId: existing.familyId,
        expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_SECONDS * 1000),
      })
      .returning()

    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date(), replacedByTokenId: inserted.id })
      .where(eq(refreshTokens.id, existing.id))

    const accessToken = await signAccessToken(
      { sub: user.id, orgId: user.organizationId, email: user.email },
      env,
    )

    reply.setCookie('otzar_refresh', newRawRefresh, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/api/v1/auth',
      secure: env.NODE_ENV === 'production',
      maxAge: env.REFRESH_TOKEN_TTL_SECONDS,
    })

    return {
      accessToken,
      refreshToken: newRawRefresh,
      expiresInSeconds: env.ACCESS_TOKEN_TTL_SECONDS,
    }
  })

  app.post('/api/v1/auth/logout', async (req, reply) => {
    const rawToken =
      (req.body as { refreshToken?: string } | undefined)?.refreshToken || req.cookies.otzar_refresh
    if (rawToken) {
      await db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(eq(refreshTokens.tokenHash, sha256Hex(rawToken)))
    }
    reply.clearCookie('otzar_refresh', { path: '/api/v1/auth' })
    return { ok: true }
  })

  app.post('/api/v1/auth/password-reset/request', async (req) => {
    const body = ResetRequestSchema.parse(req.body)
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, body.email.toLowerCase()))
      .limit(1)

    if (!user) {
      return { ok: true, message: 'If the email exists, a reset token has been generated.' }
    }

    const resetToken = generateOpaqueToken()
    await db.insert(passwordResetTokens).values({
      userId: user.id,
      tokenHash: sha256Hex(resetToken),
      expiresAt: new Date(Date.now() + 3600 * 1000),
    })

    return {
      ok: true,
      message: 'Password reset token generated (development/demo response).',
      ...(env.NODE_ENV !== 'production' ? { devResetToken: resetToken } : {}),
    }
  })

  app.post('/api/v1/auth/password-reset/confirm', async (req) => {
    const body = ResetConfirmSchema.parse(req.body)
    const [tok] = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.tokenHash, sha256Hex(body.token)))
      .limit(1)

    if (!tok || tok.usedAt || tok.expiresAt.getTime() < Date.now()) {
      throw new ApiHttpError(400, 'INVALID_RESET_TOKEN', 'Reset token is invalid or expired.')
    }

    await db
      .update(users)
      .set({ passwordHash: hashPassword(body.newPassword), updatedAt: new Date() })
      .where(eq(users.id, tok.userId))

    await db
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(eq(passwordResetTokens.id, tok.id))

    return { ok: true }
  })

  app.get('/api/v1/auth/me', async (req, reply) => {
    await buildAuthMiddleware(req, reply, db, env)
    const auth = req.auth!
    return {
      userId: auth.userId,
      organizationId: auth.organizationId,
      email: auth.email,
      name: auth.name,
      roleKey: auth.roleKey,
      approvalLimitCents: auth.approvalLimitCents,
      entityId: auth.entityId,
      allowedEntityIds: auth.allowedEntityIds,
      permissions: Array.from(auth.permissions),
    }
  })
}
