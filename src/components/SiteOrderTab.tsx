"use client";

import { useEffect, useRef, useState } from "react";
import type { ParsedOrderItem } from "@/lib/schemas";
import {
  SAMPLE_PRESETS,
  buildOrderCacheKey,
  clearStaleV1Cache,
  formatWhatsappOrderMessage,
  getCachedOrder,
  setCachedOrder,
  type ParsedOrder,
  type SamplePreset,
} from "@/lib/orderCache";

const CONTRACTOR_LANGUAGES = ["English", "Bahasa Melayu", "Mandarin", "Cantonese", "Bengali"] as const;
const SUPPLIER_LANGUAGES = ["Mandarin & English", "Bahasa Melayu", "English"] as const;

// Zero-token demo transcript of a typical Malaysian site voice note.
const SAMPLE_VOICE_NOTE =
  "Bos, tolong order besi Y12 dua puluh batang dengan simen lima belas beg hantar site Puchong pagi esok";

type OrderSource = "preset" | "cached" | "live";

interface ToolCallInfo {
  id: string;
  name: string;
  arguments: string;
}

interface EditableItem extends ParsedOrderItem {
  id: string;
}

export default function SiteOrderTab() {
  const [contractorLanguage, setContractorLanguage] =
    useState<(typeof CONTRACTOR_LANGUAGES)[number]>("Bahasa Melayu");
  const [supplierLanguage, setSupplierLanguage] =
    useState<(typeof SUPPLIER_LANGUAGES)[number]>("Bahasa Melayu");
  const [text, setText] = useState("");
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string>("image/jpeg");
  const [bypassCache, setBypassCache] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<ParsedOrder | null>(null);
  const [source, setSource] = useState<OrderSource | null>(null);
  const [siteLocation, setSiteLocation] = useState("");
  const [orderDate, setOrderDate] = useState("");
  const [generalNotes, setGeneralNotes] = useState<string[]>([]);
  const [items, setItems] = useState<EditableItem[]>([]);
  const [toolCalls, setToolCalls] = useState<ToolCallInfo[]>([]);
  const [whatsappMsg, setWhatsappMsg] = useState("");
  const [isMsgEdited, setIsMsgEdited] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [recording, setRecording] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const voiceFileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // Sweep away pre-v2 cached orders once, on first client mount.
  useEffect(() => {
    clearStaleV1Cache();
  }, []);

  function clearResult() {
    setOrder(null);
    setSource(null);
    setSiteLocation("");
    setOrderDate("");
    setGeneralNotes([]);
    setItems([]);
    setToolCalls([]);
    setWhatsappMsg("");
    setIsMsgEdited(false);
  }

  function loadSample() {
    setText(SAMPLE_PRESETS[0].rawText);
    setContractorLanguage(SAMPLE_PRESETS[0].contractorLanguage);
    setSupplierLanguage(SAMPLE_PRESETS[0].supplierLanguage);
    setImageBase64(null);
    setError(null);
    clearResult();
  }

  function applyOrder(orderData: ParsedOrder, orderSource: OrderSource, toolCallList: ToolCallInfo[] = []) {
    setOrder(orderData);
    setSource(orderSource);
    setSiteLocation(orderData.site_location ?? "");
    setOrderDate(orderData.order_date ?? "");
    setGeneralNotes(orderData.general_notes ?? []);
    setItems(
      (orderData.items ?? []).map((item, i) => ({ ...item, id: `item-${i}` })),
    );
    setToolCalls(toolCallList);
    setWhatsappMsg(orderData.whatsapp_supplier_msg ?? "");
    setIsMsgEdited(false);
  }

  function applyPreset(preset: SamplePreset) {
    setText(preset.rawText);
    setContractorLanguage(preset.contractorLanguage);
    setSupplierLanguage(preset.supplierLanguage);
    setImageBase64(null);
    setError(null);
    applyOrder(preset.order, "preset");
  }

  function handleImage(file: File) {
    compressImage(file)
      .then((result) => {
        if (result) {
          setImageMimeType(result.mimeType);
          setImageBase64(result.base64);
        }
      })
      .catch(() => {
        // Unreadable/unsupported image — keep the form as-is.
        setError("Could not read that image file.");
      });
  }

  /**
   * Send an audio file to /api/transcribe and drop the transcript into the
   * editable textarea ONLY — the human reviews and submits manually; audio
   * never auto-triggers /api/parse-order.
   */
  async function transcribeAudio(file: File) {
    setTranscribing(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/transcribe", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? `Transcription failed (${res.status})`);
        return;
      }
      if (typeof data.text !== "string" || !data.text.trim()) {
        setError("Transcription returned no text — try recording again.");
        return;
      }
      setText((prev) => (prev.trim() ? `${prev.trim()}\n${data.text.trim()}` : data.text.trim()));
    } catch {
      setError("Could not transcribe — is the dev server running?");
    } finally {
      setTranscribing(false);
    }
  }

  function handleVoiceFile(file: File) {
    void transcribeAudio(file);
  }

  async function toggleRecording() {
    if (recording) {
      mediaRecorderRef.current?.stop();
      return;
    }
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Mic recording is not supported in this browser.");
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordedChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        const blob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (blob.size === 0) return;
        void transcribeAudio(new File([blob], "voice-note.webm", { type: blob.type }));
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError("Mic permission denied or unavailable.");
    }
  }

  function findPreset(): SamplePreset | undefined {
    const trimmed = text.trim();
    return SAMPLE_PRESETS.find(
      (preset) => preset.rawText.trim() === trimmed
        && preset.contractorLanguage === contractorLanguage
        && preset.supplierLanguage === supplierLanguage,
    );
  }

  async function submit(forceLive = false) {
    if (!text.trim() && !imageBase64) {
      setError("Paste a WhatsApp message or attach a photo first.");
      return;
    }
    setError(null);

    // Images always go live (and are never preset/cache candidates).
    if (!imageBase64 && !forceLive && !bypassCache) {
      // 1. Exact-match pre-verified preset — zero tokens, works offline.
      const preset = findPreset();
      if (preset) {
        applyPreset(preset);
        return;
      }
      // 2. localStorage cache — zero tokens for repeated requests.
      const cacheKey = buildOrderCacheKey(text, contractorLanguage, supplierLanguage);
      const cached = getCachedOrder(cacheKey);
      if (cached) {
        applyOrder(cached, "cached");
        return;
      }
    }

    // 3. Live ILMU API call.
    setLoading(true);
    try {
      const res = await fetch("/api/parse-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: text.trim() || undefined,
          imageBase64: imageBase64 ?? undefined,
          imageMimeType: imageBase64 ? imageMimeType : undefined,
          contractorLanguage,
          supplierLanguage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? `Request failed (${res.status})`);
        clearResult();
      } else if (data.order) {
        applyOrder(data.order, "live", data.toolCalls ?? []);
        if (!imageBase64) {
          const cacheKey = buildOrderCacheKey(text, contractorLanguage, supplierLanguage);
          setCachedOrder(cacheKey, data.order);
        }
      } else {
        // Tool-call-only response: keep form, surface the critical flags.
        setOrder(null);
        setSource(null);
        setSiteLocation("");
        setOrderDate("");
        setGeneralNotes([]);
        setItems([]);
        setToolCalls(data.toolCalls ?? []);
        setWhatsappMsg("");
      }
    } catch {
      setError("Network error — is the dev server running?");
    } finally {
      setLoading(false);
    }
  }

  function updateItem(id: string, patch: Partial<EditableItem>) {
    setItems((prev) => {
      const next = prev.map((it) => (it.id === id ? { ...it, ...patch } : it));
      if (
        patch.quantity !== undefined
        || patch.unit !== undefined
        || patch.spec_size !== undefined
      ) {
        setWhatsappMsg((msg) => syncQuantitiesInMessage(msg, next, isMsgEdited, order, supplierLanguage));
      }
      return next;
    });
  }

  const hasWarnings =
    items.some((item) => item.ambiguity_warning) || toolCalls.length > 0;

  /**
   * Client-side Excel PO export (SheetJS, 0 tokens): metadata rows followed
   * by a table of the reviewed items, reflecting any inline edits.
   */
  async function downloadExcelPo() {
    const XLSX = await import("xlsx");
    const rows: (string | number)[][] = [
      ["Site Location", siteLocation || "Not stated"],
      ["Order Date", orderDate || "Not stated"],
      ["General Notes", generalNotes.join(" ; ") || "—"],
      [],
      ["No.", "Standard Spec (EN)", "Supplier Description", "Spec / Size", "Quantity", "Unit", "Usage Note"],
    ];
    items.forEach((item, i) => {
      rows.push([
        i + 1,
        item.item_standard_en,
        item.item_supplier_lang,
        item.spec_size,
        item.quantity ?? "",
        item.unit,
        item.usage_note ?? "",
      ]);
    });
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet["!cols"] = [
      { wch: 5 }, { wch: 32 }, { wch: 32 }, { wch: 16 }, { wch: 10 }, { wch: 10 }, { wch: 28 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "PO");
    XLSX.writeFile(workbook, `PO_${slugify(siteLocation || "site")}_${orderDate || new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  const whatsappUrl = whatsappMsg.trim()
    ? `https://wa.me/?text=${encodeURIComponent(whatsappMsg)}`
    : null;

  return (
    <section aria-label="Site request to order">
      {/* ---------- Zero-token presets bar ---------- */}
      <div className="mb-4">
        <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500 mb-1.5">
          ⚡ Instant Demo Presets (0 Tokens Used)
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {SAMPLE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              className="px-3 py-2.5 rounded-xl bg-white border-2 border-amber-500 text-left shadow active:translate-y-px"
            >
              <span className="block text-xs font-extrabold text-slate-900">
                {preset.title}
              </span>
              <span className="block text-[11px] text-slate-500 mt-0.5">
                {preset.description}
              </span>
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={loadSample}
        className="w-full mb-4 px-4 py-3 rounded-xl bg-amber-400 text-slate-900 font-extrabold text-sm shadow active:translate-y-px border-2 border-amber-600"
      >
        📋 Load Sample Site Data
      </button>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        <div>
          <label htmlFor="contractor-lang" className="block text-sm font-bold mb-1">
            Contractor Language
          </label>
          <select
            id="contractor-lang"
            value={contractorLanguage}
            onChange={(e) =>
              setContractorLanguage(e.target.value as (typeof CONTRACTOR_LANGUAGES)[number])
            }
            className="w-full p-2.5 rounded-xl border-2 border-slate-300 bg-white text-sm font-semibold focus:border-amber-500 focus:outline-none"
          >
            {CONTRACTOR_LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>{lang}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="supplier-lang" className="block text-sm font-bold mb-1">
            Supplier Language
          </label>
          <select
            id="supplier-lang"
            value={supplierLanguage}
            onChange={(e) =>
              setSupplierLanguage(e.target.value as (typeof SUPPLIER_LANGUAGES)[number])
            }
            className="w-full p-2.5 rounded-xl border-2 border-slate-300 bg-white text-sm font-semibold focus:border-amber-500 focus:outline-none"
          >
            {SUPPLIER_LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>{lang}</option>
            ))}
          </select>
        </div>
      </div>

      {/* ---------- Safe voice input bar ---------- */}
      <div className="mb-2 rounded-xl border-2 border-slate-300 bg-slate-100 px-3 py-2">
        <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500 mb-1.5">
          🎤 Voice Note (transcript lands in the text box for review — nothing auto-submits)
        </p>
        <input
          ref={voiceFileInputRef}
          type="file"
          accept=".ogg,.oga,.m4a,audio/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleVoiceFile(file);
            if (voiceFileInputRef.current) voiceFileInputRef.current.value = "";
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => voiceFileInputRef.current?.click()}
            disabled={transcribing}
            className="px-3 py-2 rounded-xl bg-white text-slate-900 font-bold text-xs border-2 border-slate-400 shadow active:translate-y-px disabled:opacity-50"
          >
            🎙 Upload Voice Note (.ogg/.m4a)
          </button>
          <button
            type="button"
            onClick={() => void toggleRecording()}
            disabled={transcribing}
            className={`px-3 py-2 rounded-xl font-bold text-xs shadow active:translate-y-px border-2 disabled:opacity-50 ${
              recording
                ? "bg-red-600 text-white border-red-700"
                : "bg-white text-slate-900 border-slate-400"
            }`}
          >
            {recording ? "⏹ Stop Mic & Transcribe" : "🎙 Record Mic"}
          </button>
          <button
            type="button"
            onClick={() => setText(SAMPLE_VOICE_NOTE)}
            className="px-3 py-2 rounded-xl bg-amber-400 text-slate-900 font-bold text-xs border-2 border-amber-600 shadow active:translate-y-px"
          >
            📝 Sample Voice Note (0 Tokens)
          </button>
          {transcribing && (
            <span className="text-xs font-bold text-slate-600">⏳ Transcribing…</span>
          )}
        </div>
      </div>

      <label htmlFor="site-msg" className="block text-sm font-bold mb-1">
        Raw WhatsApp site message
      </label>
      <textarea
        id="site-msg"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        placeholder="Boss, Rahman kata 12mm rod 20 batang, 2 inci PVC elbow 10 biji, tambah simen 15 bag hantar tapak Puchong esok pagi…"
        className="w-full p-3 rounded-xl border-2 border-slate-300 bg-white text-sm font-mono leading-relaxed focus:border-amber-500 focus:outline-none"
      />

      <div className="mt-3 flex items-center gap-3">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleImage(file);
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="px-4 py-2.5 rounded-xl bg-white text-slate-900 font-bold text-sm border-2 border-slate-400 shadow active:translate-y-px"
        >
          📷 Attach site photo (optional)
        </button>
        {imageBase64 && (
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`data:${imageMimeType};base64,${imageBase64}`}
              alt="Site photo preview"
              className="w-14 h-14 object-cover rounded-lg border-2 border-slate-400"
            />
            <button
              type="button"
              onClick={() => {
                setImageBase64(null);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
              className="text-xs font-bold text-red-700 underline"
            >
              Remove
            </button>
          </div>
        )}
      </div>

      <label className="mt-3 flex items-center gap-2 text-xs font-bold text-slate-700 select-none">
        <input
          type="checkbox"
          checked={bypassCache}
          onChange={(e) => setBypassCache(e.target.checked)}
          className="w-4 h-4 accent-amber-500"
        />
        Bypass cache (Force Live ILMU API)
      </label>

      <button
        type="button"
        onClick={() => void submit(false)}
        disabled={loading}
        className="mt-4 w-full px-4 py-3.5 rounded-xl bg-slate-900 text-white font-extrabold text-sm shadow active:translate-y-px disabled:opacity-50"
      >
        {loading ? "⏳ Verifying & generating order…" : "✅ Verify & Generate Order"}
      </button>

      {order && source && (
        <button
          type="button"
          onClick={() => void submit(true)}
          disabled={loading}
          className="mt-2 w-full px-4 py-2.5 rounded-xl bg-white text-slate-900 font-bold text-sm border-2 border-slate-400 shadow active:translate-y-px disabled:opacity-50"
        >
          🔄 Re-run Live API
        </button>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 p-3 rounded-xl bg-red-100 border-2 border-red-500 text-red-800 text-sm font-semibold"
        >
          ⚠️ {error}
        </div>
      )}

      {/* ---------- Dual-Language Review Card ---------- */}
      {(order || toolCalls.length > 0) && (
        <div className="mt-6 rounded-2xl bg-white border-2 border-slate-300 shadow-lg overflow-hidden">
          <div className="bg-slate-900 text-white px-4 py-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-sm font-extrabold">Dual-Language Review Card</h2>
              <SourceBadge source={source} />
            </div>
            {order && (
              <p className="text-[11px] text-slate-300 mt-0.5">
                Detected: {order.detected_languages.join(" · ")}
              </p>
            )}
          </div>

          <div className="p-4 space-y-4">
            {/* ---------- Order metadata badges ---------- */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-3 py-2">
                <label htmlFor="site-location" className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-500 mb-1">
                  📍 Site
                </label>
                <input
                  id="site-location"
                  type="text"
                  value={siteLocation}
                  onChange={(e) => setSiteLocation(e.target.value)}
                  placeholder="Not stated"
                  className="w-full px-2 py-1.5 rounded-lg border-2 border-slate-300 bg-white text-sm font-semibold focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-3 py-2">
                <label htmlFor="order-date" className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-500 mb-1">
                  📅 Order Date
                </label>
                <input
                  id="order-date"
                  type="text"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  placeholder="Not stated"
                  className="w-full px-2 py-1.5 rounded-lg border-2 border-slate-300 bg-white text-sm font-semibold focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            {(generalNotes.length > 0 || items.some((it) => it.usage_note)) && (
              <div className="rounded-xl border-2 border-blue-200 bg-blue-50 px-3 py-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-blue-700 mb-1.5">
                  🔧 Equipment & Delivery Notes
                </p>
                <ul className="space-y-1">
                  {generalNotes.map((note, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-[11px] font-black text-blue-800 bg-blue-200 rounded-full px-2 py-0.5 whitespace-nowrap">
                        GENERAL
                      </span>
                      <span className="text-xs text-blue-900 font-semibold">{note}</span>
                    </li>
                  ))}
                  {items
                    .filter((it) => it.usage_note)
                    .map((it) => (
                      <li key={it.id} className="flex items-start gap-2">
                        <span className="text-[11px] font-black text-blue-800 bg-blue-200 rounded-full px-2 py-0.5 whitespace-nowrap">
                          ITEM
                        </span>
                        <span className="text-xs text-blue-900 font-semibold">
                          {it.item_standard_en}: {it.usage_note}
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
            )}

            {order && items.length === 0 && (
              <p className="text-sm text-slate-500">No items extracted from this request.</p>
            )}

            {items.map((item, idx) => (
              <div
                key={item.id}
                className="rounded-xl border-2 border-slate-200 bg-slate-50 overflow-hidden"
              >
                <div className="grid grid-cols-2 text-[11px] font-extrabold uppercase tracking-wide">
                  <div className="bg-slate-200 text-slate-700 px-3 py-1.5">
                    Contractor says
                  </div>
                  <div className="bg-amber-200 text-amber-900 px-3 py-1.5">
                    Supplier wording
                  </div>
                </div>
                <div className="grid grid-cols-2 divide-x-2 divide-slate-200 border-t border-slate-200">
                  <div className="px-3 py-2 text-sm font-mono leading-snug">
                    {item.item_contractor_lang}
                  </div>
                  <div className="px-3 py-2 text-sm font-mono leading-snug bg-amber-50">
                    {item.item_supplier_lang}
                  </div>
                </div>

                <div className="px-3 py-2 border-t border-slate-200 space-y-2">
                  <p className="text-xs text-slate-600">
                    <span className="font-bold">Standard:</span> {item.item_standard_en} ·{" "}
                    <span className="font-bold">Spec:</span> {item.spec_size}
                  </p>
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-bold text-slate-600" htmlFor={`qty-${item.id}`}>
                      Qty
                    </label>
                    <input
                      id={`qty-${item.id}`}
                      type="number"
                      inputMode="decimal"
                      value={item.quantity ?? ""}
                      onChange={(e) =>
                        updateItem(item.id, {
                          quantity: e.target.value === "" ? null : Number(e.target.value),
                        })
                      }
                      className="w-24 px-2 py-1.5 rounded-lg border-2 border-slate-300 bg-white text-sm font-bold focus:border-amber-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={item.unit}
                      onChange={(e) => updateItem(item.id, { unit: e.target.value })}
                      aria-label={`Unit for item ${idx + 1}`}
                      className="w-20 px-2 py-1.5 rounded-lg border-2 border-slate-300 bg-white text-sm focus:border-amber-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={item.spec_size}
                      onChange={(e) => updateItem(item.id, { spec_size: e.target.value })}
                      aria-label={`Spec for item ${idx + 1}`}
                      placeholder="spec"
                      className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border-2 border-slate-300 bg-white text-sm focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor={`usage-${item.id}`} className="block text-[11px] font-bold text-slate-500 mb-0.5">
                      Usage / equipment note
                    </label>
                    <input
                      id={`usage-${item.id}`}
                      type="text"
                      value={item.usage_note ?? ""}
                      onChange={(e) =>
                        updateItem(item.id, { usage_note: e.target.value || null })
                      }
                      placeholder="e.g. must fit 2-inch PVC line (optional)"
                      className="w-full px-2 py-1.5 rounded-lg border-2 border-slate-300 bg-white text-sm focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>

                {item.ambiguity_warning && (
                  <div className="px-3 py-2 border-t-2 border-amber-400 bg-amber-100 flex items-start gap-2">
                    <span className="text-xs font-black text-amber-900 bg-amber-400 rounded-full px-2 py-0.5 whitespace-nowrap">
                      ⚠ CHECK SPEC
                    </span>
                    <p className="text-xs text-amber-900 font-semibold leading-snug">
                      {item.ambiguity_warning}
                    </p>
                  </div>
                )}
              </div>
            ))}

            {/* Critical spec flags from the model's tool calls */}
            {toolCalls.map((call) => (
              <div
                key={call.id}
                className="rounded-xl border-2 border-amber-500 bg-amber-100 p-3"
              >
                <p className="text-xs font-black text-amber-900 mb-1">
                  🚩 CRITICAL SPEC — supervisor sign-off required ({call.name})
                </p>
                <pre className="text-[11px] font-mono text-amber-950 whitespace-pre-wrap">
                  {formatToolArguments(call.arguments)}
                </pre>
              </div>
            ))}

            {hasWarnings && (
              <p className="text-xs font-bold text-amber-800 bg-amber-50 border-2 border-amber-300 rounded-xl px-3 py-2">
                ⚠ Resolve all amber warnings and obtain supervisor sign-off before sending the
                order.
              </p>
            )}

            {/* ---------- Supplier WhatsApp message ---------- */}
            <div>
              <label htmlFor="wa-msg" className="block text-sm font-bold mb-1">
                WhatsApp message to supplier ({supplierLanguage})
              </label>
              <textarea
                id="wa-msg"
                value={whatsappMsg}
                onChange={(e) => {
                  setWhatsappMsg(e.target.value);
                  setIsMsgEdited(true);
                }}
                rows={5}
                className="w-full p-3 rounded-xl border-2 border-slate-300 bg-white text-sm font-mono leading-relaxed focus:border-amber-500 focus:outline-none"
              />
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 block w-full text-center px-4 py-3.5 rounded-xl bg-green-600 text-white font-extrabold text-sm shadow active:translate-y-px"
                >
                  📲 Send Verified Order via WhatsApp (1 tap)
                </a>
              )}
              <button
                type="button"
                onClick={() => void downloadExcelPo()}
                disabled={items.length === 0}
                className="mt-2 w-full text-center px-4 py-2.5 rounded-xl bg-emerald-700 text-white font-bold text-sm shadow active:translate-y-px disabled:opacity-50"
              >
                📊 Download Excel PO (.xlsx)
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Downscale an uploaded site photo to at most MAX_IMAGE_WIDTH px wide and
 * re-encode as JPEG (quality 0.8) before base64 upload, so handwritten
 * notes stay legible while the payload (and Vision tokens) stay small.
 * Returns null for images the browser cannot decode.
 */
const MAX_IMAGE_WIDTH = 1024;
const IMAGE_JPEG_QUALITY = 0.8;

async function compressImage(
  file: File,
): Promise<{ base64: string; mimeType: string } | null> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = dataUrl;
  });
  if (!img) return null;

  const scale = Math.min(1, MAX_IMAGE_WIDTH / img.naturalWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const compressed = canvas.toDataURL("image/jpeg", IMAGE_JPEG_QUALITY);
  const match = compressed.match(/^data:(.+?);base64,(.*)$/);
  return match ? { mimeType: match[1], base64: match[2] } : null;
}

function SourceBadge({ source }: { source: OrderSource | null }) {  if (!source) return null;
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
      Live ILMU API
    </span>
  );
}

function formatToolArguments(args: string): string {
  try {
    const parsed = JSON.parse(args) as { items?: { item?: string; spec?: string; risk_type?: string; reason?: string }[] };
    if (parsed.items && Array.isArray(parsed.items)) {
      return parsed.items
        .map((it) => `• ${it.item ?? "?"} — ${it.spec ?? "?"} [${it.risk_type ?? "?"}]\n  ${it.reason ?? ""}`)
        .join("\n");
    }
    return JSON.stringify(parsed, null, 2);
  } catch {
    return args;
  }
}

/**
 * Keep the WhatsApp preview in sync with inline item edits (quantity,
 * unit, spec) so the wa.me link never sends stale values.
 *
 * - Unedited message: regenerate deterministically from the full order
 *   state (site, date, items, notes, header language) via
 *   formatWhatsappOrderMessage.
 * - User-edited message: surgically replace the trailing
 *   "<spec part> — <qty> <unit>" on the line whose numbered prefix
 *   (e.g. "3. " / "3) ") matches the item's index, preserving all other
 *   hand edits.
 */
function syncQuantitiesInMessage(
  msg: string,
  items: EditableItem[],
  isMsgEdited: boolean,
  order: ParsedOrder | null,
  supplierLanguage: string,
): string {
  if (order) {
    const regenerated = formatWhatsappOrderMessage(
      {
        ...order,
        items: items.map(({ id, ...item }) => {
          void id;
          return item;
        }),
      },
      supplierLanguage,
    );
    if (!isMsgEdited) return regenerated;
    return replaceNumberedLines(msg, items);
  }
  return isMsgEdited ? replaceNumberedLines(msg, items) : msg;
}

/** Filesystem-safe fragment for the Excel PO filename. */
function slugify(value: string): string {
  return value.trim().replace(/[^\w]+/g, "-").replace(/^[-_]+|[-_]+$/g, "") || "site";
}

/**
 * Replace the trailing "- <number> <unit>" on each numbered line matched by
 * its line prefix (^\s*<idx+1>[.)]\s*), leaving every other line untouched.
 */
function replaceNumberedLines(msg: string, items: EditableItem[]): string {
  const lines = msg.split("\n");
  items.forEach((item, idx) => {
    const prefix = new RegExp(`^\\s*${idx + 1}[.)]\\s*`);
    const lineIdx = lines.findIndex((line) => prefix.test(line));
    if (lineIdx === -1) return;
    lines[lineIdx] = lines[lineIdx].replace(
      /-\s*\d+(?:\.\d+)?\s*\S*\s*$/,
      `- ${item.quantity ?? 0} ${item.unit}`,
    );
  });
  return lines.join("\n");
}
