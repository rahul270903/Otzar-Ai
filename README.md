# OTZAR Ai — AI-Native Enterprise Financial Management Platform

**OTZAR Ai** is a full-stack, AI-native enterprise financial management platform featuring **KESAFOR Ai** as its integrated Treasury Management module.

> **Simulation Notice:** Phase 6 replaces local-only prototype persistence with a TypeScript/Fastify + PostgreSQL backend, server-enforced RBAC, and transactional GL/AP/AR/Banking services. External banking feeds, payment rails (ACH/Wire/SEPA), FX rates, OCR, and AI assistant reasoning remain simulated locally until Phase 7.

## Architecture Overview

- **Frontend (`src/`):** React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7, Lucide Icons, Recharts. Includes a typed API client (`src/services/apiClient.ts`, `src/services/api/otzarApi.ts`) and `BackendSessionModal` for JWT authentication and controlled `localStorage` migration.
- **Backend (`server/`):** Fastify 5, TypeScript (`NodeNext`), Zod request validation, Pino structured logging with correlation IDs, OpenAPI/Swagger UI (`/docs`), and Vitest integration testing.
- **Database & ORM:** **PostgreSQL 16** with **Drizzle ORM** (`node-postgres` in production/Docker; optional `@electric-sql/pglite` embedded PostgreSQL fallback via `USE_PGLITE=true` for zero-dependency local dev and CI).
  - **Why Drizzle ORM:** Zero runtime reflection overhead, SQL-transparent relational transactions, native PostgreSQL `CHECK`/unique/trigger support, explicit `BIGINT` minor-unit (cents) financial integrity, and clean dual support for `pg` + `pglite`.
- **Financial & Governance Integrity:**
  - Integer minor-unit (`BIGINT` cents) balances (`Dr === Cr` double-entry checks, fiscal period lock enforcement, immutable posted journals with offsetting reversals).
  - Server-side JWT (`HS256`) authentication with `scrypt` password hashing, refresh-token rotation + reuse revocation, entity-scoped RBAC permissions, and approval amount ceilings.
  - Append-only `audit_events` PostgreSQL table guarded by an immutability `BEFORE UPDATE OR DELETE` trigger (`prevent_audit_event_mutation()`) plus SHA-256 hash-chain verification (`GET /api/v1/audit/verify`).

## Running Locally (Full-Stack)

### Option A: Docker Compose (PostgreSQL 16 + Backend API)
```bash
docker compose up --build
```
The API listens on `http://localhost:4000` (Swagger docs at `http://localhost:4000/docs`) and PostgreSQL runs on `localhost:5432`.

### Option B: Local Node Development (PostgreSQL or Embedded PGlite)
1. **Backend (`server/`):**
   ```bash
   cd server
   cp .env.example .env
   npm install
   # For embedded zero-dependency Postgres mode set USE_PGLITE=true in .env
   npm run db:migrate
   npm run db:seed
   npm run dev
   ```
2. **Frontend (root):**
   ```bash
   cp .env.example .env.local
   npm install
   npm run dev
   ```

## Demo Seed Accounts (Local Development Only)

All seeded users in `Aurelia Meridian Group` share the local seed password `OtzarDemo!2026`:
- `marcus.thorne@aureliameridian.com` — Chief Financial Officer (`cfo`, unlimited approval)
- `elena.rostova@aureliameridian.com` — Group Controller (`controller`, $100k limit)
- `david.chen@aureliameridian.com` — Head of Treasury (`treasury`, $250k limit)
- `priya.nair@aureliameridian.com` — Senior Accountant (`accountant`, US & UK entities)
- `liam.oconnor@aureliameridian.com` — AP / AR Specialist (`ap_ar`, US HQ only)
- `claire.dubois@aureliameridian.com` — Internal Auditor (`auditor`, read-only)

## Verification Commands

```bash
# Backend (`server/`)
cd server && npm run typecheck && npm test && npm run build

# Frontend + full Vitest suite (root)
npm run typecheck && npm run lint && npm test -- --run && npm run build

# Playwright End-to-End & Responsive Browser Suite
npm run test:e2e
```

## Resetting & Reseeding the Demo Environment

- **Browser Prototype Data:** Navigate to `/settings` (`Company & Platform Settings`) and click **Reset Sample Prototype Data**, or clear `localStorage` key `otzar_ai_state_v1` and refresh.
- **PostgreSQL Backend Data:** Run `cd server && npm run db:migrate && npm run db:seed` (idempotent).
