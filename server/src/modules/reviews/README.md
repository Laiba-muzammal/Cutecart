# Reviews Module (`server/src/modules/reviews`) — T7.3

**Owner:** M4 (Catalogue, Inventory, Product Data, Storefront)  
**Backup Partner:** M3  
**Endpoints:**
- `GET /api/v1/products/:id/reviews` — Public paginated list of reviews for a published product
- `POST /api/v1/products/:id/reviews` — Verified-buyer-only review submission (rating 1–5, XSS-stripped text)

## Security & Rules
- Verified buyers only: server queries `orders` + `order_items` for `status = 'delivered'` belonging to `req.user.userId`. Non-buyers receive `403 FORBIDDEN`.
- One review per user per product (`409 CONFLICT` on duplicate).
- Strips `<script>`, `<style>`, and all HTML tags on the server; React renders review text as plain text.
