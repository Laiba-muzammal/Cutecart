# CuteCart System Architecture

## 1. Introduction

CuteCart is a multi-tenant online stationery marketplace. It allows independent sellers to manage their stores while customers browse products and shop through a unified platform.

The system follows a modular client-server architecture. The frontend communicates with a centralized Express backend through REST APIs. PostgreSQL stores application data.

## 2. Technology Stack

### Frontend
- React 19
- Vite
- Tailwind CSS
- React Query

### Backend
- Node.js
- Express
- Zod for request validation

### Authentication and Security
- bcrypt for password hashing
- Session-based authentication
- Authorization and tenant isolation

### Database
- PostgreSQL 16
- Version-controlled SQL migrations
- Row-Level Security (RLS)

### Background Processing
- Background job queue for asynchronous tasks

### Testing
- Vitest/Jest for automated tests
- Playwright for end-to-end testing
- k6 for load testing
- OWASP ZAP for security testing

### Infrastructure and CI/CD
- Docker and Docker Compose
- GitHub Actions for continuous integration


## 3. High-Level Architecture

```mermaid
flowchart TB
    USER["Customers"]
    SELLER["Store Owners and Staff"]
    ADMIN["Platform Administrators"]

    subgraph FRONTEND["Frontend - React and Vite"]
        UI["Application Pages and Components"]
        AUTH["Authentication Context"]
        CART["Cart and Wishlist Context"]
        QUERY["React Query"]
    end

    subgraph BACKEND["Backend - Node.js and Express"]
        API["REST API - /api/v1"]
        VALIDATION["Zod Request Validation"]
        AUTHZ["Authentication and Authorization"]
        SERVICES["Business Logic and Services"]
        JOBS["Background Job Processing"]
    end

    subgraph DATABASE["PostgreSQL"]
        DB["Relational Database"]
        RLS["Row-Level Security"]
    end

    EXTERNAL["External Services and Integrations"]

    USER --> UI
    SELLER --> UI
    ADMIN --> UI

    UI --> AUTH
    UI --> CART
    UI --> QUERY
    QUERY --> API

    API --> VALIDATION
    VALIDATION --> AUTHZ
    AUTHZ --> SERVICES
    SERVICES --> DB
    DB --> RLS
    SERVICES --> JOBS
    JOBS --> DB
    JOBS --> EXTERNAL
```

## 4. Frontend Architecture

The frontend is built with React 19 and Vite.

Its main responsibilities include:

- Rendering the marketplace interface.
- Providing customer authentication and account pages.
- Displaying product catalogues, categories, and search results.
- Managing client-side cart and wishlist state.
- Providing store-management interfaces.
- Providing platform administration interfaces.
- Communicating with backend APIs.

### Main frontend areas

| Area | Purpose |
|---|---|
| Storefront | Marketplace landing page and product discovery |
| Catalogue | Product browsing and categories |
| Product details | Individual product information |
| Authentication | Login, registration, and account access |
| Shopping | Cart and wishlist |
| Customer account | Customer-related pages and order views |
| Store dashboard | Seller store-management interface |
| Admin console | Platform administration |
| Customization | Store appearance and mood-board interfaces |

`AuthContext` manages client authentication state, while `CartContext` manages cart and wishlist state. React Query is used for server-state management.

## 5. Backend Architecture

The backend is a modular Node.js application built with Express.

It exposes versioned REST APIs under:

`/api/v1`

Its responsibilities include:

- Processing HTTP requests.
- Validating incoming data using Zod.
- Authenticating users and checking permissions.
- Enforcing tenant and store access boundaries.
- Executing application business logic.
- Reading and writing PostgreSQL data.
- Processing asynchronous jobs.
- Handling application errors and request logging.

### Backend request flow

