"use client";

import { useState } from "react";
import { sampleSiteRequests } from "@/lib/sample-data";

export default function SiteRequestTab() {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function loadSample() {
    const pick = sampleSiteRequests[Math.floor(Math.random() * sampleSiteRequests.length)];
    setText(pick);
    setResult(null);
    setError(null);
  }

  async function submit() {
    if (!text.trim()) {
      setError("Paste or record a site request first.");
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/parse-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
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
    <section aria-label="Site request to order">
      <button
        type="button"
        onClick={loadSample}
        className="w-full mb-4 px-4 py-3 rounded-xl bg-amber-400 text-slate-900 font-extrabold text-sm shadow active:translate-y-px border-2 border-amber-600"
      >
        📋 Load Sample Site Data
      </button>

      <label htmlFor="site-request-text" className="block text-sm font-bold mb-1">
        Site request (WhatsApp voice note transcript, note photo, or call log)
      </label>
      <textarea
        id="site-request-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={10}
        placeholder="e.g. Boss, esok pagi saya nak 200 beg simen… 快啲俾貨… amader dorkar 5000 brick…"
        className="w-full p-3 rounded-xl border-2 border-slate-300 bg-white text-sm font-mono leading-relaxed focus:border-amber-500 focus:outline-none"
      />

      <button
        type="button"
        onClick={submit}
        disabled={loading}
        className="mt-4 w-full px-4 py-3 rounded-xl bg-slate-900 text-white font-extrabold text-sm shadow active:translate-y-px disabled:opacity-50"
      >
        {loading ? "Parsing…" : "Convert to Order →"}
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
          <h2 className="text-sm font-bold mb-1">Parsed order (JSON)</h2>
          <pre className="p-3 rounded-xl bg-slate-900 text-emerald-300 text-xs font-mono overflow-x-auto whitespace-pre-wrap">
            {result}
          </pre>
        </div>
      )}
    </section>
  );
}
