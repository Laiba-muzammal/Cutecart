# CuteCart Database Overview

## 1. Purpose

CuteCart uses PostgreSQL as its relational database. The database supports a multi-tenant stationery marketplace where independent sellers manage their stores and customers purchase products.

This document provides a high-level overview of the database structure, its major domains, and important data-integrity principles.

The detailed entity relationships and database requirements are maintained separately in [`REQUIREMENTS_AND_ERD.md`](../database/REQUIREMENTS_AND_ERD.md). That document remains the authoritative source for the detailed ERD.

## 2. Database Technology

- **Database:** PostgreSQL 16
- **Data model:** Relational
- **Primary identifiers:** UUIDs
- **Monetary values:** PKR, stored using appropriate numeric precision
- **Tenant isolation:** PostgreSQL Row-Level Security (RLS)
- **Schema management:** Versioned SQL migrations

## 3. Database Domains

The database contains 25 tables, organized into the following logical domains.

### 3.1 Identity and Tenancy

**Tables:**
- `tenants`
- `users`
- `stores`
- `memberships`
- `user_sessions`

**Responsibility:** Manages user identity, tenant ownership, store membership, and user sessions.

### 3.2 Product Catalogue

**Tables:**
- `categories`
- `products`
- `variants`

**Responsibility:** Manages product classification, product information, and product variations.

### 3.3 Inventory and Shopping

**Tables:**
- `inventory`
- `inventory_reservations`
- `carts`
- `cart_items`
- `coupons`

**Responsibility:** Handles stock tracking, inventory reservations, shopping carts, and discount coupons.

### 3.4 Orders and Fulfillment

**Tables:**
- `orders`
- `order_items`
- `order_status_history`
- `payments`
- `payment_webhook_events`
- `shipments`
- `refunds`

**Responsibility:** Manages the order lifecycle, payment records, shipment tracking, and refunds.

### 3.5 Customer and Platform Services

**Tables:**
- `addresses`
- `reviews`
- `notifications`
- `audit_log`

**Responsibility:** Stores customer addresses, product reviews, notifications, and audit history.

### 3.6 Database Operations

**Table:**
- `schema_migrations`

**Responsibility:** Tracks database schema migrations that have been applied.

**Note:** Wishlist functionality currently exists in frontend state. There is no separate wishlist table in the current 25-table database schema.

## 4. High-Level Database Organization

```mermaid
flowchart TB
    subgraph Identity["Identity and Tenancy"]
        TENANTS["tenants"]
        USERS["users"]
        STORES["stores"]
        MEMBERSHIPS["memberships"]
        SESSIONS["user_sessions"]
    end

    subgraph Catalogue["Product Catalogue"]
        CATEGORIES["categories"]
        PRODUCTS["products"]
        VARIANTS["variants"]
    end

    subgraph Shopping["Inventory and Shopping"]
        INVENTORY["inventory"]
        RESERVATIONS["inventory_reservations"]
        CARTS["carts"]
        CARTITEMS["cart_items"]
        COUPONS["coupons"]
    end

    subgraph Commerce["Orders and Fulfillment"]
        ORDERS["orders"]
        ORDERITEMS["order_items"]
        HISTORY["order_status_history"]
        PAYMENTS["payments"]
        WEBHOOKS["payment_webhook_events"]
        SHIPMENTS["shipments"]
        REFUNDS["refunds"]
    end

    subgraph Platform["Customer and Platform Services"]
        ADDRESSES["addresses"]
        REVIEWS["reviews"]
        NOTIFICATIONS["notifications"]
        AUDIT["audit_log"]
    end

    MIGRATIONS["schema_migrations"]

    TENANTS --> STORES
    USERS --> MEMBERSHIPS
    STORES --> MEMBERSHIPS
    STORES --> PRODUCTS
    CATEGORIES --> PRODUCTS
    PRODUCTS --> VARIANTS
    VARIANTS --> INVENTORY
    STORES --> CARTS
    CARTS --> CARTITEMS
    CARTITEMS --> VARIANTS
    STORES --> ORDERS
    ORDERS --> ORDERITEMS
    ORDERITEMS --> VARIANTS
    ORDERS --> HISTORY
    ORDERS --> PAYMENTS
    PAYMENTS --> WEBHOOKS
    ORDERS --> SHIPMENTS
    PAYMENTS --> REFUNDS
```

*This is a logical domain overview, not a replacement for the detailed foreign-key ERD. The detailed ERD and SQL migrations define the authoritative relationships.*

## 5. Multi-Tenant Data Isolation

CuteCart is designed around tenant and store-level data separation.

Key principles:

1. Each store belongs to a tenant.
2. Store-owned records are associated with their owning store.
3. Products, inventory, carts, and orders are store-scoped.
4. Composite foreign-key constraints help prevent references across different stores.
5. PostgreSQL Row-Level Security provides an additional database-level tenant-isolation boundary.
6. The application must derive the active store from the authenticated user's authorized context rather than trusting a client-supplied store identifier.

## 6. Important Data Integrity Rules

- **Referential integrity:** Foreign keys maintain valid relationships between records.
- **Store isolation:** Composite constraints help prevent cross-store data references.
- **Inventory safety:** Inventory reservations help prevent overselling.
- **Payment reliability:** Webhook event records support duplicate-event detection.
- **Auditability:** Audit records provide a history of important platform actions.
- **Migration tracking:** The migration table records database schema changes.

## 7. Transaction and Checkout Considerations

A checkout workflow should coordinate the relevant database operations so that inconsistent orders and stock changes are avoided.

The intended workflow includes:

1. Validate the customer's cart.
2. Verify product availability.
3. Reserve the required inventory.
4. Create the order and its order items.
5. Record payment-related information.
6. Update order and inventory state after the payment outcome.

These operations must use appropriate database transactions and failure-handling rules.

The v1 design supports one store per cart and order. Multi-store checkout is a future extension.

## 8. Database Migrations

Database schema changes are managed through versioned SQL migrations.

Migration files are responsible for introducing, updating, or reversing database structures in a controlled way.

The `schema_migrations` table tracks migration versions applied to the database.

Existing database migration files and database documentation should be treated as the source of truth when making schema changes.

## 9. Current Implementation Notes

The database schema provides the data model for the wider marketplace.

However, the presence of a table does not necessarily mean that its complete business workflow is exposed through the current backend API.

For example, full catalogue management, persistent cart operations, checkout, payments, shipments, and refunds must be evaluated against their actual backend route and service implementations before being described as fully operational.

The frontend currently maintains cart and wishlist state in React context; this overview does not claim that wishlist data is persisted in PostgreSQL.

## 10. Related Documentation

- [Database Requirements and ERD](../database/REQUIREMENTS_AND_ERD.md)
- [Database Extension Plan](../database/EXTENSION_PLAN.md)
- [Database Query Performance Evidence](../database/EXPLAIN_PROOF.md)
- [Backup and Recovery Procedures](../operations/BACKUP_AND_RECOVERY.md)
