# Fulfillment Specification (T6.4)

- **Scope:** Shipment creation, mock carrier booking (`TCS-PK-...`), and store-staff status progression (`pending → packed → shipped → in_transit → delivered`, plus `failed`).
- **Order Sync:** Creating a shipment moves `confirmed` order → `processing`; moving shipment to `shipped` or `delivered` advances `orders.status` and writes `order_status_history`.
- **COD Settlement:** Moving a shipment to `delivered` marks the order's `pending` COD payment as `completed`.
- **Events:** Emits `shipment.shipped` and `shipment.delivered` on `shipmentEvents` for M6 notifications.
