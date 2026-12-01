# BinaCheck 🏗️

Mobile-first AI assistant for Malaysian construction sites, built for the ILMUCode JomBina Hackathon.

**Stack:** Next.js 15 (App Router) · TypeScript · Tailwind CSS · zod · xlsx · openai (ILMU API)

## What it does

- **Tab 1 — Site Request to Order:** paste or transcribe a multilingual site request
  (Bahasa Malaysia, English, Mandarin, Cantonese, phonetic Bengali) and convert it
  into a structured purchase order.
- **Tab 2 — Excel vs Paper DO Check:** upload the Excel delivery-order file and the
  text of the physical paper DO, then reconcile quantities between the two.

Each tab has a **Load Sample Site Data** button with realistic Malaysian site inputs.

## Getting started

```bash
cd binacheck
npm install
npm run dev
```

Open http://localhost:3000.

## Environment

Copy `.env.example` to `.env.local` and fill in:

```
ILMU_API_KEY=...
ILMU_BASE_URL=...
```

## API routes (server-side stubs)

| Route | Purpose |
| --- | --- |
| `POST /api/transcribe` | Audio → text (ILMU transcription) |
| `POST /api/parse-order` | Multilingual site text → structured order |
| `POST /api/reconcile-do` | Excel DO rows vs paper DO text → discrepancies |

All routes validate input with zod and read ILMU credentials from `src/lib/api.ts`.
