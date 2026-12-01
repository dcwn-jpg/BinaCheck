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

/**
 * Build the supplier WhatsApp message directly from a ParsedOrder.
 * Structure: header line (site + date), numbered item lines with usage
 * notes indented underneath, general notes, then a clean "Thank you." close.
 * Language-agnostic: item wording comes from item_supplier_lang as-is.
 */
export function formatWhatsappOrderMessage(order: ParsedOrder): string {
  const lines: string[] = [];

  const site = order.site_location?.trim();
  const date = order.order_date?.trim();
  const headerParts: string[] = [];
  if (site) headerParts.push(`tapak ${site}`);
  if (date) headerParts.push(date);
  if (headerParts.length > 0) {
    lines.push(`Order untuk ${headerParts.join(", ")}:`);
  }

  order.items.forEach((item, idx) => {
    lines.push(`${idx + 1}. ${item.item_supplier_lang} - ${item.quantity ?? 0} ${item.unit}`);
    if (item.usage_note) {
      lines.push(`   (${item.usage_note})`);
    }
  });

  for (const note of order.general_notes) {
    if (note.trim()) lines.push(note.trim());
  }

  lines.push("Thank you.");
  return lines.join("\n");
}

// ---------- Pre-verified sample presets (0 tokens) ----------

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: "sample-1-rojak",
    title: "Sample 1: 5-Dialect Site Rojak",
    description: "BM · English · Mandarin · Cantonese · Bengali, with spec ambiguities",
    rawText:
      "Boss, Rahman kata 12mm rod 20 batang, 2 inci PVC elbow 10 biji, tambah simen 15 bag hantar tapak Puchong esok pagi",
    contractorLanguage: "Bahasa Melayu",
    supplierLanguage: "Bahasa Melayu",
    order: {
      detected_languages: ["Bahasa Melayu", "English"],
      site_location: "Tapak Puchong",
      order_date: "esok pagi",
      general_notes: [
        "Hantar ke tapak Puchong esok pagi — confirm delivery slot dengan store sebelum hantar.",
      ],
      items: [
        {
          item_standard_en: "Rebar 12mm (deformed bar)",
          item_contractor_lang: "12mm rod 20 batang",
          item_supplier_lang: "Besi 12mm (rebar) 20 batang",
          spec_size: "12mm dia",
          quantity: 20,
          unit: "batang",
          usage_note: null,
          ambiguity_warning: null,
        },
        {
          item_standard_en: "PVC Elbow 2-inch",
          item_contractor_lang: "2 inci PVC elbow 10 biji",
          item_supplier_lang: "PVC elbow 2 inci x 10 biji",
          spec_size: "2 inch (DN50)",
          quantity: 10,
          unit: "biji",
          usage_note: null,
          ambiguity_warning: null,
        },
        {
          item_standard_en: "Cement 50kg bag",
          item_contractor_lang: "simen 15 bag",
          item_supplier_lang: "Simen 50kg x 15 beg",
          spec_size: "50kg",
          quantity: 15,
          unit: "bag",
          usage_note: null,
          ambiguity_warning: null,
        },
      ],
      whatsapp_supplier_msg: `Assalamualaikum, nak order bahan untuk tapak Puchong, hantar esok pagi:

1. Besi 12mm (rebar) — 20 batang
2. PVC elbow 2 inci — 10 biji
3. Simen 50kg — 15 bag

TQ.`,
    },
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
    order: {
      detected_languages: ["English"],
      site_location: "Tip Kajang",
      order_date: "30/11/26 (Monday)",
      general_notes: [
        "For Demolition Hammer 1600W EDH1630 (30mm Hex Shank) use — all chisels must be 30mm Hex Shank compatible.",
        "Item No. 4 (PCC Cement 50KG) is for casting capping beam use.",
      ],
      items: [
        {
          item_standard_en: "Pointed Chisel Hex 30x400mm",
          item_contractor_lang: "Pointed Chisel Hex 30X400mm - 3 Nos",
          item_supplier_lang: "Pointed Chisel Hex Shank 30mm x 400mm (EDH1630)",
          spec_size: "30X400mm",
          quantity: 3,
          unit: "Nos",
          usage_note: "For Demolition Hammer 1600W EDH1630 (30mm Hex Shank) use",
          ambiguity_warning: null,
        },
        {
          item_standard_en: "Long Flat Chisel Hex 30x400x36mm",
          item_contractor_lang: "Long Flat Chisel Hex 30X400mmX36mm(Width) - 2 Nos",
          item_supplier_lang: "Flat Chisel Hex Shank 30mm x 400mm x 36mm width (EDH1630)",
          spec_size: "30X400mmX36mm(Width)",
          quantity: 2,
          unit: "Nos",
          usage_note: "For Demolition Hammer 1600W EDH1630 (30mm Hex Shank) use",
          ambiguity_warning: null,
        },
        {
          item_standard_en: "Long Wide Flat Chisel 30x310x75mm",
          item_contractor_lang: "Long Wide Flat Chisel 30X310mmX75mm(Width) - 2 Nos",
          item_supplier_lang: "Wide Flat Chisel Hex Shank 30mm x 310mm x 75mm width (EDH1630)",
          spec_size: "30X310mmX75mm(Width)",
          quantity: 2,
          unit: "Nos",
          usage_note: "For Demolition Hammer 1600W EDH1630 (30mm Hex Shank) use",
          ambiguity_warning: null,
        },
        {
          item_standard_en: "PCC Cement 50KG (40bags/Plt)",
          item_supplier_lang: "PCC Cement 50KG — 40 bags per pallet (PCC, NOT OPC)",
          item_contractor_lang: "PCC Cement 50KG (40bags/Plt) - 1 Plts",
          spec_size: "50KG, 40bags/Plt",
          quantity: 1,
          unit: "Plts",
          usage_note: "Item No. 4 for casting capping beam use",
          ambiguity_warning: null,
        },
      ],
      whatsapp_supplier_msg: `Hi, order for Tip Kajang, 30/11/26 (Monday):

1. Pointed Chisel Hex 30X400mm — 3 Nos
2. Long Flat Chisel Hex 30X400mmX36mm(Width) — 2 Nos
3. Long Wide Flat Chisel 30X310mmX75mm(Width) — 2 Nos
4. PCC Cement 50KG (40bags/Plt) — 1 Plts

All chisels for Demolition Hammer 1600W EDH1630 (30mm Hex Shank) use.
Item No. 4 PCC Cement for casting capping beam use. Kindly supply PCC Cement only (NOT OPC).

Thank you.`,
    },
  },
];
