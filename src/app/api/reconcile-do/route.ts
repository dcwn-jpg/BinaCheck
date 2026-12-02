import { NextRequest } from "next/server";
import * as XLSX from "xlsx";
import type OpenAI from "openai";
import { reconcileDoResponseSchema, type ReconcileDoResponse } from "@/lib/schemas";
import { getIlmuClient, requireModel, VISION_MODEL_ENV } from "@/lib/ilmu";
import { jsonError } from "@/lib/api";

export const runtime = "nodejs";

const MAX_EXCEL_BYTES = 10 * 1024 * 1024;

const SUPPLIER_LANGUAGES = ["Mandarin & English", "Bahasa Melayu", "English"] as const;
type SupplierLang = (typeof SUPPLIER_LANGUAGES)[number];

const SYSTEM_PROMPT = `You are BinaCheck's delivery order auditor. You receive (1) a sanitized Excel purchase-order row list and (2) a photo of the physical Paper Delivery Order / Invoice handed over at a Malaysian construction site. Compare them line by line and report every discrepancy.

RULES:
1. STRICT SPEC PRESERVATION — a material standard, brand, or grade is a discrepancy even when the quantity matches. PCC Cement vs OPC Cement is WRONG_SPEC; an SDS-Max chisel vs a Hex-shank chisel is WRONG_SPEC. NEVER normalize one grade into another to force a match, and never treat a grade swap as "close enough".
2. Compare item by item: description/spec AND quantity AND (when priced on both sides) unit price.
3. issue_type per discrepancy, exactly one of:
   - SHORT_DELIVERY: paper DO shows fewer units than the Excel PO ordered.
   - WRONG_SPEC: same item family but different grade/brand/size/shank/spec, or the paper delivered a different variant.
   - EXTRA_ITEM: the paper DO delivered an item that is not on the Excel PO.
   - PRICE_DIFF: unit/total price on the paper DO differs from the Excel PO.
4. matched_items: items where spec AND quantity (and price, when both are stated) agree. Use a concise "N <unit>" qty string, e.g. "3 Nos".
5. dispute_whatsapp_msg: a concise, direct message a site supervisor can send the supplier to dispute the differences. State each wrong/short/extra item with the ordered vs delivered values, ask for the correct replacement or a credit note, and end cleanly ("Thank you."). Write it in the supplier's language indicated by the user. It must contain NO personal data — refer to people by role only, no names, no phone numbers.
6. NEVER include personal data anywhere in the JSON: no names, phone numbers, IC/NRIC, bank details, or addresses. Company names of supplier businesses are fine; anything identifying a person is not.
7. Return ONLY a JSON object with exactly these keys: summary, matched_items, discrepancies, dispute_whatsapp_msg. Every discrepancy object has exactly: item, excel_spec_qty, paper_spec_qty, issue_type, note.`;

interface ExcelRow {
  [header: string]: string | number | undefined;
}

/** Header keywords used to strip PII columns before rows reach the LLM.
 *  Baseline list plus "contact"/"mobile"/"email" — those columns carry
 *  phone/email PII on real Malaysian DOs (e.g. "Contact Number"). */
const PII_HEADER_KEYWORDS = [
  "bank", "account", "acc", "swift", "ic", "nric", "ssm", "phone", "tel", "address",
  "contact", "mobile", "email",
];

function headerHasPii(header: string): boolean {
  const normalized = header.toLowerCase().replace(/[^a-z]/g, "");
  // "acc"/"ic" are short enough to false-positive inside ordinary words
  // (e.g. "Qty Received"), so they match only standalone or number-suffixed.
  return PII_HEADER_KEYWORDS.some((kw) => {
    if (kw === "acc") {
      return normalized === "acc" || normalized.startsWith("accno") || normalized.startsWith("accnum");
    }
    if (kw === "ic") {
      return normalized === "ic" || normalized.startsWith("icno") || normalized.startsWith("icnum");
    }
    return normalized.includes(kw);
  });
}

function sanitizeExcelRows(rows: ExcelRow[]): { sanitized: ExcelRow[]; stripped: string[] } {
  if (rows.length === 0) return { sanitized: [], stripped: [] };
  const headers = Object.keys(rows[0]);
  const bad = headers.filter(headerHasPii);
  if (bad.length === 0) return { sanitized: rows, stripped: [] };
  const sanitized = rows.map((row) => {
    const copy: ExcelRow = {};
    for (const header of headers) {
      if (!bad.includes(header)) copy[header] = row[header];
    }
    return copy;
  });
  return { sanitized, stripped: bad };
}

function parseSupplierLang(value: FormDataEntryValue | null): SupplierLang {
  const raw = typeof value === "string" ? value.trim() : "";
  return (SUPPLIER_LANGUAGES as readonly string[]).includes(raw)
    ? (raw as SupplierLang)
    : "Bahasa Melayu";
}

