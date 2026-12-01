import { z } from "zod";

// ---------- Tab 1: Site Request to Order ----------

export const parseOrderRequestSchema = z.object({
  text: z
    .string()
    .max(20_000, "Site request text is too long")
    .optional(),
  // Base64 image (no data: prefix) of a handwritten note / WhatsApp photo
  imageBase64: z.string().min(1).optional(),
  imageMimeType: z.string().optional(),
  contractorLanguage: z
    .enum(["English", "Bahasa Melayu", "Mandarin", "Cantonese", "Bengali"])
    .optional(),
  supplierLanguage: z
    .enum(["Mandarin & English", "Bahasa Melayu", "English"])
    .optional(),
}).refine(
  (data) => (data.text !== undefined && data.text.length > 0) || data.imageBase64 !== undefined,
  { message: "Either text or imageBase64 is required" },
);

export const parsedOrderItemSchema = z.object({
  item_standard_en: z.string(),
  item_contractor_lang: z.string(),
  item_supplier_lang: z.string(),
  spec_size: z.string(),
  quantity: z.number().nullable(),
  unit: z.string(),
  usage_note: z.string().nullable(),
  ambiguity_warning: z.string().nullable(),
});

export const parsedOrderSchema = z.object({
  detected_languages: z.array(z.string()),
  site_location: z.string().nullable(),
  order_date: z.string().nullable(),
  general_notes: z.array(z.string()),
  items: z.array(parsedOrderItemSchema),
  whatsapp_supplier_msg: z.string(),
});

export type ParsedOrder = z.infer<typeof parsedOrderSchema>;
export type ParsedOrderItem = z.infer<typeof parsedOrderItemSchema>;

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

export type ExcelDoRow = z.infer<typeof excelDoRowSchema>;
export type ReconcileDoResponse = z.infer<typeof reconcileDoResponseSchema>;
