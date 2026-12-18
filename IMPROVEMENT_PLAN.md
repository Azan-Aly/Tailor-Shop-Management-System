# Cheef Tailors — UI, UX & Performance Improvement Plan

**Target Users:** Non-technical tailor shop staff  
**Core Requirements:**
1. Fast, unambiguous lookup of any customer or slip across thousands of records (by name—including multiple customers sharing the same name—phone number, or serial/slip number).
2. Effortless measurement entry with an A5 print output matching the physical slip design (`SlipPrintView`).

---

## 1. Architecture Decision: Form-Based Entry + Preserved Print Sheet

- **Keep `SlipPrintView` (`PhysicalSlipSheet`) strictly for Print & Print Preview** (`interactive={false}`) so the A5 printed receipt remains identical to the physical slip layout.
- **Replace interactive on-slip editing in `SlipWorkspace.tsx` with a dedicated, single-screen Form UI** designed to fit a `1366×768` / `1440×900` desktop window without vertical scrolling:
  1. **Customer & Order Header Card:**
     - Slip `#`, Order Date, Return Date (`DD/MM/YYYY`), Customer Name, Phone, and Address in clearly labeled, full-width/grid inputs.
     - Explicit **"Returning Customer Match"** banner/picker when matching name or phone, preventing accidental duplicate customer creation.
  2. **12-Field Measurements Grid (3 columns × 4 rows):**
     - All 12 fields visible simultaneously with no scrolling.
     - Bilingual labels on every field (e.g. `لمبائی / Length`, `بازو / Sleeve`, `تیرا / Shoulder`, etc.).
     - Large, high-contrast boxed inputs with `tabular-nums` and fast keyboard flow (`Enter` / `Tab` / `↑` / `↓` moving cleanly through all 12 fields).
  3. **Stitching Notes & Billing Footer:**
     - Quick-insert Urdu phrase chips (`بین کالر`, `گول دامن`, etc.) + `dir="auto"` notes textarea.
     - Total, Advance, and auto-calculated Balance (`Total - Advance`).
     - Configurable/empty default for Total Amount (remove hardcoded `3200` in `SlipWorkspace.tsx`).
  4. **Primary Actions:** `Save Slip`, `Save & Print`, `Preview Slip` (modal/toggle showing `SlipPrintView`), `1 Copy / 2 Copies` toggle, and `Reuse Last Fit`.

---

## 2. Search, Disambiguation & Customer Lookup (1,000+ Records)

### A. Database & Query Fixes (`src/shared/database.ts`)
1. **Fix short & partial search blind spots:**
   - Support 1–2 digit phone queries (fallback to `digits_only(phone) LIKE ?` when `digits.length < 3`, keeping FTS5 `trigram` for `>= 3` digits).
   - Support suffix/substring Slip `#` matching (e.g. typing `101` matches `#3101`) using `slip_no LIKE '%' || ? || '%'` alongside exact/prefix match.
   - Allow `listCustomers(query)` to also match by **Slip `#`** so tailors on the `Customers` tab can look up a customer using an old slip number.
2. **Eliminate correlated subqueries in `listCustomers`:**
   - Replace the 3 per-row correlated subqueries (`order_count`, `last_order_date`, `latest_slip_no`) with a pre-aggregated CTE/LEFT JOIN or indexed lookup, and rank search results by relevance (exact slip/phone match first, then FTS5 rank, then recency).
3. **Return total match count in `SearchPage<T>`:**
   - Add `totalCount` (or `total`) so the UI can display `"Showing 1–50 of 23 matching records"` instead of only `Page 1`.
4. **Optimize `exportAllData()`:**
   - Replace the N+1 `getSlip(row.id)` loop with 3 bulk queries (`customers`, `orders`, `measurements`) joined in memory so 10,000+ slip backups export in milliseconds without freezing Electron's main thread.
5. **Prevent accidental duplicate customers:**
   - Normalize phone digits (`digits_only`) and detect existing customers with the same phone number during `createSlip`, prompting the user to reuse the existing customer or confirm creating a separate record.

