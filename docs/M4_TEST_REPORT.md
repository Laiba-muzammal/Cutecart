# CuteCart M4 Verification & Test Report

**Date:** 2026-12-12  
**Branch:** `feat/T4.6-real-photos`  
**Owner:** M4 (Catalogue, Inventory, Product Data, Storefront)

---

## PASS / FAIL Summary Table

| Step / Check | Result | Real Observed Output / Notes |
|---|---|---|
| **Step 0.1** Git branch & diff state | **PASS** | On `feat/T4.6-real-photos` cut from `integration/m4-test` (`37cade1`); 30 `.jpg` + `docs/image-credits.csv` present |
| **Step 0.2** 30 real photos + 90 SVGs audit | **PASS** | `SVG count: 90`, `Real photo count: 30`, `Missing keys: []`, `Extra keys: []`, all `< 200 KB` (max `70.9 KB`) and `<= 800 px` (max `640x427`) |
| **Step 0.3** `docs/image-credits.csv` | **PASS** | Header + 30 rows present |
| **Step 0.4** Contact sheet visual sanity check | **PASS (with issues noted)** | Generated `contact-final.jpg` externally; found photo mismatches/duplicates and reported before continuing (see *Problems found*) |
| **Part 1.1** `npm run images:check` + double `npm run seed` | **PASS** | `30/30 have real photos, 0/30 are placeholders`; both seed runs finished cleanly with `productCount: 90, variantCount: 158, seededOrders: 2` |
| **Part 1.2** `psql` photo counts | **PASS** | `total: 90`, `svg: 59`, `photos: 31` (`30` priority `.jpg` + `1` legacy fallback `/assets/product-notebook.jpg`) |
| **Part 1.3** Commit photos & credits on `feat/T4.6-real-photos` | **PASS** | Committed `7594e50` (`[T4.6] Add approved real product photos and image credits template`); no `.env` or `test-output.txt` staged |
| **Part 2.1** Full `npm test` in `server/` | **PASS** | `Test Files 13 passed (13)`, `Tests 49 passed (49)` |
| **Part 2.2** `npm run build` in `client/` | **PASS** | `2190 modules transformed`, `✓ built in 3.10s` |
| **Part 2.3** `npx vitest run tests/inventory.test.js` | **PASS** | `Test Files 1 passed (1)`, `Tests 5 passed (5)` (2 buyers race -> 1 winner, stock >= 0, `stock.low`, expiry, customer RLS block) |
| **Part 3.1** `GET /api/health` | **PASS** | `200`, `database.ok: true` |
| **Part 3.2** `GET /api/v1/products?pageSize=2` | **PASS** | `200`, 2 items, `meta.total: 89`, `Cache-Control: public, max-age=60, stale-while-revalidate=300`, prices `"1450.00"` / `"850.00"` |
| **Part 3.3** `GET /api/v1/products/sakura-bloom-hardcover-notebook` | **PASS** | `200`, includes `variants` (`PP-NB-SAK-PNK`, `PP-NB-SAK-LAV`) |
| **Part 3.4** `GET /api/v1/products/does-not-exist` | **PASS** | `404`, `{"error":{"code":"NOT_FOUND","message":"Product not found"}}` |
| **Part 3.5** `GET /api/v1/products/unpublished-draft-sketchbook` | **PASS** | `404`, `NOT_FOUND` |
| **Part 3.6** `GET /api/v1/products?page=1&pageSize=101` | **PASS** | `400`, `VALIDATION_ERROR` (`pageSize must be an integer between 1 and 100`) |
| **Part 3.7** `GET /api/v1/categories` | **PASS** | `200`, `meta.total: 10` categories |
| **Part 3.8** `GET /api/v1/products/search?q=gel` | **PASS** | `200`, 4 gel pen products (`meta.total: 4`) |
| **Part 3.9** `GET /api/v1/inventory/60000000-0000-4000-8000-000000000001` | **PASS** | `200`, `availableStock: 45, inStock: true, isLowStock: false` |
| **Part 3.10** `GET /api/v1/seller/products` (no headers) | **PASS** | `401`, `UNAUTHORIZED` |
| **Part 3.11** `GET /api/v1/seller/products` (`role: customer`) | **PASS** | `403`, `FORBIDDEN` |
| **Part 3.12** `GET /sitemap.xml` | **PASS** | `200`, `application/xml`, 107 lines, `unpublished-draft-sketchbook` absent |
| **Part 3.13** Wishlist cross-user isolation | **PASS** | C1 add `201`, C2 delete `404 NOT_FOUND`, owner C1 delete `200` |
| **Part 3.14** Non-buyer `POST` review | **PASS** | `403 FORBIDDEN` (`Only verified buyers with a delivered order...`) |
| **Part 3.15** 3 real `.jpg` photos on frontend host | **PASS** | `notebook-dotgrid.jpg`, `pens-gel.jpg`, `desk-clips.jpg` -> `200 OK`, `image/jpeg` |
| **Part 3.16** 3 API `imageUrl` paths on frontend host | **PASS** | `/assets/product-notebook.jpg` (`200`, `image/jpeg`), `/assets/products/bunny-gel-pen-set-6.svg` (`200`, `image/svg+xml`), `/assets/products/calligraphy-starter-gift-box.svg` (`200`, `image/svg+xml`) |

**Totals:** 26 PASS, 0 FAIL.

---

## Problems Found

1. **Mismatched / duplicate product photos in the 30 `.jpg` files (left unchanged per instructions):**
   - `pen-fountain.jpg` shows pencils (duplicate of `pencils-hb.jpg`).
   - `pencil-mechanical.jpg`, `highlighters-pastel.jpg`, and `brush-pens.jpg` are duplicates of `pens-gel.jpg`.
   - `stickers-aesthetic.jpg` shows a refrigerator door with magnets/photos; `stickers-planner.jpg` duplicates `stickers-sheet.jpg`.
   - `washi-pastel.jpg` duplicates `desk-organizer.jpg` (desk tray, not washi tape); `tape-masking.jpg` shows a shipping parcel box.
   - `case-box.jpg` shows soft unicorn zipper pouches; `art-watercolor.jpg` shows soft pastel chalk sticks; `art-sketchbook.jpg` shows an impasto painting; `art-acrylic.jpg` is mostly plain yellow background; `desk-sticky-notes.jpg` shows wooden blocks.
2. **Untracked scratch artifacts left in repo by the previous tool (`images:check` flagged 3 unexpected files):**
   - `client/public/assets/products/candidates.json`
   - `client/public/assets/products/search_candidates.py`
   - `client/public/assets/products/test_web.py`
   - `image_research/`
   *(Kept untracked and NOT committed to git.)*
3. **Cross-team handoffs remaining (not code failures):**
   - `inventory` RLS (`pol_inventory_tenant_write`) blocks `role = 'customer'` writes; M5 (`T5.3`) must call inventory helpers from a privileged server context or coordinate with M2.
   - Temporary `server/src/middleware/devAuth.js` must be swapped for M3's real auth guards.
