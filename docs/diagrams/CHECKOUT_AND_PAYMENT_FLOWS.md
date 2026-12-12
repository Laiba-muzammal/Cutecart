
# CuteCart Checkout and Payment Flows

These diagrams describe the proposed checkout and payment workflows for the CuteCart marketplace. They are design documentation and do not claim that these workflows are currently implemented.

## 5. Customer Checkout Activity Diagram

Shows the expected sequence of activities when a customer proceeds from cart to checkout.

```mermaid
flowchart TD
    Start([Customer starts checkout])
    Cart[Review shopping cart]
    Submit[Submit checkout details]
    Validate{Cart and details valid?}
    Stock{Products in stock?}
    Error[Show validation or stock error]
    Total[Calculate order total]
    Order[Create pending order]
    Payment[Start payment process]
    Confirmation[Show payment instructions]
    End([Checkout process continues to payment])

    Start --> Cart
    Cart --> Submit
    Submit --> Validate
    Validate -->|No| Error
    Validate -->|Yes| Stock
    Stock -->|No| Error
    Stock -->|Yes| Total
    Total --> Order
    Order --> Payment
    Payment --> Confirmation
    Confirmation --> End
    Error --> Cart
```

## 6. Payment Processing Sequence Diagram

Shows the proposed interaction between the customer, frontend, backend, database, and an external payment provider.

```mermaid
sequenceDiagram
    actor Customer
    participant UI as React Frontend
    participant API as Express API
    participant DB as PostgreSQL
    participant Provider as Payment Provider

    Customer->>UI: Confirm payment
    UI->>API: Submit payment request
    API->>DB: Retrieve pending order
    DB-->>API: Order details

    API->>API: Validate amount and order status
    API->>Provider: Create payment request
    Provider-->>API: Payment reference / redirect URL
    API-->>UI: Return payment instructions
    UI-->>Customer: Redirect to provider

    Customer->>Provider: Complete payment
    Provider->>API: Send payment webhook
    API->>API: Verify webhook authenticity
    API->>DB: Check webhook event for duplicates

    alt New valid payment event
        API->>DB: Update payment and order status
        DB-->>API: Transaction committed
        API-->>Provider: Acknowledge webhook
    else Duplicate or invalid event
        API-->>Provider: Reject or safely acknowledge event
    end
```

### Important Design Notes

- The checkout workflow should validate the cart, customer details, store ownership, and product availability.
- Inventory should be reserved transactionally to prevent overselling.
- Orders should remain pending until payment confirmation is verified.
- Payment webhook events should be verified and processed idempotently.
- The payment provider is a generic external component; no specific provider integration is claimed.
- Actual implementation should follow the project's database schema and API contracts.
