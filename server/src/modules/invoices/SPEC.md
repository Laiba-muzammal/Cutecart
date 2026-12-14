# Invoices Specification (T6.6)

- **Scope:** Generates downloadable PDF invoices (`GET /api/v1/invoices/:orderId`) via `pdf.js`.
- **Access Control:** Protected by `requireAuth` and `withTenantContext` — customers can download only their own orders; `seller`/`staff` can download orders belonging to their store.
- **Totals & Currency:** Uses persisted database values (`subtotal_pkr`, `discount_pkr`, `shipping_pkr`, `tax_pkr`, `total_pkr`) in `PKR`.
