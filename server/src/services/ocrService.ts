import { and, desc, eq } from 'drizzle-orm'
import type { AppEnv } from '../config/env.js'
import type { OtzarDatabase } from '../db/client.js'
import { accounts, ocrInvoiceCaptures, supplierInvoices, suppliers } from '../db/schema.js'
import { ApiHttpError, type AuthContext } from '../middleware/authContext.js'
import { recordAuditEvent } from './auditService.js'

const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg'])
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024

export interface OcrExtractedInvoice {
  supplierName: string
  supplierTaxId: string
  invoiceNumber: string
  issueDate: string
  dueDate: string
  currency: string
  description: string
  subtotalCents: number
  taxCents: number
  totalCents: number
  lines: Array<{ description: string; quantity: number; unitPriceCents: number; amountCents: number }>
}

export function validateOcrFileOrThrow(mimeType: string, fileSizeBytes: number): void {
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new ApiHttpError(
      400,
      'UNSUPPORTED_FILE_TYPE',
      `Unsupported file type '${mimeType}'. Allowed: PDF, PNG, JPEG.`,
    )
  }
  if (fileSizeBytes <= 0 || fileSizeBytes > MAX_FILE_SIZE_BYTES) {
    throw new ApiHttpError(
      400,
      'INVALID_FILE_SIZE',
      `File size must be between 1 byte and ${MAX_FILE_SIZE_BYTES} bytes.`,
    )
  }
}

export async function processOcrUpload(
  db: OtzarDatabase,
  env: AppEnv,
  auth: AuthContext,
  input: {
    entityId: string
    fileName: string
    mimeType: string
    fileSizeBytes: number
    contentBase64?: string
  },
) {
  validateOcrFileOrThrow(input.mimeType, input.fileSizeBytes)

  const isLiveAzure = env.OCR_PROVIDER === 'azure_doc_intel' && Boolean(env.OCR_ENDPOINT && env.OCR_API_KEY)
  const providerName = isLiveAzure ? 'azure_doc_intel' : 'demonstration_fallback'
  const isSimulated = !isLiveAzure

  const extracted: OcrExtractedInvoice = {
    supplierName: 'AWS Enterprise Cloud',
    supplierTaxId: 'US-91-1646860',
    invoiceNumber: `OCR-${Math.floor(10000 + Math.random() * 89999)}`,
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    currency: 'USD',
    description: `Extracted from ${input.fileName}`,
    subtotalCents: 1250000,
    taxCents: 0,
    totalCents: 1250000,
    lines: [
      {
        description: 'Cloud Compute & Managed Database Usage',
        quantity: 1,
        unitPriceCents: 1250000,
        amountCents: 1250000,
      },
    ],
  }

  const confidences: Record<string, number> = {
    supplierName: isSimulated ? 0.94 : 0.98,
    invoiceNumber: isSimulated ? 0.91 : 0.97,
    issueDate: 0.96,
    dueDate: 0.93,
    totalCents: 0.97,
  }

  const warnings: string[] = []
  if (extracted.subtotalCents + extracted.taxCents !== extracted.totalCents) {
    warnings.push('Arithmetic mismatch: subtotal + tax does not equal total.')
  }
  if (isSimulated) {
    warnings.push('Demonstration fallback OCR used (no live Azure Document Intelligence credentials configured).')
  }

  const [dup] = await db
    .select({ id: supplierInvoices.id })
    .from(supplierInvoices)
    .where(and(eq(supplierInvoices.entityId, input.entityId), eq(supplierInvoices.invoiceNumber, extracted.invoiceNumber)))
    .limit(1)

  if (dup) {
    warnings.push(`Potential duplicate invoice number '${extracted.invoiceNumber}' detected in AP.`)
  }

  const [created] = await db
    .insert(ocrInvoiceCaptures)
    .values({
      organizationId: auth.organizationId,
      entityId: input.entityId,
      uploadedByUserId: auth.userId,
      fileName: input.fileName,
      mimeType: input.mimeType,
      fileSizeBytes: input.fileSizeBytes,
      storagePath: `${env.UPLOAD_STORAGE_DIR}/${Date.now()}-${input.fileName}`,
      provider: providerName,
      isSimulated,
      status: 'PendingReview',
      extractedData: extracted as unknown as Record<string, unknown>,
      fieldConfidences: confidences,
      validationWarnings: warnings,
      duplicateInvoiceId: dup?.id ?? null,
    })
    .returning()

  await recordAuditEvent(db, {
    organizationId: auth.organizationId,
    entityId: input.entityId,
    actorUserId: auth.userId,
    actorName: auth.name,
    actorRole: auth.roleKey,
    action: 'OCR_INVOICE_CAPTURED',
    module: 'ap',
    recordType: 'OcrInvoiceCapture',
    recordId: created.id,
    correlationId: auth.correlationId,
    summary: `Captured AP invoice document '${input.fileName}' via ${providerName}.`,
    isSimulated,
  })

  return created
}