export async function POST(request: NextRequest) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("Expected multipart/form-data", 400);
  }

  const excel = form.get("excel");
  if (!(excel instanceof File)) {
    return jsonError("An 'excel' file field (.xlsx/.xls/.csv) is required", 400);
  }
  if (excel.size === 0) {
    return jsonError("The uploaded Excel file is empty", 400);
  }
  if (excel.size > MAX_EXCEL_BYTES) {
    return jsonError("Excel file is too large (max 10 MB)", 400);
  }

  const paperDoBase64 = form.get("paperDoBase64");
  if (typeof paperDoBase64 !== "string" || !/^data:image\/[a-z+]+;base64,.+/i.test(paperDoBase64)) {
    return jsonError("A 'paperDoBase64' JPEG data URL of the Paper DO photo is required", 400);
  }
  const maxImageBytes = 8 * 1024 * 1024;
  if (paperDoBase64.length * 0.75 > maxImageBytes) {
    return jsonError("Paper DO photo is too large (max ~8 MB after compression)", 400);
  }

  // Server-side SheetJS parse + PII column strip: the model only ever sees
  // headers the scrubber allows through.
  let sanitizedRows: ExcelRow[];
  let strippedHeaders: string[];
  try {
    const workbook = XLSX.read(Buffer.from(await excel.arrayBuffer()), { type: "buffer" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) {
      return jsonError("The workbook has no sheets", 400);
    }
    const rows = XLSX.utils.sheet_to_json<ExcelRow>(sheet, { defval: "" });
    if (rows.length === 0) {
      return jsonError("No data rows found in the first sheet", 400);
    }
    ({ sanitized: sanitizedRows, stripped: strippedHeaders } = sanitizeExcelRows(rows));
  } catch {
    return jsonError("Could not parse the Excel file. Use .xlsx/.xls/.csv with item rows.", 400);
  }

  const supplierLang = parseSupplierLang(form.get("supplierLang"));

  let client: OpenAI;
  let model: string;
  try {
    client = getIlmuClient();
    model = requireModel(VISION_MODEL_ENV);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Server configuration error", 500);
  }

  const excelTable = JSON.stringify(sanitizedRows, null, 1);
  const systemPrompt = `${SYSTEM_PROMPT}
The supplier's preferred language is ${supplierLang} — write dispute_whatsapp_msg accordingly ("Mandarin & English" means Mandarin with English technical terms in parentheses).`;

  try {
    const completion = await client.chat.completions.create({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `Sanitized Excel PO rows (PII columns already removed${
                strippedHeaders.length > 0 ? `, stripped: ${strippedHeaders.join(", ")}` : ""
              }):\n${excelTable}`,
            },
            { type: "image_url", image_url: { url: paperDoBase64 } },
          ] satisfies OpenAI.Chat.Completions.ChatCompletionContentPart[],
        },
      ],
    });

    const choice = completion.choices[0]?.message;
    if (!choice?.content) {
      return jsonError("Model returned no content", 502);
    }

    const result = reconcileDoResponseSchema.safeParse(extractJson(choice.content));
    if (!result.success) {
      return jsonError("Model returned JSON that does not match the reconciliation schema", 502);
    }

    return Response.json({
      result: stripPii(result.data),
      model,
      strippedColumns: strippedHeaders,
    });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "ILMU request failed", 502);
  }
}

// Some endpoints wrap JSON in markdown fences despite json_object mode.
function extractJson(content: string): unknown {
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = (fenced ? fenced[1] : content).trim();
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

// ---------- Zero-PII guardrail (defense-in-depth on top of the prompt) ----------

const PHONE_RE = /(?:\+?6?01\d[-\s]?\d{3,4}[-\s]?\d{4})|(?:\+?6?0\d{2,}[-\s]?\d{5,})|\b\d{3}[-\s]\d{4}\s?\d{4}\b/g;
const NRIC_RE = /\b\d{6}[-\s]?\d{2}[-\s]?\d{4}\b/g;
const BANK_RE = /\b(?:\d{3}[-\s]?\d{5,}|\d{9,}|\d{5}[-\s]?\d{9,})\b/g;
/** Redact phone numbers, IC (NRIC), and bank account numbers in-place. */
function scrubText(value: string): string {
  return value
    .replace(PHONE_RE, "[phone removed]")
    .replace(NRIC_RE, "[IC removed]")
    .replace(BANK_RE, "[account removed]");
}

/**
 * The prompt already forbids PII, but never trust the model with privacy:
 * regex-strip phone/IC/bank numbers from every string field of the
 * reconciliation response before it leaves the server.
 */
function stripPii(response: ReconcileDoResponse): ReconcileDoResponse {
  return {
    summary: scrubText(response.summary),
    matched_items: response.matched_items.map((m) => ({
      item: scrubText(m.item),
      qty: scrubText(m.qty),
    })),
    discrepancies: response.discrepancies.map((d) => ({
      ...d,
      item: scrubText(d.item),
      excel_spec_qty: d.excel_spec_qty === null ? null : scrubText(d.excel_spec_qty),
      paper_spec_qty: d.paper_spec_qty === null ? null : scrubText(d.paper_spec_qty),
      note: scrubText(d.note),
    })),
    dispute_whatsapp_msg: scrubText(response.dispute_whatsapp_msg),
  };
}
