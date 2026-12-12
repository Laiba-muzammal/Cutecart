# CuteCart Actor Use Cases

## 1. Introduction

CuteCart is a multi-tenant stationery marketplace with three primary actor categories:

1. Customer
2. Store Owner / Staff
3. Platform Administrator

Each actor interacts with the system according to their responsibilities and permissions.

## 2. Actors and Responsibilities

### 2.1 Customer

A customer uses CuteCart to discover stationery products, manage shopping activities, and interact with stores.

**Main use cases:**
- Register an account.
- Log in and manage account access.
- Browse the marketplace.
- Search and filter products.
- View product details.
- Add products to the shopping cart.
- Manage wishlist items.
- Proceed through the checkout process.
- View order information.
- Manage account addresses.
- Submit product reviews.
- Receive notifications.

### 2.2 Store Owner / Staff

A store owner manages an independent store. Authorized staff members can perform store operations according to their assigned permissions.

**Main use cases:**
- Access the store dashboard.
- Manage store information.
- Manage product listings.
- Manage product variants.
- Manage categories.
- Manage inventory.
- View and manage store orders.
- Track order status.
- Manage fulfillment activities.
- View store-related information.
- Manage staff membership and invitations, where authorized.

### 2.3 Platform Administrator

A platform administrator oversees the marketplace and performs platform-level administrative activities.

**Main use cases:**
- Access the administration console.
- Create and manage stores.
- Suspend stores when required.
- Manage staff invitations and memberships.
- Review platform audit logs.
- Monitor platform-level activity.
- Oversee tenant and store access.

## 3. Actor Use-Case Diagram

```mermaid
flowchart LR
    CUSTOMER["Customer"]
    SELLER["Store Owner / Staff"]
    ADMIN["Platform Administrator"]

    subgraph SYSTEM["CuteCart Marketplace"]
        direction TB

        subgraph CUSTOMER_UC["Customer Activities"]
            C1(["Register / Log In"])
            C2(["Browse Products"])
            C3(["Search and Filter"])
            C4(["View Product Details"])
            C5(["Manage Cart and Wishlist"])
            C6(["Checkout and Place Order"])
            C7(["View Orders"])
            C8(["Manage Addresses"])
            C9(["Submit Reviews"])
            C10(["Receive Notifications"])
        end

        subgraph SELLER_UC["Store Management"]
            S1(["Access Store Dashboard"])
            S2(["Manage Store Information"])
            S3(["Manage Products and Variants"])
            S4(["Manage Categories"])
            S5(["Manage Inventory"])
            S6(["Manage Store Orders"])
            S7(["Manage Fulfillment"])
            S8(["Manage Staff Memberships"])
        end

        subgraph ADMIN_UC["Platform Administration"]
            A1(["Access Admin Console"])
            A2(["Create and Manage Stores"])
            A3(["Suspend Stores"])
            A4(["Manage Staff Invitations"])
            A5(["Review Audit Logs"])
            A6(["Monitor Platform Activity"])
        end
    end

    CUSTOMER --> C1
    CUSTOMER --> C2
    CUSTOMER --> C3
    CUSTOMER --> C4
    CUSTOMER --> C5
    CUSTOMER --> C6
    CUSTOMER --> C7
    CUSTOMER --> C8
    CUSTOMER --> C9
    CUSTOMER --> C10

    SELLER --> S1
    SELLER --> S2
    SELLER --> S3
    SELLER --> S4
    SELLER --> S5
    SELLER --> S6
    SELLER --> S7
    SELLER --> S8

    ADMIN --> A1
    ADMIN --> A2
    ADMIN --> A3
    ADMIN --> A4
    ADMIN --> A5
    ADMIN --> A6
```

## 4. Actor Permission Boundaries

### Customer
- Can access customer-facing marketplace functionality.
- Can manage their own account and shopping activities.
- Cannot access seller administration or platform administration functions.

### Store Owner / Staff
- Can access only stores for which they have authorized membership.
- Can perform operations according to their assigned permissions.
- Cannot access another store's private information without authorization.

### Platform Administrator
- Can perform authorized platform-level administrative operations.
- Can manage stores and oversee platform activity.
- Administrative actions should be recorded for audit purposes.

## 5. Use-Case Implementation Status

The use cases above describe the wider CuteCart system scope, not a claim that every workflow is currently operational.

Existing authentication, selected administrative operations, product search, and supporting database functionality should be distinguished from workflows that remain incomplete or are not yet fully integrated.

In particular, full product management, persistent cart operations, checkout, order processing, payment processing, and shipment/refund workflows require implementation verification.

## 6. Related Documentation

- [System Architecture](ARCHITECTURE.md)
- [Database Overview](DATABASE_OVERVIEW.md)
- [Database Requirements and ERD](../database/REQUIREMENTS_AND_ERD.md)
