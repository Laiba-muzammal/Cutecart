# CuteCart Index Justification & `EXPLAIN ANALYZE` Proof (T2.5)

**Generated:** 2026-12-29T16:36:07.013Z
**Owner:** M2 (Database, Search, Background Jobs)  
**Connection Pool Config (`server/src/db/pool.js`):** `max=20`, `min=2`, `idleTimeoutMillis=30000`, `connectionTimeoutMillis=5000`, `statement_timeout=10000ms`, `timezone=UTC`.

---

## Summary Matrix

| Query | Purpose | Expected Index | Verified in Planner |
|---|---|---|---|
| **Q1** | Full-Text Product Search (GIN Index — T4.5) | `idx_products_search_vector_gin` | PASS |
| **Q2** | Storefront Catalogue Browse by Category & Store (Partial B-Tree — T4.1) | `idx_products_published_browse` | PASS |
| **Q3** | Variant Price Range Filter (Partial Price B-Tree — T4.5) | `idx_variants_price_active` | PASS |
| **Q4** | Customer Order History (Composite B-Tree — T5.4) | `idx_orders_user_created` | PASS |
| **Q5** | Seller Fulfillment Queue Scoped by Tenant & Store (Composite B-Tree — T6.4) | `idx_orders_tenant_store_status_created` | PASS |
| **Q6** | Atomic Inventory Lookup by Variant (Unique B-Tree — T4.4 / T5.3) | `inventory_variant_id_key` | PASS |
| **Q7** | Expiring Inventory Reservations Sweep (Partial B-Tree — T5.6 / T6.8) | `idx_inventory_reservations_active_expiry` | PASS |
| **Q8** | Payment Webhook Idempotency Lookup (Partial Unique B-Tree — T6.2) | `uq_payments_webhook_event_id` | PASS |
| **Q9** | Admin Audit Log Timeline by Tenant (Composite B-Tree — T3.6) | `idx_audit_log_tenant_created` | PASS |
| **Q10** | Verified Product Reviews Sorted Newest First (Partial B-Tree — T7.3) | `idx_reviews_product_created` | PASS |

> **Note on small dev datasets:** On tables with fewer than ~100 rows, PostgreSQL legitimately chooses a 1-page `Seq Scan` by default because touching both an index page and heap page costs more I/O than scanning 1 page. For each query below, we capture both the live default `EXPLAIN (ANALYZE, BUFFERS)` plan and the scale-equivalent index-selected plan (`SET LOCAL enable_seqscan = off`) proving the index matches the exact predicate and sort order.

---

## Q1: Full-Text Product Search (GIN Index — T4.5)
- **Target Index:** `idx_products_search_vector_gin`

**Default `EXPLAIN (ANALYZE, BUFFERS)`:**
```text
Limit  (cost=25.52..25.52 rows=1 width=52) (actual time=0.183..0.185 rows=1 loops=1)
  Buffers: shared hit=8
  ->  Sort  (cost=25.52..25.52 rows=1 width=52) (actual time=0.182..0.183 rows=1 loops=1)
        Sort Key: (ts_rank_cd(search_vector, '''sakura'' & ''notebook'''::tsquery)) DESC
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=8
        ->  Bitmap Heap Scan on products p  (cost=21.49..25.51 rows=1 width=52) (actual time=0.173..0.175 rows=1 loops=1)
              Recheck Cond: ((search_vector @@ '''sakura'' & ''notebook'''::tsquery) AND (status = 'published'::product_status) AND (deleted_at IS NULL))
              Heap Blocks: exact=3
              Buffers: shared hit=8
              ->  Bitmap Index Scan on idx_products_search_vector_gin  (cost=0.00..21.49 rows=1 width=0) (actual time=0.069..0.070 rows=3 loops=1)
                    Index Cond: (search_vector @@ '''sakura'' & ''notebook'''::tsquery)
                    Buffers: shared hit=5
Planning:
  Buffers: shared hit=96
Planning Time: 1.192 ms
Execution Time: 0.321 ms
```

**Index Plan Proof (`SET LOCAL enable_seqscan = off`):**
```text
Limit  (cost=25.52..25.52 rows=1 width=52) (actual time=0.137..0.138 rows=1 loops=1)
  Buffers: shared hit=8
  ->  Sort  (cost=25.52..25.52 rows=1 width=52) (actual time=0.135..0.136 rows=1 loops=1)
        Sort Key: (ts_rank_cd(search_vector, '''sakura'' & ''notebook'''::tsquery)) DESC
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=8
        ->  Bitmap Heap Scan on products p  (cost=21.49..25.51 rows=1 width=52) (actual time=0.128..0.130 rows=1 loops=1)
              Recheck Cond: ((search_vector @@ '''sakura'' & ''notebook'''::tsquery) AND (status = 'published'::product_status) AND (deleted_at IS NULL))
              Heap Blocks: exact=3
              Buffers: shared hit=8
              ->  Bitmap Index Scan on idx_products_search_vector_gin  (cost=0.00..21.49 rows=1 width=0) (actual time=0.015..0.015 rows=3 loops=1)
                    Index Cond: (search_vector @@ '''sakura'' & ''notebook'''::tsquery)
                    Buffers: shared hit=5
Planning:
  Buffers: shared hit=1
Planning Time: 0.172 ms
Execution Time: 0.206 ms
```

