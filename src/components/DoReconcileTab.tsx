"use client";

import { useRef, useState } from "react";
import {
  SAMPLE_DO_PRESET,
  buildDoCacheKey,
  getCachedReconciliation,
  setCachedReconciliation,
  type DoCheckSource,
} from "@/lib/doCache";
import { compressImageToDataUrl } from "@/lib/imageCompress";
import type { ReconcileDoResponse } from "@/lib/schemas";

const SUPPLIER_LANGUAGES = ["Mandarin & English", "Bahasa Melayu", "English"] as const;

const ISSUE_TYPE_STYLES: Record<string, { label: string; className: string }> = {
  SHORT_DELIVERY: {
    label: "SHORT DELIVERY",
    className: "bg-red-600 text-white",
  },
  WRONG_SPEC: {
    label: "WRONG SPEC",
    className: "bg-red-600 text-white",
  },
  EXTRA_ITEM: {
    label: "EXTRA ITEM",
    className: "bg-amber-500 text-amber-950",
  },
  PRICE_DIFF: {
    label: "PRICE DIFF",
    className: "bg-amber-500 text-amber-950",
  },
};

/** Amber for issues a supplier can resolve with a credit note; red when
 *  the delivered material itself is wrong (short or wrong spec). */
function issueSeverity(issueType: string): "red" | "amber" {
  return issueType === "EXTRA_ITEM" || issueType === "PRICE_DIFF" ? "amber" : "red";
}