```mermaid
flowchart TD
    CLIENT["Frontend Request"]
    ROUTE["Express API Route"]
    VALIDATE["Request Validation"]
    AUTH["Authentication"]
    PERMISSION["Authorization and Tenant Checks"]
    SERVICE["Business Service"]
    DB["PostgreSQL"]
    RESPONSE["HTTP Response"]
    ERROR["Centralized Error Handling"]

    CLIENT --> ROUTE
    ROUTE --> VALIDATE
    VALIDATE --> AUTH
    AUTH --> PERMISSION
    PERMISSION --> SERVICE
    SERVICE --> DB
    DB --> SERVICE
    SERVICE --> RESPONSE

    VALIDATE -.-> ERROR
    AUTH -.-> ERROR
    PERMISSION -.-> ERROR
    SERVICE -.-> ERROR
    DB -.-> ERROR
```

## 6. Database Architecture

PostgreSQL is the persistent data layer.

The database contains 25 tables covering:

- Identity and tenancy.
- Store memberships and sessions.
- Product catalogue and variants.
- Inventory and shopping carts.
- Orders and payments.
- Shipment and refund records.
- Addresses, reviews, and notifications.
- Audit logs and migration tracking.

Important database design principles include:

1. Tenant and store-level data isolation.
2. Foreign-key and composite-key integrity constraints.
3. PostgreSQL Row-Level Security.
4. Inventory reservations to reduce overselling.
5. Payment webhook event deduplication.
6. Version-controlled schema migrations.

See [Database Overview](DATABASE_OVERVIEW.md) and [Database Requirements and ERD](../database/REQUIREMENTS_AND_ERD.md) for details.

## 7. Authentication and Security

Security is applied across the frontend, backend, and database.

Key mechanisms include:

- Password hashing using bcrypt.
- Session-based authentication.
- Request validation using Zod.
- Authentication and role-based authorization.
- Tenant and store access checks.
- PostgreSQL Row-Level Security.
- Composite foreign-key constraints.
- Audit logging for important administrative actions.
- Controlled error responses and request logging.

The backend must not trust client-supplied tenant or store identifiers for authorization decisions.

## 8. Background Processing

CuteCart includes a background-job processing component for asynchronous work.

Background processing helps separate longer-running tasks from normal HTTP request handling.

The job system should support appropriate retry, failure-handling, and observability mechanisms.

Only workflows actually connected to the job system should be considered operational.

## 9. Deployment and Infrastructure

Docker and Docker Compose provide a reproducible local development environment.

The local environment includes:

- React frontend.
- Express backend.
- PostgreSQL database.
- Mailpit for development email testing.

Production deployment uses hosted infrastructure and environment-specific configuration.

Sensitive configuration values must be supplied through environment variables and must not be committed to the repository.

## 10. Testing Architecture

The project uses multiple testing levels to verify application correctness, reliability, performance, and security.

### Unit Testing
- **Tool:** Vitest/Jest
- **Purpose:** Test individual functions, components, and modules.

### Integration Testing
- **Tool:** Backend test suite
- **Purpose:** Verify interactions between backend components, APIs, and database operations.

### End-to-End Testing
- **Tool:** Playwright
- **Purpose:** Verify complete user workflows through the application interface.

### Load Testing
- **Tool:** k6
- **Purpose:** Evaluate application performance under different levels of load.

### Security Testing
- **Tool:** OWASP ZAP
- **Purpose:** Identify potential web application security vulnerabilities.

### Continuous Integration
- **Tool:** GitHub Actions
- **Purpose:** Automatically run configured checks when code is pushed or pull requests are created.

## 11. Implementation Status and Scope

The architecture describes the intended system structure and wider marketplace data model. Not every planned business workflow is currently implemented as a complete end-to-end feature.

Existing authentication, administrative, search, database, and background-processing components should be distinguished from workflows that remain incomplete or are not yet fully connected.

In particular, full catalogue management, persistent cart operations, checkout, order creation, payment processing, shipment management, and refund workflows must be verified against their actual backend implementation before being described as fully operational.

## 12. Related Documentation

- [Database Overview](DATABASE_OVERVIEW.md)
- [Database Requirements and ERD](../database/REQUIREMENTS_AND_ERD.md)
- [Database Extension Plan](../database/EXTENSION_PLAN.md)
- [Backup and Recovery](../operations/BACKUP_AND_RECOVERY.md)