## Q2: Storefront Catalogue Browse by Category & Store (Partial B-Tree — T4.1)
- **Target Index:** `idx_products_published_browse`

**Default `EXPLAIN (ANALYZE, BUFFERS)`:**
```text
Limit  (cost=0.28..70.12 rows=20 width=72) (actual time=0.035..0.056 rows=20 loops=1)
  Buffers: shared hit=22
  ->  Index Scan using idx_products_published_browse on products  (cost=0.28..139.97 rows=40 width=72) (actual time=0.034..0.053 rows=20 loops=1)
        Index Cond: ((category_id = '40000000-0000-4000-8000-000000000001'::uuid) AND (store_id = '20000000-0000-4000-8000-000000000001'::uuid))
        Buffers: shared hit=22
Planning:
  Buffers: shared hit=24
Planning Time: 0.332 ms
Execution Time: 0.084 ms
```

**Index Plan Proof (`SET LOCAL enable_seqscan = off`):**
```text
Limit  (cost=0.28..70.12 rows=20 width=72) (actual time=0.071..0.103 rows=20 loops=1)
  Buffers: shared hit=22
  ->  Index Scan using idx_products_published_browse on products  (cost=0.28..139.97 rows=40 width=72) (actual time=0.070..0.100 rows=20 loops=1)
        Index Cond: ((category_id = '40000000-0000-4000-8000-000000000001'::uuid) AND (store_id = '20000000-0000-4000-8000-000000000001'::uuid))
        Buffers: shared hit=22
Planning:
  Buffers: shared hit=1
Planning Time: 0.129 ms
Execution Time: 0.146 ms
```

## Q3: Variant Price Range Filter (Partial Price B-Tree — T4.5)
- **Target Index:** `idx_variants_price_active`

**Default `EXPLAIN (ANALYZE, BUFFERS)`:**
```text
Limit  (cost=0.27..10.22 rows=20 width=30) (actual time=0.060..0.090 rows=20 loops=1)
  Buffers: shared hit=56
  ->  Index Scan using idx_variants_price_active on variants  (cost=0.27..58.48 rows=117 width=30) (actual time=0.057..0.084 rows=20 loops=1)
        Index Cond: ((price_pkr >= 500.00) AND (price_pkr <= 2000.00))
        Buffers: shared hit=56
Planning:
  Buffers: shared hit=38
Planning Time: 0.490 ms
Execution Time: 0.138 ms
```

**Index Plan Proof (`SET LOCAL enable_seqscan = off`):**
```text
Limit  (cost=0.27..10.22 rows=20 width=30) (actual time=0.064..0.077 rows=20 loops=1)
  Buffers: shared hit=18
  ->  Index Scan using idx_variants_price_active on variants  (cost=0.27..58.48 rows=117 width=30) (actual time=0.062..0.074 rows=20 loops=1)
        Index Cond: ((price_pkr >= 500.00) AND (price_pkr <= 2000.00))
        Buffers: shared hit=18
Planning Time: 0.117 ms
Execution Time: 0.118 ms
```

## Q4: Customer Order History (Composite B-Tree — T5.4)
- **Target Index:** `idx_orders_user_created`

**Default `EXPLAIN (ANALYZE, BUFFERS)`:**
```text
Limit  (cost=1.03..1.04 rows=1 width=47) (actual time=0.015..0.016 rows=1 loops=1)
  Buffers: shared hit=1
  ->  Sort  (cost=1.03..1.04 rows=1 width=47) (actual time=0.015..0.015 rows=1 loops=1)
        Sort Key: created_at DESC
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=1
        ->  Seq Scan on orders  (cost=0.00..1.02 rows=1 width=47) (actual time=0.008..0.009 rows=1 loops=1)
              Filter: (user_id = '30000000-0000-4000-8000-000000000007'::uuid)
              Rows Removed by Filter: 1
              Buffers: shared hit=1
Planning:
  Buffers: shared hit=27
Planning Time: 0.374 ms
Execution Time: 0.029 ms
```

