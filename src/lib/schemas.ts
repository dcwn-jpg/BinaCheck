import { z } from "zod";

// ---------- Tab 1: Site Request to Order ----------

export const parseOrderRequestSchema = z.object({
  text: z
    .string()
    .min(1, "Site request text is required")
    .max(20_000, "Site request text is too long"),
});

export const orderItemSchema = z.object({
  description: z.string(),
  quantity: z.string(),
  unit: z.string().optional(),
});

export const parsedOrderSchema = z.object({
  languageDetected: z.string(),
  supplier: z.string().optional(),
  siteOrProject: z.string().optional(),
  requestedBy: z.string().optional(),
  deliveryDate: z.string().optional(),
  items: z.array(orderItemSchema),
  notes: z.string().optional(),
});

// ---------- Transcription ----------

export const transcribeRequestSchema = z.object({
  // Base64-encoded audio, stub for now
  audioBase64: z.string().min(1, "audioBase64 is required"),
  mimeType: z.string().optional(),
});

// ---------- Tab 2: Excel vs Paper DO Check ----------

export const excelDoRowSchema = z.object({
  poNumber: z.string(),
  supplier: z.string(),
  itemCode: z.string().optional(),
  description: z.string(),
  quantity: z.number(),
  unit: z.string().optional(),
  unitPrice: z.number().optional(),
  doNumber: z.string().optional(),
  deliveryDate: z.string().optional(),
});

export const reconcileDoRequestSchema = z.object({
  excelRows: z.array(excelDoRowSchema).min(1, "At least one Excel DO row is required"),
  paperDoText: z
    .string()
    .min(1, "Paper DO text is required")
    .max(20_000, "Paper DO text is too long"),
});

export const reconcileDoRowResultSchema = z.object({
  poNumber: z.string(),
  description: z.string(),
  excelQuantity: z.number(),
  paperQuantity: z.number().nullable(),
  status: z.enum(["match", "mismatch", "missing_on_paper", "not_in_excel"]),
  discrepancy: z.string().optional(),
});

export const reconcileDoResponseSchema = z.object({
  matchedCount: z.number(),
  mismatchCount: z.number(),
  missingCount: z.number(),
  results: z.array(reconcileDoRowResultSchema),
});

export type ParsedOrder = z.infer<typeof parsedOrderSchema>;
export type ExcelDoRow = z.infer<typeof excelDoRowSchema>;
export type ReconcileDoResponse = z.infer<typeof reconcileDoResponseSchema>;
