import type { ExcelDoRow } from "./schemas";

// Realistic Malaysian construction site chatter: BM, English,
// Mandarin, Cantonese, and phonetic Bengali mixed together.

export const sampleSiteRequests: string[] = [
  // Mixed BM / English / Cantonese
  `Site request -Projek LRT Ampang extension, site Gombak:
Boss, we need urgent delivery esok pagi:
- 200 beg simen (cement), OPC 50kg
- 10 batang BRC mesh A6
- 5 unit wheelbarrow

Kalau tak cukup simen, kerja plastering akan stop. Tolong confirm dengan supplier sekarang.
Requested by: Ah Siong (foreman, Gombak site)
Delivery to: Site office Gombak, attention Encik Rosli.`,

  // Mandarin / Cantonese heavy with English site terms
  `工地订单 (Site Order) - KL Eco City Tower B
泥水师傅说 (plastering foreman says):
明天早上一定要到 (must arrive tomorrow morning):
1. 沙四十吨 (sand, 40 ton)
2. 水泥一百五十包 (cement, 150 bags)
3. 铁网 BRC A10, 二十张 (wire mesh, 20 sheets)

If late, we 顶不顺 (cannot tahan already), casting stuck.
Contact: 陈师傅 (Mr Tan) 012-3456789
Supplier: Maju Jaya Building Materials Sdn Bhd`,

  // Phonel phonetic Bengali + BM
  `Amader site theke request - Project MRT Kajang Line:
Bhaiya, tomorrow shokal e dorkar (needed tomorrow morning):
- Brick 5000 piece (standard red clay)
- Cement 100 bag
- Kaporit (plaster sand) 3 lori (3 truck loads)

Onno site theke 300 bag cement niye geche, amader stock shesh.
Kono delay hole casting cancel hobe, bole dilam.
Requested by: Rafiq bhai (site supervisor, Kajang)
Deliver to: Store A, MRT Kajang depot gate 2.`,

  // Clean English + BM mix
  `URGENT material request - Project: Residensi Sri Pinang, Block C
For concrete works on Level 12 (pouring on Friday):
- TMT reinforcement steel 16mm x 40 bars
- Ready-mix concrete C30, 45 m3 (schedule 2 trucks, 9am and 11am)
- Formwork plywood 18mm, 60 sheets

Harap supplier boleh arrange ready mix on time. Kalau concrete pump tak datang, kita ada masalah besar.
Requested by: Ir. Farid (PM), approved by quantity surveyor Lim.
Delivery date: 2 December 2026, before 8am.`,

  // Cantonese + BM + a bit of Tamil-adjacent site slang
  `Site call record - Taman Tun Project, Phase 2
Ah Kau ah, 快啲俾貨我 (faster send goods to us):
- 鐵架 scaffolding 30 set (double height)
- Timber plank 200 pcs
- Nail 10 box

Simen lagi 50 bag, lori hantar sini sebelum petang, boleh?
如果聽日冇貨,我哋唱通宵都做唔切 (if no goods tomorrow, even overnight work won't finish).
Requested by: Wong site office. Deliver to Jalan Burhanuddin store.`,

  // BM formal-ish + phonetic Bengali
  `Permohonan bahan tapak - Projek Jambatan Sungai Besi
Assalamualaikum Encik Rahman, site perlukan:
- Besi 12mm, 80 batang
- Simen 120 beg
- Pasir 20 tan lori (coarse sand)

Ekta contractor aro 60 bag simen chai, ei jonno agee...
Meaning: another subcon also needs 60 bags, please prioritise ours first.
Requested by: Jamal (clerk of works). Supplier: Bina Sama Sama Sdn Bhd.`,
];

export const samplePaperDoTexts: string[] = [
  `DELIVERY ORDER NO: DO-2026-1143
Supplier: Maju Jaya Building Materials Sdn Bhd
Deliver to: Site Office Gombak, LRT Ampang Extension

1. OPC Cement 50kg - 200 bags
2. BRC Mesh A6 - 10 pcs
3. Wheelbarrow - 5 unit

Driver: Rosli bin Ahmad
Lorry: WXY 2345
Date: 01/12/2026

Received in good order: ________________`,

  `DELIVERY ORDER
DO No. 8877
Maju Jaya Building Materials Sdn Bhd
Attention: Site Store, KL Eco City Tower B

Item                     Qty
Sand (coarse)            40 ton
Cement OPC 50kg          150 bags
BRC A10 wire mesh        22 sheets
PVC pipe 4 inch          6 pcs

Note: 2 sheets extra mesh replace damaged stock.
Driver: Tan Wei Ming
Date: 30/11/2026`,

  `DELIVERY NOTE - PT Bina Sama Sama
DO: SS-2026-0912
To: Store A, MRT Kajang Depot Gate 2

Bricks red clay standard   4,800 pcs
Cement 50kg                 100 bag
Plaster sand (kaporit)      3 lorry

Driver name: Karim
Vehicle: BKA 9087
Received by: Rafiq
Date: 01/12/2026`,
];

export const sampleExcelDoRows: ExcelDoRow[][] = [
  // Matches request 0 / paper DO 0
  [
    { poNumber: "PO-2026-0101", supplier: "Maju Jaya Building Materials Sdn Bhd", description: "OPC Cement 50kg", quantity: 200, unit: "bags", doNumber: "DO-2026-1143", deliveryDate: "2026-12-01" },
    { poNumber: "PO-2026-0102", supplier: "Maju Jaya Building Materials Sdn Bhd", description: "BRC Mesh A6", quantity: 10, unit: "pcs", doNumber: "DO-2026-1143", deliveryDate: "2026-12-01" },
    { poNumber: "PO-2026-0103", supplier: "Maju Jaya Building Materials Sdn Bhd", description: "Wheelbarrow", quantity: 5, unit: "unit", doNumber: "DO-2026-1143", deliveryDate: "2026-12-01" },
  ],
  // vs paper DO 1: quantities differ (sand/40, cement/150 vs 100, mesh 10 vs 22), extra PVC pipe
  [
    { poNumber: "PO-2026-0210", supplier: "Maju Jaya Building Materials Sdn Bhd", description: "Sand (coarse)", quantity: 40, unit: "ton" },
    { poNumber: "PO-2026-0211", supplier: "Maju Jaya Building Materials Sdn Bhd", description: "Cement OPC 50kg", quantity: 100, unit: "bags" },
    { poNumber: "PO-2026-0212", supplier: "Maju Jaya Building Materials Sdn Bhd", description: "BRC A10 wire mesh", quantity: 10, unit: "sheets" },
  ],
  // vs paper DO 2: bricks 5000 vs 4800, missing cement row, extra plaster sand mismatch
  [
    { poNumber: "PO-2026-0301", supplier: "Bina Sama Sama Sdn Bhd", description: "Bricks red clay standard", quantity: 5000, unit: "pcs", doNumber: "SS-2026-0912" },
    { poNumber: "PO-2026-0302", supplier: "Bina Sama Sama Sdn Bhd", description: "Cement 50kg", quantity: 120, unit: "bag", doNumber: "SS-2026-0912" },
    { poNumber: "PO-2026-0303", supplier: "Bina Sama Sama Sdn Bhd", description: "Plaster sand (kaporit)", quantity: 3, unit: "lorry", doNumber: "SS-2026-0912" },
  ],
];