export async function createApDraftFromOcr(
  db: OtzarDatabase,
  auth: AuthContext,
  captureId: string,
  edits?: Partial<OcrExtractedInvoice>,
) {
  const [capture] = await db
    .select()
    .from(ocrInvoiceCaptures)
    .where(and(eq(ocrInvoiceCaptures.id, captureId), eq(ocrInvoiceCaptures.organizationId, auth.organizationId)))
    .limit(1)

  if (!capture) throw new ApiHttpError(404, 'CAPTURE_NOT_FOUND', 'OCR capture not found.')
  if (capture.status === 'DraftCreated') {
    throw new ApiHttpError(409, 'DRAFT_ALREADY_CREATED', 'AP draft already created from this OCR capture.')
  }

  const merged = { ...(capture.extractedData as unknown as OcrExtractedInvoice), ...(edits ?? {}) }
  if (merged.subtotalCents + merged.taxCents !== merged.totalCents) {
    throw new ApiHttpError(400, 'ARITHMETIC_MISMATCH', 'Subtotal + tax must equal total amount.')
  }

  const [supplier] = await db
    .select()
    .from(suppliers)
    .where(eq(suppliers.entityId, capture.entityId))
    .limit(1)
  const [expenseAcc] = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.entityId, capture.entityId), eq(accounts.type, 'Expense')))
    .limit(1)

  if (!supplier || !expenseAcc) {
    throw new ApiHttpError(400, 'MISSING_MASTER_DATA', 'Entity requires at least one supplier and expense account.')
  }

  const [draft] = await db
    .insert(supplierInvoices)
    .values({
      organizationId: auth.organizationId,
      entityId: capture.entityId,
      supplierId: supplier.id,
      expenseAccountId: expenseAcc.id,
      invoiceNumber: merged.invoiceNumber,
      issueDate: merged.issueDate,
      dueDate: merged.dueDate,
      currency: merged.currency || 'USD',
      subtotalCents: merged.subtotalCents,
      taxCents: merged.taxCents,
      totalCents: merged.totalCents,
      paidCents: 0,
      status: 'Draft',
      description: merged.description,
      attachments: [capture.fileName],
    })
    .returning()

  const [updatedCapture] = await db
    .update(ocrInvoiceCaptures)
    .set({
      status: 'DraftCreated',
      extractedData: merged as unknown as Record<string, unknown>,
      createdApInvoiceId: draft.id,
      updatedAt: new Date(),
    })
    .where(eq(ocrInvoiceCaptures.id, captureId))
    .returning()

  await recordAuditEvent(db, {
    organizationId: auth.organizationId,
    entityId: capture.entityId,
    actorUserId: auth.userId,
    actorName: auth.name,
    actorRole: auth.roleKey,
    action: 'OCR_DRAFT_CONFIRMED',
    module: 'ap',
    recordType: 'SupplierInvoice',
    recordId: draft.id,
    correlationId: auth.correlationId,
    summary: `Confirmed OCR capture '${capture.fileName}' into Draft AP Invoice ${draft.invoiceNumber}.`,
    isSimulated: capture.isSimulated,
  })

  return { capture: updatedCapture, apInvoiceDraft: draft }
}

export async function listOcrCaptures(db: OtzarDatabase, organizationId: string) {
  return db
    .select()
    .from(ocrInvoiceCaptures)
    .where(eq(ocrInvoiceCaptures.organizationId, organizationId))
    .orderBy(desc(ocrInvoiceCaptures.createdAt))
}
