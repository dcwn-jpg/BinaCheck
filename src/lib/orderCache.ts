// Zero-token demo presets and SSR-safe localStorage caching for parsed orders.

export interface OrderItem {
  item_standard_en: string;
  item_contractor_lang: string;
  item_supplier_lang: string;
  spec_size: string;
  quantity: number | null;
  unit: string;
  usage_note: string | null;
  ambiguity_warning: string | null;
}

export interface ParsedOrder {
  detected_languages: string[];
  site_location: string | null;
  order_date: string | null;
  general_notes: string[];
  items: OrderItem[];
  whatsapp_supplier_msg: string;
}

export interface SamplePreset {
  id: string;
  title: string;
  description: string;
  rawText: string;
  contractorLanguage: "English" | "Bahasa Melayu" | "Mandarin" | "Cantonese" | "Bengali";
  supplierLanguage: "Mandarin & English" | "Bahasa Melayu" | "English";
  order: ParsedOrder;
}

// ---------- FNV-1a hash (deterministic cache key) ----------

function fnv1a(input: string): string {
  // 32-bit FNV-1a, output as 8 hex chars
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    // 32-bit multiply via imul (Math.imul handles overflow correctly)
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function buildOrderCacheKey(
  rawText: string,
  contractorLang: string,
  supplierLang: string,
): string {
  return `${CACHE_PREFIX}${fnv1a(
    `${rawText.trim()}|${contractorLang}|${supplierLang}`,
  )}`;
}

// ---------- SSR-safe localStorage cache ----------

const CACHE_PREFIX = "binacheck_order_v2_";

export function getCachedOrder(key: string): ParsedOrder | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as ParsedOrder) : null;
  } catch {
    return null;
  }
}

function setCachedOrderValue(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Quota exceeded or disabled storage — cache is best-effort only
  }
}

export function setCachedOrder(key: string, order: ParsedOrder): void {
  setCachedOrderValue(key, JSON.stringify(order));
}

export function clearStaleV1Cache(): void {
  if (typeof window === "undefined") return;
  try {
    const stale: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith("binacheck_order_v1_")) stale.push(key);
    }
    stale.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // ignore
  }
}

export { CACHE_PREFIX };

// ---------- Deterministic WhatsApp message builder ----------

/** A ParsedOrder without the derived message itself. */
export type OrderCore = Omit<ParsedOrder, "whatsapp_supplier_msg">;

/**
 * One numbered item line: "N. <supplier name> (<spec>) — <qty> <unit>".
 * Compound specs split on commas; tokens the display name already
 * carries are dropped, and the suffix is omitted entirely when empty.
 */
export function formatOrderItemLine(item: OrderItem, idx: number): string {
  const displayName = item.item_supplier_lang.trim();
  const displayLower = displayName.toLowerCase();
  const specParts = item.spec_size
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part && !displayLower.includes(part.toLowerCase()));
  const specPart = specParts.length > 0 ? ` (${specParts.join(", ")})` : "";
  return `${idx + 1}. ${displayName}${specPart} — ${item.quantity ?? 0} ${item.unit}`;
}

/**
 * Build the supplier WhatsApp message directly from a ParsedOrder.
 * Layout: "Hi, order (untuk tapak) ..." header, numbered item lines,
 * general notes once at the bottom (an item's usage_note prints inline
 * only when not already covered by a general note — never duplicated),
 * then a clean "Thank you." close.
 * Header language: Bahasa Melayu only for BM suppliers; English wording
 * otherwise (including "Mandarin & English").
 */
export function formatWhatsappOrderMessage(
  order: OrderCore,
  supplierLang?: string,
): string {
  const isBmSupplier = supplierLang === undefined
    ? orderHeaderIsBm(order)
    : supplierLang.trim().toLowerCase() === "bahasa melayu";

  const lines: string[] = [];

  const site = order.site_location?.trim();
  const date = order.order_date?.trim();
  const headerParts: string[] = [];
  if (site) headerParts.push(isBmSupplier ? `tapak ${site}` : site);
  if (date) headerParts.push(date);
  if (headerParts.length > 0) {
    lines.push(`Hi, order ${isBmSupplier ? "untuk " : "for "}${headerParts.join(", ")}:`);
  }

  const generalNotes = order.general_notes
    .map((note) => note.trim())
    .filter(Boolean);

  order.items.forEach((item, idx) => {
    lines.push(formatOrderItemLine(item, idx));
    const usageNote = item.usage_note?.trim();
    if (usageNote && !isCoveredByGeneralNotes(usageNote, generalNotes)) {
      lines.push(`   (${usageNote})`);
    }
  });

  for (const note of generalNotes) {
    lines.push(note);
  }

  lines.push("Thank you.");
  return lines.join("\n");
}

/**
 * No-supplierLang fallback: treat Bahasa Melayu supplier wording as BM,
 * everything else as English. Uses BM give-aways in the site location,
 * order date, and item wording.
 */
function orderHeaderIsBm(order: OrderCore): boolean {
  const sample = [
    order.site_location ?? "",
    order.order_date ?? "",
    ...order.items.map((item) => item.item_supplier_lang),
  ].join(" ");
  return /\b(tapak|untuk|esok|pagi|batang|biji|beg|bag|lori|simen)\b/i.test(sample);
}

/**
 * True when the general notes already convey an item's usage note
 * (case-insensitive substring either way, ignoring punctuation).
 */
