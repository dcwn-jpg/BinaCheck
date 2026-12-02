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

// ---------- Tab 2: Excel vs Paper DO Check ----------

export const reconcileIssueTypeSchema = z.enum([
  "SHORT_DELIVERY",
  "WRONG_SPEC",
  "EXTRA_ITEM",
  "PRICE_DIFF",
]);

export const reconcileMatchedItemSchema = z.object({
  item: z.string(),
  qty: z.string(),
});

export const reconcileDiscrepancySchema = z.object({
  item: z.string(),
  excel_spec_qty: z.string().nullable(),
  paper_spec_qty: z.string().nullable(),
  issue_type: reconcileIssueTypeSchema,
  note: z.string(),
});

export const reconcileDoResponseSchema = z.object({
  summary: z.string(),
  matched_items: z.array(reconcileMatchedItemSchema),
  discrepancies: z.array(reconcileDiscrepancySchema),
  dispute_whatsapp_msg: z.string(),
});

export type ReconcileIssueType = z.infer<typeof reconcileIssueTypeSchema>;
export type ReconcileMatchedItem = z.infer<typeof reconcileMatchedItemSchema>;
export type ReconcileDiscrepancy = z.infer<typeof reconcileDiscrepancySchema>;
export type ReconcileDoResponse = z.infer<typeof reconcileDoResponseSchema>;