### B. Register & Directory UI Fixes (`OrdersRegister.tsx`, `CustomersDirectory.tsx`, `App.tsx`)
1. **Disambiguate same-name customers in `OrdersRegister.tsx`:**
   - Add the **Address** column (or sub-line under Customer Name) so multiple customers named e.g. `"Muhammad Akram"` can be distinguished at a glance without opening each slip.
2. **Safe action buttons on every `OrdersRegister` row:**
   - Provide two clear actions per row:
     - **New Slip (Reuse Fit)** — opens `new-slip` prefilled with that customer and their latest measurements (prevents tailors from accidentally overwriting an old slip when taking a new order).
     - **Edit / View** and **Print** — for inspecting or reprinting the historical slip.
3. **Global search scope clarity:**
   - Keep `Ctrl+K` / `/` focused on the global search bar, and show a clear match summary (`"18 matching slips for 'Akram'"`) with a 1-click `Clear` button.

---

## 3. Print Fidelity Fixes (`src/components/SlipPrintView.tsx` & `src/index.css`)

1. **Fix `CheefCrossWatermark` letter orientation:**
   - Add `dir="ltr"` to `CheefCrossWatermark` so the surrounding `dir="rtl"` container does not swap `C` and `F` horizontally.
2. **Standardize printed date format:**
   - Format `orderDate` and `returnDate` consistently as `DD/MM/YYYY` on the printed slip (matching local shop expectations instead of raw `YYYY-MM-DD`).
3. **Verify A5 print boundaries:**
   - Ensure long customer names, addresses, and multi-line Urdu stitching notes wrap cleanly within the A5 `@page` box (`6mm` margin) without spilling onto a second page in both 1-copy and 2-copy modes.

---

## 4. Verification & Testing Plan

### Phase 1: Scale & Performance Benchmarks (`src/shared/database.test.ts`)
- Seed a synthetic dataset of **10,000 customers** and **25,000 slips**, including:
  - 200+ customers sharing common names (`"Muhammad Akram"`, `"Bilal Ahmed"`).
  - Overlapping Pakistani phone prefixes (`0300-`, `0307-`, `0312-`).
  - Urdu stitching notes.
- Assert latency targets:
  - `searchSlips` (name, 2-digit phone, 4-digit phone, partial slip #): `< 30 ms`
  - `listCustomers` & `listOrders` pagination: `< 30 ms`
  - `getCustomerHistory`: `< 15 ms`
  - `exportAllData` (25,000 slips): `< 500 ms`

### Phase 2: Non-Tech Tailor UI & Print Testing
1. **10-Second Lookup Test:** Locate one specific `"Muhammad Akram"` out of 200+ same-name records using phone last-4-digits or address, and start a **new** slip with their saved measurements without modifying their previous slip.
2. **No-Scroll Keyboard Entry Test:** On a `1366×768` window, enter all 12 measurements, stitching notes, and advance payment using only keyboard navigation (`Enter` / `Tab` / `Arrow` keys) with zero vertical scrolling.
3. **A5 Print Verification:** Export/print slips in 1-copy and 2-copy modes with maximum-length Urdu notes and verify exact visual alignment against the reference slip layout.

---

## 5. Implementation Order

| Step | Scope | Key Files |
| :--- | :--- | :--- |
| 1 | Database search, phone/slip partial matching, `totalCount`, N+1 fixes, and 10k-record benchmark tests | `src/shared/database.ts`, `src/shared/database.test.ts`, `src/types/tailor.ts` |
| 2 | Register disambiguation (`Address` + `New Slip (Reuse Fit)` row action + match counts) | `src/components/OrdersRegister.tsx`, `src/components/CustomersDirectory.tsx`, `src/App.tsx` |
| 3 | Redesign `SlipWorkspace.tsx` into a single-screen bilingual form + Print Preview toggle | `src/components/SlipWorkspace.tsx` |
| 4 | Print sheet polish (`dir="ltr"` watermark, `DD/MM/YYYY` dates, A5 overflow check) | `src/components/SlipPrintView.tsx`, `src/index.css` |
| 5 | Full regression run (`npm test`, `npm run lint`, `npm run build`) + manual Electron UI/print walkthrough | All |
