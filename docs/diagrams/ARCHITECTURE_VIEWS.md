
# CuteCart Architecture Views

These diagrams describe the current CuteCart application architecture. They distinguish implemented components from development-only infrastructure.

## 1. System Context Diagram

Shows the people and external systems that interact with CuteCart.

```mermaid
flowchart TB
    Customer[Customer]
    Staff[Store Owner / Staff]
    Admin[Platform Administrator]

    subgraph CuteCart["CuteCart Marketplace System"]
        Web[React Web Application]
        API[Express REST API]
        DB[(PostgreSQL Database)]
    end

    Mailpit[Mailpit - Local Email Testing]

    Customer -->|Browse and shop| Web
    Staff -->|Manage store activities| Web
    Admin -->|Manage platform| Web

    Web -->|HTTP API requests| API
    API -->|Read and write data| DB
    API -.->|Development email testing| Mailpit
```

## 2. Module Boundary Diagram

Shows the main frontend and backend modules and their responsibilities.

```mermaid
flowchart TB
    subgraph Frontend["Frontend Boundary - React / Vite"]
        Pages[Pages: Shop, Cart, Account, Admin]
        Components[Reusable UI Components]
        Context[Application Context]
        Data[Data Layer]
        Lib[Utilities and Types]

        Pages --> Components
        Pages --> Context
        Pages --> Data
        Components --> Lib
    end

    subgraph Backend["Backend Boundary - Express"]
        App[Application and Route Registration]

        subgraph Middleware["Shared Middleware"]
            Security[Security and CORS]
            Logger[Request Logger]
            AuthMiddleware[Optional Authentication]
            CSRF[CSRF Protection]
        end

        subgraph Modules["Business Modules"]
            Auth[Auth and Admin Routes]
            Search[Product Search]
            Jobs[Background Jobs]
        end

        DBLayer[Database Layer and Connection Pool]

        App --> Middleware
        App --> Auth
        App --> Search
        Auth --> DBLayer
        Search --> DBLayer
        Jobs --> DBLayer
    end

    Database[(PostgreSQL)]

    Data -->|HTTP API| App
    DBLayer --> Database
```

## 3. Dependency Diagram

Shows the confirmed application dependency and request flow.

```mermaid
flowchart TD
    Browser[User Browser]
    Client[React Frontend]
    ServerEntry[server.js]
    App[app.js]
    Middleware[Express Middleware]
    Routes[Registered API Routes]

    Auth[Auth Routes and Services]
    Admin[Admin Routes]
    Search[Search Routes and Services]
    Pool[PostgreSQL Connection Pool]
    DB[(PostgreSQL)]

    Browser --> Client
    Client -->|HTTP requests| ServerEntry
    ServerEntry --> App
    App --> Middleware
    Middleware --> Routes

    Routes --> Auth
    Routes --> Admin
    Routes --> Search

    Auth --> Pool
    Admin --> Pool
    Search --> Pool
    Pool --> DB
```

## 4. Deployment Diagram

Shows the local Docker Compose deployment.

```mermaid
flowchart TB
    User[User Browser]

    subgraph Host["Developer Machine - Docker Compose"]
        subgraph ClientContainer["Client Container"]
            Nginx[Nginx Web Server - Port 80]
            Static[Built React / Vite Files]
            Nginx --> Static
        end

        subgraph ServerContainer["Server Container"]
            API[Node.js 22 / Express API - Port 5000]
        end

        subgraph MigrationContainer["Migration Container"]
            Migration[Database Migration Command]
        end

        subgraph DatabaseContainer["PostgreSQL Container"]
            DB[(PostgreSQL 16)]
            Volume[(Persistent Database Volume)]
            DB --> Volume
        end

        subgraph MailContainer["Mailpit Container"]
            SMTP[SMTP - Port 1025]
            UI[Web UI - Port 8025]
        end
    end

    User -->|localhost:8080| Nginx
    Nginx -->|API requests| API
    Migration -->|Run migrations| DB
    API -->|Database connection| DB
    API -.->|Local email testing| SMTP
    User -->|localhost:8025| UI
```

### Deployment Notes

- The client container builds the React application and serves it through Nginx.
- The backend container runs Node.js 22 and Express on port 5000.
- The migration container runs before the backend starts.
- PostgreSQL 16 stores data in the `cutecart_pgdata` Docker volume.
- Mailpit is included for local email testing.
- This diagram represents the repository's local Docker Compose setup, not a claim about production hosting.
