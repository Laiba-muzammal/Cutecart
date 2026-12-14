# Accessibility Report (T7.6)

**Owner:** M6 | **Date:** 2026-12-12 | **Target:** WCAG 2.1 AA, Lighthouse Accessibility 90+ on Home, Shop and Product

## How it was tested

- Lighthouse 13 (accessibility category), headless Chrome, `npm run dev` client + real API and seeded database.
- Store pages tested with a seller/staff session cookie, customer pages with a customer session.
- Screenshots checked at desktop (1280 px) and mobile (390 px) widths.
- Colour contrast calculated with the WCAG formula before changing the theme colour.

Re-run after M4's and M5's pages are merged:
`npx lighthouse http://localhost:5173/shop --only-categories=accessibility --chrome-flags="--headless=new"`

## Scores (main + M6 changes)

| Page | Owner | Score | Remaining issues |
|---|---|---|---|
| Home `/` | shared / M4 cards | **94** | Product card icon buttons have no name (M4) |
| Shop `/shop` | M4 | **87** | Product card buttons, sort `<select>` has no label, card title heading level (M4) |
| Product `/product/:id` | M4 | not in `main` yet | Test after M4's PR is merged |
| Categories `/categories` | M4 | 98 | Card titles use `h3` straight after `h1` (M4) |
| Cart `/cart` | M5 | 100 | — |
| Login `/login` | M3 | 90 | Show-password button has no name and is smaller than 24×24 px (M3) |
| Messages `/notifications` | M6 | **100** | — |
| Returns `/returns-centre` | M6 | **100** | — |
| Orders to ship `/store/fulfillment` | M6 | **100** | — |
| Return requests `/store/returns` | M6 | **100** | — |
| Store reports `/store/reports` | M6 | **100** | — |

## Fixed by M6 (UX shell, affects every page)

1. **Theme colours were never generated.** Tailwind v4 does not read `tailwind.config.ts` unless the CSS says so, so `bg-primary`, `text-primary`, `border-primary` produced nothing and default buttons had no background. Added `@config '../tailwind.config.ts';` to `index.css` (after the font imports, so fonts still load).
2. **Colour contrast.** The brand pink `hsl(340 80% 65%)` gave white text only **3.18:1** (AA needs 4.5:1). Changed `--primary`, `--ring`, `--sidebar-primary` to `hsl(340 75% 45%)`: white on pink **5.55:1**, pink on page background **5.18:1**, pink on light-pink **4.5:1**. Gradients and chart colours were not changed.
3. **Navbar:** icon links now have names ("Wishlist", "Cart"); menu button has `aria-expanded`, `aria-controls` and an "Open/Close menu" label; no more `<button>` inside `<a>`; current page is marked (`NavLink`); links change with the user's role.
4. **Skip link:** "Skip to main content" appears on keyboard focus; `<main id="main-content">`.
5. **Footer:** social links have names; column titles are `h2` instead of `h4` (same look), decorative icons hidden from screen readers.
6. **Error boundary:** a crash in one page shows a friendly message instead of a blank screen; it resets on navigation.
7. **Loading / empty / error states:** shared components with `role="status"` / `role="alert"` so screen readers announce them.

## For other owners (exact fixes)

**M4 — `ProductCard.jsx`, `Shop.jsx`, `Categories.jsx`**
- Wishlist heart button: add `aria-label={inWishlist ? \`Remove ${name} from wishlist\` : \`Add ${name} to wishlist\`}` and `aria-pressed={inWishlist}`; icon `aria-hidden="true"`.
- Add-to-cart icon button: `aria-label={\`Add ${name} to cart\`}`.
- Shop sort `<select>`: add `<label htmlFor="sort" className="sr-only">Sort products</label>` and `id="sort"`.
- Card titles: `h3` → `h2` with the same classes (there is no `h2` between the page `h1` and the cards).

**M3 — `Login.jsx`**
- Show-password button: `aria-label={show ? "Hide password" : "Show password"}`, `aria-pressed={show}`, and at least `h-6 w-6` (24×24 px) click area.

## Follow-up fixes applied & verified (`2026-12-14`)

- **M4 (`ProductCard.jsx`, `Shop.jsx`, `CategoryCard.jsx`, `ProductDetail.jsx`):** Added `aria-pressed` & remove/add `aria-label` on wishlist button, `aria-hidden="true"` on decorative icons, explicit `<label htmlFor="shop-sort" className="sr-only">Sort products</label>` + `aria-label="Search stationery"`, updated card/filter headings (`h3` → `h2`), and fixed `ProductDetail.jsx` color-contrast ratios (`text-foreground` category/store pills, `text-emerald-700`/`text-amber-700` stock text, `bg-primary text-primary-foreground` active variant button).
- **M3 (`Login.jsx`):** Added `aria-pressed={showPassword}`, `aria-hidden="true"` on icons, and expanded show-password button target to `h-7 w-7` (`28×28 px`).
- **Lighthouse Accessibility Re-Audit (`2026-12-14`, headless Chrome against `http://localhost:5173`):**
  - Home `/`: **100** (was 94)
  - Shop `/shop`: **100** (was 87)
  - Product `/product/stickers-2920`: **100** (was untested, 96 pre-contrast fix → 100)
  - Categories `/categories`: **100** (was 98)
  - Login `/login`: **100** (was 90)

## Keyboard checklist (manual)

- [x] Tab order follows the screen (navbar → main → footer); skip link is first.
- [x] Every M6 button and link is reachable and shows a focus ring.
- [x] Mobile menu opens/closes with Enter/Space and announces its state.
- [x] Forms have visible labels; help text is linked with `aria-describedby`.
- [x] Tables have captions and column headers (`scope="col"`).
- [x] Spinners stop when the user prefers reduced motion (`motion-reduce:animate-none`).

## Other problem found while testing (not accessibility)

**M3 login gives every seller and staff member the `customer` role.** `auth.service.js` → `login()` joins `memberships` through the RLS-protected app pool without setting `app.current_user_id`, so PostgreSQL returns no membership rows and `role` falls back to `customer`, `tenantId` to `null`. Result: no seller or staff can use the admin console or any store page. Reproduce: log in as `staff.paperpetal@cutecart.pk`, then `GET /api/v1/auth/me` shows `"role":"customer"`. Fix (M3/M2): read the membership after the password check inside `withTenantContext(pool, { userId: user.id, role: 'customer' }, ...)` (the policy allows `user_id = app_current_user_id()`), or with a `SECURITY DEFINER` lookup function.