export default function DoReconcileTab() {
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [paperDoBase64, setPaperDoBase64] = useState<string | null>(null);
  const [supplierLang, setSupplierLang] =
    useState<(typeof SUPPLIER_LANGUAGES)[number]>("English");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ReconcileDoResponse | null>(null);
  const [source, setSource] = useState<DoCheckSource | null>(null);
  const [strippedColumns, setStrippedColumns] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const excelInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  // Excel bytes snapshot for the cache key — kept identical across
  // re-renders so repeat checks hit the zero-token cache.
  const excelBytesRef = useRef<ArrayBuffer | null>(null);

  function clearResult() {
    setResult(null);
    setSource(null);
    setStrippedColumns([]);
  }

  function handleExcelFile(file: File) {
    const name = file.name.toLowerCase();
    if (!name.endsWith(".xlsx") && !name.endsWith(".xls") && !name.endsWith(".csv")) {
      setError("Only .xlsx, .xls, or .csv Excel PO files are accepted.");
      return;
    }
    setError(null);
    clearResult();
    setExcelFile(file);
    void file.arrayBuffer().then((buffer) => {
      excelBytesRef.current = buffer;
    });
  }

  async function handlePhotoFile(file: File) {
    setError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      if (!dataUrl) {
        setError("Could not read that image file.");
        return;
      }
      clearResult();
      setPaperDoBase64(dataUrl);
    } catch {
      setError("Could not read that image file.");
    }
  }

  /**
   * Zero-token demo: plant the preset's CSV as a real .xlsx File (built
   * client-side with SheetJS so the actual upload path is exercised) and
   * render its pre-verified reconciliation result — no API call, works
   * offline. The Paper DO "photo" is represented by the preset's paper
   * lines; no image upload needed.
   */
  async function loadSamplePreset() {
    setError(null);
    const XLSX = await import("xlsx");
    const workbook = XLSX.read(SAMPLE_DO_PRESET.excelCsv, { type: "string" });
    const out = XLSX.write(workbook, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
    const file = new File([out], SAMPLE_DO_PRESET.excelFileName, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    setExcelFile(file);
    excelBytesRef.current = out;
    setPaperDoBase64(null);
    setResult(SAMPLE_DO_PRESET.result);
    setSource("preset");
    setStrippedColumns([]);
  }

  async function compare() {
    if (!excelFile) {
      setError("Upload the Excel PO (.xlsx/.xls/.csv) first.");
      return;
    }
    if (!paperDoBase64) {
      setError("Upload a photo of the Paper Delivery Order first.");
      return;
    }
    if (!excelBytesRef.current) {
      setError("Still reading the Excel file — try again in a moment.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      // Zero-token cache hit for an exact repeat check (same Excel bytes,
      // same paper photo, same supplier language).
      const cacheKey = buildDoCacheKey(excelBytesRef.current, paperDoBase64, supplierLang);
      const cached = getCachedReconciliation(cacheKey);
      if (cached) {
        setResult(cached);
        setSource("cached");
        return;
      }

      const form = new FormData();
      form.append("excel", excelFile);
      form.append("paperDoBase64", paperDoBase64);
      form.append("supplierLang", supplierLang);
      const res = await fetch("/api/reconcile-do", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? `Request failed (${res.status})`);
        clearResult();
        return;
      }
      setResult(data.result as ReconcileDoResponse);
      setSource("live");
      setStrippedColumns((data.strippedColumns ?? []) as string[]);
      setCachedReconciliation(cacheKey, data.result as ReconcileDoResponse);
    } catch {
      setError("Network error — is the dev server running?");
    } finally {
      setLoading(false);
    }
  }

  const whatsappUrl = result?.dispute_whatsapp_msg.trim()
    ? `https://wa.me/?text=${encodeURIComponent(result.dispute_whatsapp_msg)}`
    : null;

  return (
    <section aria-label="Excel vs paper DO check">
      {/* ---------- Zero-token preset bar ---------- */}
      <div className="mb-4">
        <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500 mb-1.5">
          ⚡ Instant Demo Preset (0 Tokens Used)
        </p>
        <button
          type="button"
          onClick={() => void loadSamplePreset()}
          className="w-full px-3 py-2.5 rounded-xl bg-white border-2 border-amber-500 text-left shadow active:translate-y-px"
        >
          <span className="block text-xs font-extrabold text-slate-900">
            {SAMPLE_DO_PRESET.title}
          </span>
          <span className="block text-[11px] text-slate-500 mt-0.5">
            {SAMPLE_DO_PRESET.description}
          </span>
        </button>
      </div>

      {/* ---------- Excel PO dropzone ---------- */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const file = e.dataTransfer.files?.[0];
          if (file) handleExcelFile(file);
        }}
        className={`mb-4 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
          isDragging ? "border-amber-500 bg-amber-50" : "border-slate-300 bg-white"
        }`}
      >
        <p className="text-2xl leading-none mb-1" aria-hidden>📊</p>
        <p className="text-sm font-bold text-slate-900">Excel PO (.xlsx / .xls / .csv)</p>
        <p className="text-[11px] text-slate-500 mt-0.5 mb-2">
          Drag & drop, or tap to browse — parsed server-side, PII columns stripped before AI
        </p>
        <input
          ref={excelInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleExcelFile(file);
            if (excelInputRef.current) excelInputRef.current.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => excelInputRef.current?.click()}
          className="px-4 py-2.5 rounded-xl bg-slate-900 text-white font-bold text-sm shadow active:translate-y-px"
        >
          Choose Excel File
        </button>
        {excelFile && (
          <p className="mt-2 text-xs font-bold text-emerald-700" role="status">
            ✓ {excelFile.name} ({(excelFile.size / 1024).toFixed(0)} KB)
          </p>
        )}
      </div>

      {/* ---------- Paper DO photo upload ---------- */}
      <div className="mb-4">
        <p className="text-sm font-bold mb-1">Paper DO photo</p>
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handlePhotoFile(file);
            if (photoInputRef.current) photoInputRef.current.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => photoInputRef.current?.click()}
          className="w-full px-4 py-3 rounded-xl bg-white text-slate-900 font-bold text-sm border-2 border-slate-400 shadow active:translate-y-px"
        >
          📷 Photograph / Upload Paper DO
        </button>
        {paperDoBase64 && (
          <div className="mt-2 flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={paperDoBase64}
              alt="Paper DO preview"
              className="w-14 h-14 object-cover rounded-lg border-2 border-slate-400"
            />
            <button
              type="button"
              onClick={() => setPaperDoBase64(null)}
              className="text-xs font-bold text-red-700 underline"
            >
              Remove
            </button>
          </div>
        )}
        {source === "preset" && !paperDoBase64 && (
          <p className="mt-2 text-[11px] font-semibold text-slate-500">
            Preset simulates the Paper DO contents — no photo needed.
          </p>
        )}
      </div>

      {/* ---------- Supplier language ---------- */}
      <div className="mb-4">
        <label htmlFor="do-supplier-lang" className="block text-sm font-bold mb-1">
          Supplier Language (for the dispute message)
        </label>
        <select
          id="do-supplier-lang"
          value={supplierLang}
          onChange={(e) =>
            setSupplierLang(e.target.value as (typeof SUPPLIER_LANGUAGES)[number])
          }
          className="w-full p-2.5 rounded-xl border-2 border-slate-300 bg-white text-sm font-semibold focus:border-amber-500 focus:outline-none"
        >
          {SUPPLIER_LANGUAGES.map((lang) => (
            <option key={lang} value={lang}>{lang}</option>
          ))}
        </select>
      </div>

      <button
        type="button"
        onClick={() => void compare()}
        disabled={loading}
        className="w-full px-4 py-3.5 rounded-xl bg-slate-900 text-white font-extrabold text-sm shadow active:translate-y-px disabled:opacity-50"
      >
        {loading ? "⏳ Comparing Excel vs Paper DO…" : "🔍 Compare Delivery Order"}
      </button>

      {error && (
        <div
          role="alert"
          className="mt-4 p-3 rounded-xl bg-red-100 border-2 border-red-500 text-red-800 text-sm font-semibold"
        >
          ⚠️ {error}
        </div>
      )}

      {/* ---------- Reconciliation results ---------- */}
      {result && (
        <div className="mt-6 rounded-2xl bg-white border-2 border-slate-300 shadow-lg overflow-hidden">
          <div className="bg-slate-900 text-white px-4 py-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-sm font-extrabold">DO Check Result</h2>
              <SourceBadge source={source} />
            </div>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">{result.summary}</p>
            <div className="flex gap-2 mt-2">
              <span className="text-[11px] font-black text-red-100 bg-red-700 rounded-full px-2.5 py-1">
                {result.discrepancies.filter((d) => issueSeverity(d.issue_type) === "red").length} red
              </span>
              <span className="text-[11px] font-black text-amber-950 bg-amber-400 rounded-full px-2.5 py-1">
                {result.discrepancies.filter((d) => issueSeverity(d.issue_type) === "amber").length} amber
              </span>
              <span className="text-[11px] font-black text-emerald-900 bg-emerald-400 rounded-full px-2.5 py-1">
                {result.matched_items.length} matched
              </span>
            </div>
          </div>

          <div className="p-4 space-y-3">
            {strippedColumns.length > 0 && (
              <p className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border-2 border-emerald-200 rounded-xl px-3 py-2">
                🔒 PII columns stripped before the AI saw the data: {strippedColumns.join(", ")}
              </p>
            )}

            {result.discrepancies.map((d, i) => {
              const severity = issueSeverity(d.issue_type);
              const style = ISSUE_TYPE_STYLES[d.issue_type] ?? {
                label: d.issue_type,
                className: "bg-amber-500 text-amber-950",
              };
              return (
                <div
                  key={`${d.item}-${d.issue_type}-${i}`}
                  className={`rounded-xl border-2 overflow-hidden ${
                    severity === "red"
                      ? "border-red-500 bg-red-50"
                      : "border-amber-500 bg-amber-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 px-3 py-2">
                    <span className={`text-[11px] font-black rounded-full px-2.5 py-1 whitespace-nowrap ${style.className}`}>
                      {style.label}
                    </span>
                    <p className="text-sm font-extrabold text-slate-900 leading-tight text-right">
                      {d.item}
                    </p>
                  </div>
                  <div className="px-3 pb-2 space-y-1.5">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-lg bg-white border border-slate-200 px-2 py-1.5">
                        <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">
                          Excel PO
                        </p>
                        <p className="text-xs font-bold text-slate-900 font-mono leading-snug">
                          {d.excel_spec_qty ?? "—"}
                        </p>
                      </div>
                      <div className="rounded-lg bg-white border border-slate-200 px-2 py-1.5">
                        <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">
                          Paper DO
                        </p>
                        <p className="text-xs font-bold text-slate-900 font-mono leading-snug">
                          {d.paper_spec_qty ?? "—"}
                        </p>
                      </div>
                    </div>
                    <p className="text-xs text-slate-700 font-semibold leading-snug">{d.note}</p>
                  </div>
                </div>
              );
            })}

            {result.matched_items.map((m, i) => (
              <div
                key={`${m.item}-${i}`}
                className="rounded-xl border-2 border-emerald-500 bg-emerald-50 px-3 py-2 flex items-center justify-between gap-2"
              >
                <p className="text-sm font-bold text-emerald-900 leading-tight">
                  ✓ {m.item}
                </p>
                <span className="text-xs font-black text-emerald-800 bg-emerald-200 rounded-full px-2 py-0.5 whitespace-nowrap">
                  {m.qty}
                </span>
              </div>
            ))}

            {result.discrepancies.length === 0 && result.matched_items.length > 0 && (
              <p className="text-sm font-bold text-emerald-800">
                ✓ Everything on the Paper DO matches the Excel PO.
              </p>
            )}

            {/* ---------- Dispute WhatsApp message ---------- */}
            <div>
              <label htmlFor="dispute-wa" className="block text-sm font-bold mb-1">
                Dispute message to supplier ({supplierLang})
              </label>
              <textarea
                id="dispute-wa"
                value={result.dispute_whatsapp_msg}
                readOnly
                rows={6}
                className="w-full p-3 rounded-xl border-2 border-slate-300 bg-white text-sm font-mono leading-relaxed"
              />
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 block w-full text-center px-4 py-3.5 rounded-xl bg-green-600 text-white font-extrabold text-sm shadow active:translate-y-px"
                >
                  📲 Send Dispute via WhatsApp (1 tap)
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function SourceBadge({ source }: { source: DoCheckSource | null }) {
  if (!source) return null;
  if (source === "preset") {
    return (
      <span className="text-[11px] font-black text-emerald-900 bg-emerald-400 rounded-full px-2.5 py-1">
        Preset (RM0.00)
      </span>
    );
  }
  if (source === "cached") {
    return (
      <span className="text-[11px] font-black text-sky-900 bg-sky-300 rounded-full px-2.5 py-1">
        Cached (RM0.00)
      </span>
    );
  }
  return (
    <span className="text-[11px] font-black text-slate-900 bg-amber-400 rounded-full px-2.5 py-1">
      Live ILMU Vision API
    </span>
  );
}