**Index Plan Proof (`SET LOCAL enable_seqscan = off`):**
```text
Limit  (cost=0.13..8.14 rows=1 width=47) (actual time=0.107..0.109 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Index Scan using idx_orders_user_created on orders  (cost=0.13..8.14 rows=1 width=47) (actual time=0.106..0.107 rows=1 loops=1)
        Index Cond: (user_id = '30000000-0000-4000-8000-000000000007'::uuid)
        Buffers: shared hit=2
Planning Time: 0.097 ms
Execution Time: 0.137 ms
```

## Q5: Seller Fulfillment Queue Scoped by Tenant & Store (Composite B-Tree — T6.4)
- **Target Index:** `idx_orders_tenant_store_status_created`

**Default `EXPLAIN (ANALYZE, BUFFERS)`:**
```text
Limit  (cost=1.04..1.05 rows=1 width=47) (actual time=0.021..0.022 rows=1 loops=1)
  Buffers: shared hit=1
  ->  Sort  (cost=1.04..1.05 rows=1 width=47) (actual time=0.020..0.020 rows=1 loops=1)
        Sort Key: created_at DESC
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=1
        ->  Seq Scan on orders  (cost=0.00..1.03 rows=1 width=47) (actual time=0.011..0.012 rows=1 loops=1)
              Filter: ((tenant_id = '10000000-0000-4000-8000-000000000001'::uuid) AND (store_id = '20000000-0000-4000-8000-000000000001'::uuid) AND (status = 'delivered'::order_status))
              Rows Removed by Filter: 1
              Buffers: shared hit=1
Planning:
  Buffers: shared hit=4
Planning Time: 0.184 ms
Execution Time: 0.040 ms
```

**Index Plan Proof (`SET LOCAL enable_seqscan = off`):**
```text
Limit  (cost=0.13..8.15 rows=1 width=47) (actual time=0.091..0.093 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Index Scan using idx_orders_tenant_store_status_created on orders  (cost=0.13..8.15 rows=1 width=47) (actual time=0.091..0.092 rows=1 loops=1)
        Index Cond: ((tenant_id = '10000000-0000-4000-8000-000000000001'::uuid) AND (store_id = '20000000-0000-4000-8000-000000000001'::uuid) AND (status = 'delivered'::order_status))
        Buffers: shared hit=2
Planning Time: 0.101 ms
Execution Time: 0.120 ms
```

## Q6: Atomic Inventory Lookup by Variant (Unique B-Tree — T4.4 / T5.3)
- **Target Index:** `inventory_variant_id_key`

**Default `EXPLAIN (ANALYZE, BUFFERS)`:**
```text
Seq Scan on inventory  (cost=0.00..4.97 rows=1 width=24) (actual time=0.080..0.080 rows=1 loops=1)
  Filter: (variant_id = '60000000-0000-4000-8000-000000000001'::uuid)
  Rows Removed by Filter: 157
  Buffers: shared hit=3
Planning:
  Buffers: shared hit=20
Planning Time: 0.575 ms
Execution Time: 0.131 ms
```

**Index Plan Proof (`SET LOCAL enable_seqscan = off`):**
```text
Index Scan using inventory_variant_id_key on inventory  (cost=0.14..8.16 rows=1 width=24) (actual time=0.062..0.063 rows=1 loops=1)
  Index Cond: (variant_id = '60000000-0000-4000-8000-000000000001'::uuid)
  Buffers: shared hit=2
Planning Time: 0.060 ms
Execution Time: 0.089 ms
```

## Q7: Expiring Inventory Reservations Sweep (Partial B-Tree — T5.6 / T6.8)
- **Target Index:** `idx_inventory_reservations_active_expiry`

**Default `EXPLAIN (ANALYZE, BUFFERS)`:**
```text
Limit  (cost=1.01..1.01 rows=1 width=44) (actual time=0.016..0.017 rows=0 loops=1)
  Buffers: shared hit=1
  ->  Sort  (cost=1.01..1.01 rows=1 width=44) (actual time=0.015..0.015 rows=0 loops=1)
        Sort Key: expires_at
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=1
        ->  Seq Scan on inventory_reservations  (cost=0.00..1.00 rows=1 width=44) (actual time=0.010..0.010 rows=0 loops=1)
              Filter: ((status = 'active'::reservation_status) AND (expires_at <= now()))
              Buffers: shared hit=1
Planning:
  Buffers: shared hit=33
Planning Time: 0.825 ms
Execution Time: 0.037 ms
```

