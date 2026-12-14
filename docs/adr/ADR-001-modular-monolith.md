# ADR-001: Modular Monolith Backend Architecture

- **Status:** Accepted
- **Date:** 2026-12-11
- **Context:** Six team members needed to develop Auth, Catalogue, Inventory, Cart/Checkout/Orders, Payments, Fulfillment, Returns, Invoices, Reports, and Notifications in parallel within a single semester.
- **Decision:** Build one Node.js + Express application (`server/src/app.js`) split into bounded feature modules (`server/src/modules/<domain>/`) communicating through explicit service calls and in-process `EventEmitter` buses (`inventoryEvents`, `orderEvents`, `paymentEvents`, `shipmentEvents`) rather than separate microservices.
- **Consequences:**
  - Single deployment unit, shared PostgreSQL transaction boundaries (e.g., atomic checkout + inventory decrement), and zero network serialization overhead between modules.
  - Modules remain cleanly decoupled behind domain folders, OpenAPI specs, and event contracts so any domain can be extracted later if scale demands it.