function isCoveredByGeneralNotes(usageNote: string, generalNotes: string[]): boolean {
  const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const usage = normalize(usageNote);
  if (!usage) return true;
  return generalNotes.some((note) => {
    const normalized = normalize(note);
    return normalized.includes(usage) || usage.includes(normalized);
  });
}

// ---------- Pre-verified sample presets (0 tokens) ----------

function buildPresetOrder(
  order: OrderCore,
  supplierLang: SamplePreset["supplierLanguage"],
): ParsedOrder {
  return { ...order, whatsapp_supplier_msg: formatWhatsappOrderMessage(order, supplierLang) };
}

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: "sample-1-rojak",
    title: "Sample 1: 5-Dialect Site Rojak",
    description: "BM · English · Mandarin · Cantonese · Bengali, with spec ambiguities",
    rawText:
      "Boss, Rahman kata 12mm rod 20 batang, 2 inci PVC elbow 10 biji, tambah simen 15 bag hantar tapak Puchong esok pagi",
    contractorLanguage: "Bahasa Melayu",
    supplierLanguage: "Bahasa Melayu",
    order: buildPresetOrder(
      {
        detected_languages: ["Bahasa Melayu", "English"],
        site_location: "Puchong",
        order_date: "esok pagi",
        general_notes: [
          "Hantar ke tapak Puchong esok pagi — confirm delivery slot dengan store sebelum hantar.",
        ],
        items: [
          {
            item_standard_en: "Rebar 12mm (deformed bar)",
            item_contractor_lang: "12mm rod 20 batang",
            item_supplier_lang: "Besi 12mm (rebar)",
            spec_size: "12mm dia",
            quantity: 20,
            unit: "batang",
            usage_note: null,
            ambiguity_warning: null,
          },
          {
            item_standard_en: "PVC Elbow 2-inch",
            item_contractor_lang: "2 inci PVC elbow 10 biji",
            item_supplier_lang: "PVC elbow",
            spec_size: "2 inch (DN50)",
            quantity: 10,
            unit: "biji",
            usage_note: null,
            ambiguity_warning: null,
          },
          {
            item_standard_en: "Cement 50kg bag",
            item_contractor_lang: "simen 15 bag",
            item_supplier_lang: "Simen",
            spec_size: "50kg",
            quantity: 15,
            unit: "bag",
            usage_note: null,
            ambiguity_warning: null,
          },
        ],
      },
      "Bahasa Melayu",
    ),
  },
  {
    id: "sample-2-pcc-equipment",
    title: "Sample 2: Structured Equipment & PCC Order",
    description: "Structured chisel + PCC order with exact equipment notes preserved",
    rawText: `Tip Kajang Order 30/11/26(Monday):
1. Pointed Chisel Hex 30X400mm - 3 Nos
2. Long Flat Chisel Hex 30X400mmX36mm(Width) - 2 Nos
3. Long Wide Flat Chisel 30X310mmX75mm(Width) - 2 Nos
4. PCC Cement 50KG (40bags/Plt) - 1 Plts
For Demolition Hammer 1600W EDH1630(30mm Hex Shank) Use.
Item No. 4 For Casting Capping Beam Use.`,
    contractorLanguage: "English",
    supplierLanguage: "English",
    order: buildPresetOrder(
      {
        detected_languages: ["English"],
        site_location: "Tip Kajang",
        order_date: "30/11/26 (Monday)",
        general_notes: [
          "All chisels are for Demolition Hammer 1600W EDH1630 (30mm Hex Shank) use — 30mm Hex Shank compatible only.",
          "Item No. 4 (PCC Cement) is for casting capping beam use — supply PCC only, NOT OPC.",
        ],
        items: [
          {
            item_standard_en: "Pointed Chisel Hex 30x400mm",
            item_contractor_lang: "Pointed Chisel Hex 30X400mm - 3 Nos",
            item_supplier_lang: "Pointed Chisel Hex",
            spec_size: "30X400mm",
            quantity: 3,
            unit: "Nos",
            usage_note: "For Demolition Hammer 1600W EDH1630 (30mm Hex Shank) use",
            ambiguity_warning: null,
          },
          {
            item_standard_en: "Long Flat Chisel Hex 30x400x36mm",
            item_contractor_lang: "Long Flat Chisel Hex 30X400mmX36mm(Width) - 2 Nos",
            item_supplier_lang: "Long Flat Chisel Hex",
            spec_size: "30X400mmX36mm(Width)",
            quantity: 2,
            unit: "Nos",
            usage_note: "For Demolition Hammer 1600W EDH1630 (30mm Hex Shank) use",
            ambiguity_warning: null,
          },
          {
            item_standard_en: "Long Wide Flat Chisel 30x310x75mm",
            item_contractor_lang: "Long Wide Flat Chisel 30X310mmX75mm(Width) - 2 Nos",
            item_supplier_lang: "Long Wide Flat Chisel",
            spec_size: "30X310mmX75mm(Width)",
            quantity: 2,
            unit: "Nos",
            usage_note: "For Demolition Hammer 1600W EDH1630 (30mm Hex Shank) use",
            ambiguity_warning: null,
          },
          {
            item_standard_en: "PCC Cement 50KG (40bags/Plt)",
            item_supplier_lang: "PCC Cement 50KG (NOT OPC)",
            item_contractor_lang: "PCC Cement 50KG (40bags/Plt) - 1 Plts",
            spec_size: "50KG, 40bags/Plt",
            quantity: 1,
            unit: "Plts",
            usage_note: "For casting capping beam use",
            ambiguity_warning: null,
          },
        ],
      },
      "English",
    ),
  },
];
