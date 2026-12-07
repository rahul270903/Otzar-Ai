import { createHash, randomBytes, scryptSync, timingSafeEqual, webcrypto } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import type { AppEnv } from '../config/env.js'

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const derived = scryptSync(password, salt, 64).toString('hex')
  return `scrypt$${salt}$${derived}`
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  const [, salt, hexKey] = parts
  const derived = scryptSync(password, salt, 64)
  const storedBuf = Buffer.from(hexKey, 'hex')
  if (derived.length !== storedBuf.length) return false
  return timingSafeEqual(derived, storedBuf)
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export function generateOpaqueToken(): string {
  return randomBytes(32).toString('hex')
}

export interface AccessTokenClaims {
  sub: string
  orgId: string
  email: string
}

async function getHs256CryptoKey(secret: string) {
  return webcrypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

export async function signAccessToken(claims: AccessTokenClaims, env: AppEnv): Promise<string> {
  const key = await getHs256CryptoKey(env.JWT_ACCESS_SECRET)
  return new SignJWT({ orgId: claims.orgId, email: claims.email })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(key)
}

export async function verifyAccessToken(token: string, env: AppEnv): Promise<AccessTokenClaims> {
  const key = await getHs256CryptoKey(env.JWT_ACCESS_SECRET)
  const { payload } = await jwtVerify(token, key)
  if (!payload.sub || typeof payload.orgId !== 'string' || typeof payload.email !== 'string') {
    throw new Error('Invalid access token claims')
  }
  return {
    sub: payload.sub,
    orgId: payload.orgId,
    email: payload.email,
  }
}
