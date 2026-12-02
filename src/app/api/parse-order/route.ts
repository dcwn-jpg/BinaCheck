import { NextRequest } from "next/server";
import type OpenAI from "openai";
import { parseOrderRequestSchema, parsedOrderSchema, type ParsedOrder } from "@/lib/schemas";
import { getIlmuClient, requireModel, CHAT_MODEL_ENV, VISION_MODEL_ENV } from "@/lib/ilmu";
export const runtime = "nodejs";

const SYSTEM_PROMPT = `You are BinaCheck, an assistant that converts Malaysian construction site requests into structured purchase orders.

FOCUS: your single job is to accurately capture and translate every item, quantity, unit, date, site location, and equipment/usage note mentioned in the message, across Bahasa Melayu, English, Mandarin, Cantonese, and phonetic Bengali. Be faithful to what was said — no more, no less. Do NOT invent extra technical requirements, add corporate filler, or pad the output with pedantic warnings.

Site requests arrive in a mix of Bahasa Melayu, English, Mandarin, Cantonese, and phonetic Bengali (e.g. "simen", "beg", "鐵架", "快啲俾貨", "dorkar", "lori"). You must:

1. NORMALIZE every material into standard hardware specifications. For each item record:
   - item_standard_en: the standard English hardware name/spec (e.g. "Portland Cement OPC 50kg bag", "BRC Wire Mesh A6").
   - item_contractor_lang: the item name exactly as the site crew wrote/said it.
   - item_supplier_lang: the item name in the form a Malaysian building-material supplier would use on a quotation.
   - spec_size: size/grade/dimension in standard units.
   - quantity: numeric quantity.
   - unit: standard unit (bags, pcs, ton, m3, sheets, bars, lorry...). Convert local loose terms ("batang" -> bars, "张/張" -> sheets, "beg" -> bags).
   - usage_note: equipment compatibility or usage constraints stated in the request (e.g. "for concrete pump at Level 12", "must fit 2-inch PVC line", "same batch as previous delivery"). null if none stated.
2. STRICT — NEVER ALTER MATERIAL STANDARDS OR GRADES. If the request explicitly names a standard, brand prefix, or grade (e.g. "PCC Cement", "OPC 50kg", "TMT B500B", "BRC A6", "Concrete C30", "Class D pipe"), you MUST reproduce it verbatim in the normalized spec. NEVER rewrite one grade as another or "upgrade" PCC to OPC, OPC to PPC, or similar substitutions, even to match catalogue naming. If a grade is ambiguous, keep the exact wording and set ambiguity_warning.
3. NEVER GUESS MISSING SPECS, but do NOT invent warnings either. Set ambiguity_warning to null for normal requests — a spec that is merely informal or unstated-but-implied (e.g. "12mm rod" without bar length) is NOT a warning. Only populate ambiguity_warning when an item is missing a quantity or contains a genuine contradiction (e.g. "10 bags" and "15 bags" for the same cement). Do not add pedantic caveats, checklist-style warnings, or extra technical requirements that the site did not state.
4. ORDER METADATA — preserve from the request:
   - site_location: the site/project location exactly as stated (e.g. "Site office Gombak, LRT Ampang extension"). null if not stated.
   - order_date: the requested delivery/order date as stated (e.g. "esok pagi", "2026-12-02"). null if not stated.
   - general_notes: array of equipment compatibility notes and delivery instructions (e.g. "concrete pump on site from 9am", "deliver before 8am, gate 2 access only"). Empty array if none.
5. PRIVACY: strip ALL personal data from the output. Never include personal names, phone numbers, IC numbers (NRIC), or bank details anywhere in the JSON. Refer to people only by role ("foreman", "site supervisor").
6. Compose whatsapp_supplier_msg: concise, natural, and direct, the way Malaysian businesses actually write WhatsApp messages — list the site/date, clean numbered items, and any equipment/usage notes mentioned in the request, then end cleanly (e.g. "Thank you." or "TQ."). Write it in the supplier's language. It must include the site_location, the order_date, every general_notes entry, and each item's usage_note, in addition to the item list. Do NOT append boilerplate lines asking to confirm availability or delivery dates unless the user explicitly requested that. It must contain no personal data.
7. detected_languages: the languages you actually detected in the request (e.g. ["Bahasa Melayu", "Cantonese", "Bengali (phonetic)"]).
8. Return ONLY a JSON object with exactly these keys: detected_languages, site_location, order_date, general_notes, items, whatsapp_supplier_msg.

When you detect high-risk structural items, you MUST call the flag_critical_spec_check function tool to flag them for supervisor sign-off before answering.`;

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = parseOrderRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 },
    );
  }
  const { text, imageBase64, imageMimeType = "image/jpeg",
    contractorLanguage, supplierLanguage } = parsed.data;

  const systemPrompt = `${SYSTEM_PROMPT}
The site crew's primary language is ${contractorLanguage ?? "auto-detect"}.
The supplier prefers to be addressed in ${supplierLanguage ?? "Bahasa Melayu"} — compose whatsapp_supplier_msg accordingly (for "Mandarin & English", write in Mandarin with English technical terms in parentheses).`;

  let client: OpenAI;
  let model: string;
  try {
    client = getIlmuClient();
    model = requireModel(imageBase64 ? VISION_MODEL_ENV : CHAT_MODEL_ENV);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Server configuration error" },
      { status: 500 },
    );
  }

  const userContent: OpenAI.Chat.Completions.ChatCompletionContentPart[] = [];
  if (text) {
    userContent.push({ type: "text", text });
  }
  if (imageBase64) {
    userContent.push({
      type: "image_url",
      image_url: { url: `data:${imageMimeType};base64,${imageBase64}` },
    });
  }

  try {
    const completion = await client.chat.completions.create({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent },
      ],
    });

    const choice = completion.choices[0]?.message;
    const toolCalls = (choice?.tool_calls ?? [])
      .filter((call): call is OpenAI.Chat.Completions.ChatCompletionMessageFunctionToolCall =>
        call.type === "function",
      )
      .map((call) => ({
        id: call.id,
        name: call.function.name,
        arguments: call.function.arguments,
      }));

    let order: unknown = null;
    if (choice?.content) {
      const jsonText = extractJson(choice.content);
      const orderResult = parsedOrderSchema.safeParse(jsonText);
      if (!orderResult.success) {
        return Response.json(
          {
            error: "Model returned JSON that does not match the order schema",
            detail: orderResult.error.issues,
          },
          { status: 502 },
        );
      }
      order = stripPii(orderResult.data);
    }

    return Response.json({ order, toolCalls, model });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "ILMU request failed" },
      { status: 502 },
    );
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

function scrubItem(item: ParsedOrder["items"][number]): ParsedOrder["items"][number] {
  const next = { ...item };
  next.item_standard_en = scrubText(next.item_standard_en);
  next.item_contractor_lang = scrubText(next.item_contractor_lang);
  next.item_supplier_lang = scrubText(next.item_supplier_lang);
  next.spec_size = scrubText(next.spec_size);
  if (next.usage_note !== null) next.usage_note = scrubText(next.usage_note);
  return next;
}

/**
 * The system prompt already forbids PII, but never trust the model with
 * privacy: regex-strip phone/IC/bank numbers from every free-text field
 * of the parsed order before it leaves the server.
 */
function stripPii(order: ParsedOrder): ParsedOrder {
  return {
    ...order,
    site_location: order.site_location === null ? null : scrubText(order.site_location),
    general_notes: order.general_notes.map(scrubText),
    items: order.items.map(scrubItem),
    whatsapp_supplier_msg: scrubText(order.whatsapp_supplier_msg),
  };
}