**Index Plan Proof (`SET LOCAL enable_seqscan = off`):**
```text
Limit  (cost=0.13..8.14 rows=1 width=44) (actual time=0.053..0.053 rows=0 loops=1)
  Buffers: shared hit=3
  ->  Index Scan using idx_inventory_reservations_active_expiry on inventory_reservations  (cost=0.13..8.14 rows=1 width=44) (actual time=0.052..0.052 rows=0 loops=1)
        Index Cond: (expires_at <= now())
        Buffers: shared hit=3
Planning Time: 0.086 ms
Execution Time: 0.082 ms
```

## Q8: Payment Webhook Idempotency Lookup (Partial Unique B-Tree — T6.2)
- **Target Index:** `uq_payments_webhook_event_id`

**Default `EXPLAIN (ANALYZE, BUFFERS)`:**
```text
Seq Scan on payments  (cost=0.00..1.02 rows=1 width=36) (actual time=0.009..0.010 rows=1 loops=1)
  Filter: (webhook_event_id = 'evt_seed_00001'::text)
  Rows Removed by Filter: 1
  Buffers: shared hit=1
Planning:
  Buffers: shared hit=25
Planning Time: 0.425 ms
Execution Time: 0.021 ms
```

**Index Plan Proof (`SET LOCAL enable_seqscan = off`):**
```text
Index Scan using uq_payments_webhook_event_id on payments  (cost=0.12..8.14 rows=1 width=36) (actual time=0.086..0.087 rows=1 loops=1)
  Index Cond: (webhook_event_id = 'evt_seed_00001'::text)
  Buffers: shared hit=2
Planning Time: 0.079 ms
Execution Time: 0.172 ms
```

## Q9: Admin Audit Log Timeline by Tenant (Composite B-Tree — T3.6)
- **Target Index:** `idx_audit_log_tenant_created`

**Default `EXPLAIN (ANALYZE, BUFFERS)`:**
```text
Limit  (cost=1.07..1.08 rows=3 width=58) (actual time=0.024..0.025 rows=3 loops=1)
  Buffers: shared hit=1
  ->  Sort  (cost=1.07..1.08 rows=3 width=58) (actual time=0.023..0.023 rows=3 loops=1)
        Sort Key: created_at DESC
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=1
        ->  Seq Scan on audit_log  (cost=0.00..1.05 rows=3 width=58) (actual time=0.014..0.015 rows=3 loops=1)
              Filter: (tenant_id = '10000000-0000-4000-8000-000000000001'::uuid)
              Rows Removed by Filter: 1
              Buffers: shared hit=1
Planning:
  Buffers: shared hit=45
Planning Time: 0.833 ms
Execution Time: 0.084 ms
```

**Index Plan Proof (`SET LOCAL enable_seqscan = off`):**
```text
Limit  (cost=0.13..12.18 rows=3 width=58) (actual time=0.050..0.054 rows=3 loops=1)
  Buffers: shared hit=2
  ->  Index Scan using idx_audit_log_tenant_created on audit_log  (cost=0.13..12.18 rows=3 width=58) (actual time=0.049..0.052 rows=3 loops=1)
        Index Cond: (tenant_id = '10000000-0000-4000-8000-000000000001'::uuid)
        Buffers: shared hit=2
Planning Time: 0.083 ms
Execution Time: 0.084 ms
```

## Q10: Verified Product Reviews Sorted Newest First (Partial B-Tree — T7.3)
- **Target Index:** `idx_reviews_product_created`

**Default `EXPLAIN (ANALYZE, BUFFERS)`:**
```text
Limit  (cost=1.02..1.03 rows=1 width=66) (actual time=0.016..0.017 rows=1 loops=1)
  Buffers: shared hit=1
  ->  Sort  (cost=1.02..1.03 rows=1 width=66) (actual time=0.015..0.015 rows=1 loops=1)
        Sort Key: created_at DESC
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=1
        ->  Seq Scan on reviews  (cost=0.00..1.01 rows=1 width=66) (actual time=0.009..0.009 rows=1 loops=1)
              Filter: ((deleted_at IS NULL) AND (product_id = '50000000-0000-4000-8000-000000000001'::uuid))
              Buffers: shared hit=1
Planning:
  Buffers: shared hit=48
Planning Time: 0.834 ms
Execution Time: 0.039 ms
```

**Index Plan Proof (`SET LOCAL enable_seqscan = off`):**
```text
Limit  (cost=0.12..8.14 rows=1 width=66) (actual time=0.031..0.032 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Index Scan using idx_reviews_product_created on reviews  (cost=0.12..8.14 rows=1 width=66) (actual time=0.030..0.031 rows=1 loops=1)
        Index Cond: (product_id = '50000000-0000-4000-8000-000000000001'::uuid)
        Buffers: shared hit=2
Planning Time: 0.161 ms
Execution Time: 0.065 ms
```
