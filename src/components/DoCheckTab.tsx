"use client";

import { useRef, useState } from "react";
import type { ExcelDoRow } from "@/lib/schemas";
import { sampleExcelDoRows, samplePaperDoTexts } from "@/lib/sample-data";

export default function DoCheckTab() {
  const [excelRows, setExcelRows] = useState<ExcelDoRow[]>([]);
  const [paperDoText, setPaperDoText] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function loadSample() {
    const idx = Math.floor(Math.random() * sampleExcelDoRows.length);
    setExcelRows(sampleExcelDoRows[idx]);
    setPaperDoText(samplePaperDoTexts[idx]);
    setResult(null);
    setError(null);
  }

  async function handleExcelFile(file: File) {
    setError(null);
    try {
      const XLSX = await import("xlsx");
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer);
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });

      // xlsx gives plain untyped rows; coerce into our zod-checked shape.
      const rows: ExcelDoRow[] = raw.map((row) => ({
        poNumber: String(row["PO Number"] ?? row.poNumber ?? "").trim(),
        supplier: String(row["Supplier"] ?? row.supplier ?? "").trim(),
        itemCode: row["Item Code"] ? String(row["Item Code"]).trim() : undefined,
        description: String(row["Description"] ?? row.description ?? "").trim(),
        quantity: Number(row["Quantity"] ?? row.quantity ?? 0),
        unit: row["Unit"] ? String(row["Unit"]).trim() : undefined,
        unitPrice: row["Unit Price"] !== undefined ? Number(row["Unit Price"]) : undefined,
        doNumber: row["DO Number"] ? String(row["DO Number"]).trim() : undefined,
        deliveryDate: row["Delivery Date"]
          ? String(row["Delivery Date"]).trim()
          : undefined,
      }));
      setExcelRows(rows);
    } catch {
      setError("Could not read that Excel file. Use .xlsx / .xls with columns like PO Number, Description, Quantity.");
    }
  }

  async function submit() {
    if (excelRows.length === 0 || !paperDoText.trim()) {
      setError("Load the Excel DO rows and the paper DO text first.");
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/reconcile-do", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ excelRows, paperDoText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? `Request failed (${res.status})`);
      } else {
        setResult(JSON.stringify(data, null, 2));
      }
    } catch {
      setError("Network error — is the dev server running?");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-label="Excel vs paper DO check">
      <button
        type="button"
        onClick={loadSample}
        className="w-full mb-4 px-4 py-3 rounded-xl bg-amber-400 text-slate-900 font-extrabold text-sm shadow active:translate-y-px border-2 border-amber-600"
      >
        📋 Load Sample Site Data
      </button>

      <div className="mb-4">
        <label htmlFor="excel-file" className="block text-sm font-bold mb-1">
          Excel DO file (sample or your own .xlsx)
        </label>
        <input
          id="excel-file"
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleExcelFile(file);
          }}
          className="w-full p-2 rounded-xl border-2 border-slate-300 bg-white text-sm file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-slate-900 file:text-white file:font-bold"
        />
        {excelRows.length > 0 && (
          <div className="mt-2 overflow-x-auto rounded-xl border-2 border-slate-300 bg-white">
            <table className="w-full text-xs">
              <thead className="bg-slate-900 text-white text-left">
                <tr>
                  <th className="px-2 py-2">PO</th>
                  <th className="px-2 py-2">Description</th>
                  <th className="px-2 py-2 text-right">Qty</th>
                </tr>
              </thead>
              <tbody>
                {excelRows.map((row, i) => (
                  <tr key={i} className={i % 2 ? "bg-slate-50" : ""}>
                    <td className="px-2 py-1.5 font-mono">{row.poNumber}</td>
                    <td className="px-2 py-1.5">{row.description}</td>
                    <td className="px-2 py-1.5 text-right font-bold">
                      {row.quantity} {row.unit ?? ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <label htmlFor="paper-do-text" className="block text-sm font-bold mb-1">
        Paper DO text (typed or transcribed from the physical copy)
      </label>
      <textarea
        id="paper-do-text"
        value={paperDoText}
        onChange={(e) => setPaperDoText(e.target.value)}
        rows={8}
        placeholder="DELIVERY ORDER NO: DO-2026-1143 … 1. OPC Cement 50kg – 200 bags …"
        className="w-full p-3 rounded-xl border-2 border-slate-300 bg-white text-sm font-mono leading-relaxed focus:border-amber-500 focus:outline-none"
      />

      <button
        type="button"
        onClick={submit}
        disabled={loading}
        className="mt-4 w-full px-4 py-3 rounded-xl bg-slate-900 text-white font-extrabold text-sm shadow active:translate-y-px disabled:opacity-50"
      >
        {loading ? "Checking…" : "Reconcile DO →"}
      </button>

      {error && (
        <p
          role="alert"
          className="mt-4 p-3 rounded-xl bg-red-100 border-2 border-red-500 text-red-800 text-sm font-semibold"
        >
          {error}
        </p>
      )}

      {result && (
        <div className="mt-4">
          <h2 className="text-sm font-bold mb-1">Reconciliation result (JSON)</h2>
          <pre className="p-3 rounded-xl bg-slate-900 text-emerald-300 text-xs font-mono overflow-x-auto whitespace-pre-wrap">
            {result}
          </pre>
        </div>
      )}
    </section>
  );
}
