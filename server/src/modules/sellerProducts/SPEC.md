# Module Specification: Seller Product CRUD (`server/src/modules/sellerProducts`)

**Owner:** M4  
**Task:** T4.3 (Seller product CRUD & image upload)

---

## 1. Ownership & Multi-Tenant Isolation

- **Temporary Auth Stand-in:** `devAuth` (`server/src/middleware/devAuth.js`) populates `req.user` from `x-user-id`, `x-role`, `x-tenant-id`, and `x-store-id`. Only `seller` and `staff` roles with a valid `storeId` are permitted (`401` if unauthenticated, `403` for `customer`).
- **Ownership Check:** Every `GET`, `POST`, `PATCH`, and `DELETE` derives `(tenant_id, store_id)` strictly from `req.user` and executes under `withTenantContext(pool, req.user, ...)`. Attempting to update or delete another store's product returns `404 NOT_FOUND`.

---

## 2. Image Upload Validation

`POST /api/v1/seller/products/upload` accepts raw binary (`image/jpeg`, `image/png`, `image/webp`) or JSON `{ mimeType, dataBase64 }`:
- **Magic-byte verification:** Inspects file header bytes (`FF D8 FF` for JPEG, `89 50 4E 47` for PNG, `RIFF....WEBP` for WebP). Rejects mismatched or disallowed types (e.g. `.txt`, `.svg`, `.exe`) with `400 VALIDATION_ERROR`.
- **Size limit:** Rejects payloads > 2 MB.
- **Resizing:** Uses `sharp` (if installed) to resize to `<= 800x800` inside `client/public/assets/uploads/<uuid>.<ext>`.
