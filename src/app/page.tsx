"use client";

import { useState } from "react";
import SiteOrderTab from "@/components/SiteOrderTab";
import DoReconcileTab from "@/components/DoReconcileTab";

type TabId = "site-request" | "do-check";

const tabs: { id: TabId; label: string }[] = [
  { id: "site-request", label: "1. Site Request to Order" },
  { id: "do-check", label: "2. Excel vs Paper DO Check" },
];

export default function Home() {
  const [activeTab, setActiveTab] = useState<TabId>("site-request");

  return (
    <div className="min-h-dvh flex flex-col max-w-2xl mx-auto w-full">
      <header className="bg-amber-400 text-slate-900 px-4 py-3 sticky top-0 z-10 shadow-md">
        <div className="flex items-center gap-3">
          <span aria-hidden className="text-2xl leading-none">🏗️</span>
          <div>
            <h1 className="text-xl font-black tracking-tight">BinaCheck</h1>
            <p className="text-xs font-semibold text-amber-950">
              Site request → order. Excel vs paper DO.
            </p>
          </div>
        </div>
      </header>

      <nav
        role="tablist"
        aria-label="BinaCheck modes"
        className="grid grid-cols-2 gap-1 bg-amber-300 px-1 pt-1"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-3 text-xs sm:text-sm font-bold rounded-t-lg leading-tight transition-colors ${
                isActive
                  ? "bg-slate-100 text-slate-900"
                  : "bg-amber-200 text-amber-900 hover:bg-amber-100"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      <main className="flex-1 px-4 py-4">
        {activeTab === "site-request" ? <SiteOrderTab /> : <DoReconcileTab />}
      </main>

      <footer className="px-4 py-3 text-[11px] text-slate-500 border-t border-slate-200">
        BinaCheck demo · multilingual site text (BM · EN · 中文 · 廣東話 · বাংলা)
      </footer>
    </div>
  );
}
