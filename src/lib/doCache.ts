// Zero-token sample DO preset and SSR-safe localStorage caching for
// Excel-vs-paper reconciliation results (Tab 2).
import type { ReconcileDoResponse } from "./schemas";

export type DoCheckSource = "preset" | "cached" | "live";

export interface SampleDoPreset {
  id: string;
  title: string;
  description: string;
  // CSV rows planted into the Excel dropzone (converted to a real .xlsx
  // File client-side so the demo exercises the actual upload path).
  excelCsv: string;
  excelFileName: string;
  // Simulated Paper Delivery Order line items delivered at Tip Kajang.
  paperLines: string[];
  result: ReconcileDoResponse;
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

/**
 * Cache key for a repeat DO check: the Excel file bytes, the paper DO
 * photo data URL, and the supplier language. Uploading the exact same
 * pair again is a zero-token cache hit.
 */
export function buildDoCacheKey(
  excelBytes: ArrayBuffer,
  paperDoBase64: string,
  supplierLang: string,
): string {
  const bytes = new Uint8Array(excelBytes);
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  const excelHash = (hash >>> 0).toString(16).padStart(8, "0");
  return `${CACHE_PREFIX}${excelHash}_${fnv1a(paperDoBase64)}_${fnv1a(supplierLang)}`;
}

// ---------- SSR-safe localStorage cache ----------

const CACHE_PREFIX = "binacheck_do_v1_";

export function getCachedReconciliation(key: string): ReconcileDoResponse | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as ReconcileDoResponse) : null;
  } catch {
    return null;
  }
}

export function setCachedReconciliation(key: string, result: ReconcileDoResponse): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(result));
  } catch {
    // Quota exceeded or disabled storage — cache is best-effort only
  }
}

export { CACHE_PREFIX };

// ---------- Pre-verified sample preset (0 tokens) ----------
//
// Real-world Tip Kajang delivery discrepancy: the Excel PO ordered
// PCC Cement + Hex-shank chisels, the paper DO delivered OPC Cement
// (wrong grade) at a short count and SDS-Max chisels (wrong shank),
// while the flat chisels arrived exactly as ordered.

export const SAMPLE_DO_PRESET: SampleDoPreset = {
  id: "sample-do-tip-kajang-mismatch",
  title: "Load Sample DO Mismatch (0 Tokens)",
  description: "Tip Kajang: short PCC cement (OPC delivered) + wrong chisel shank",
  excelFileName: "TipKajang_PO.xlsx",
  excelCsv: [
    "PO Number,Supplier,Item Code,Description,Quantity,Unit,Unit Price,DO Number,Delivery Date",
    "PO-2026-1141,Tip Kajang Hardware Supply,CEM-PCC50,PCC Cement 50KG,40,bags,17.50,DO-2026-3388,02/12/2026",
    "PO-2026-1142,Tip Kajang Hardware Supply,CHI-P30X400,Pointed Chisel Hex 30X400mm,3,Nos,45.00,DO-2026-3388,02/12/2026",
    "PO-2026-1143,Tip Kajang Hardware Supply,CHI-LF30X400,Long Flat Chisel Hex 30X400mmX36mm(Width),2,Nos,52.00,DO-2026-3388,02/12/2026",
  ].join("\n"),
  paperLines: [
    "DO-2026-3388 — delivered 02/12/2026 at Tip Kajang",
    "1. OPC Cement 50KG — 35 bags",
    "2. Pointed Chisel SDS-Max 30X400mm — 3 Nos",
    "3. Long Flat Chisel Hex 30X400mmX36mm(Width) — 2 Nos",
  ],
  result: {
    summary:
      "3 items checked against the paper DO: 1 delivered exactly as ordered, but the cement arrived 5 bags short AND as OPC instead of the ordered PCC, and the pointed chisels came with an SDS-Max shank instead of the ordered 30mm Hex — wrong shank for the EDH1630 demolition hammer.",
    matched_items: [
      { item: "Long Flat Chisel Hex 30X400mmX36mm(Width)", qty: "2 Nos" },
    ],
    discrepancies: [
      {
        item: "PCC Cement 50KG",
        excel_spec_qty: "40 bags PCC Cement 50KG",
        paper_spec_qty: "35 bags OPC Cement 50KG",
        issue_type: "SHORT_DELIVERY",
        note: "Only 35 of 40 bags delivered — 5 bags short on the paper DO.",
      },
      {
        item: "PCC Cement 50KG",
        excel_spec_qty: "PCC Cement 50KG (ordered grade: PCC)",
        paper_spec_qty: "OPC Cement 50KG (delivered grade: OPC)",
        issue_type: "WRONG_SPEC",
        note: "Ordered PCC, NOT OPC — the paper DO shows OPC was delivered. This cement is for casting the capping beam; do not accept the substitution.",
      },
      {
        item: "Pointed Chisel Hex 30X400mm",
        excel_spec_qty: "3 Nos Pointed Chisel Hex 30X400mm (30mm Hex shank)",
        paper_spec_qty: "3 Nos Pointed Chisel SDS-Max 30X400mm (SDS-Max shank)",
        issue_type: "WRONG_SPEC",
        note: "Ordered the 30mm Hex shank version for Demolition Hammer 1600W EDH1630 — SDS-Max shank will not fit. Quantity is correct but the variant is wrong.",
      },
    ],
    dispute_whatsapp_msg:
      "Hi, DO-2026-3388 for Tip Kajang, 02/12/2026 — 3 issues with the delivery:\n1. PCC Cement 50KG — ordered 40 bags, only 35 delivered (5 bags short).\n2. Cement grade — ordered PCC (NOT OPC), but OPC was delivered. Please arrange the correct PCC cement and collect/credit the OPC.\n3. Pointed Chisel — ordered Hex 30X400mm (30mm Hex shank) but received SDS-Max shank, which does not fit our demolition hammer. Please replace with the correct Hex shank version.\nPlease advise on the replacement and credit note. Thank you.",
  },
};
