# Task Management Backend Service

> **Repository:** `a-rasouly/uni`  
> **Tech Stack:** Node.js, Express, Docker, REST API, JWT/HMAC Auth, RBAC

A modular, security-hardened RESTful backend service for managing team tasks, users, and role-based access workflows. Packaged with Docker, guarded by an automated test & CI/CD pipeline, and documented with formal API and security specifications.

---

## Table of Contents

- [Features](#features)
- [System Components & Architecture](#system-components--architecture)
- [API Specification](#api-specification)
- [Security & Access Control](#security--access-control)
- [Testing & CI/CD Pipeline](#testing--cicd-pipeline)
- [Docker & Containerization](#docker--containerization)
- [Git Workflow & Branching](#git-workflow--branching)
- [Local Development & Testing](#local-development--testing)

---

## Features

- **Authentication & Salted Password Storage:** Registration and login endpoints backed by `scrypt` password hashing with unique 16-byte salts and HS256 HMAC-SHA256 signed Bearer tokens.
- **Role-Based Access Control (RBAC):** Granular permission checks across **`member`**, **`manager`**, and **`admin`** roles, including object-level ownership checks for task status updates.
- **Task & User Management:** Full CRUD workflows for users and tasks with status lifecycle (`TODO`, `IN_PROGRESS`, `DONE`), priorities, due dates, query filtering, and referential integrity.
- **Security Hardening:** Sliding-window login/registration rate limiting (`429`), prototype-pollution input sanitization, defensive HTTP headers, audit logging, and sanitized error responses.
- **Containerized Deployment:** Minimal `node:20-alpine` Docker image running under a non-root user with automated health checks.

---

## System Components & Architecture

### Layer Breakdown

| System Component | Role in Architecture | Implementation Details |
|---|---|---|
| **Front-End** | Client presentation & user interaction layer | Web SPA, mobile clients, or API test tools (Postman / cURL) sending authenticated JSON requests over HTTP/HTTPS. |
| **API** | Standardized communication interface | Versioned RESTful JSON contract (`/api/v1/*`) enforcing HTTP methods, Bearer auth headers, and strict status codes (`200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `429`). |
| **Back-End** | Application server & security pipeline | Node.js + Express modular monolith implementing middlewares (rate limiter, sanitizer, auth/RBAC), controllers, and audit logger. |
| **Database** | Persistence & data integrity layer | In-memory indexed repository (`DataStore`) managing Users, Tasks (with FK validation), and security audit logs with DTO sanitization. |

### Architecture Diagram

```mermaid
flowchart TD
    subgraph Client["Front-End / Client Layer"]
        Browser["Web Applications / Client UI"]
        Postman["API Clients (Postman / cURL)"]
    end

    subgraph Host["Host Machine"]
        PortMap["Port Mapping: Host 3000 -> Container 3000"]
    end

    subgraph Container["Docker Container (task-backend)"]
        subgraph Security["Security & Middleware Pipeline"]
            Headers["Security Headers"]
            JsonParser["JSON Parser & Input Sanitizer"]
            RateLimiter["Rate Limiter (Auth Endpoints)"]
            RBAC["JWT AuthN & RBAC Guard"]
        end

        subgraph Routes["REST API Layer"]
            HealthR["/health"]
            AuthR["/api/v1/auth"]
            UsersR["/api/v1/users"]
            TasksR["/api/v1/tasks"]
            AuditR["/api/v1/audit-logs"]
        end

        subgraph Controllers["Back-End Controllers"]
            AuthCtrl["Auth Controller"]
            UserCtrl["User Controller"]
            TaskCtrl["Task Controller"]
            AuditCtrl["Audit Controller"]
        end

        subgraph Store["Database / Persistence Layer"]
            UserDB["Users Store (Salted Hashes)"]
            TaskDB["Tasks Store (FK Integrity)"]
            AuditDB["Security Audit Store"]
        end
    end

    Browser -->|HTTP/HTTPS Request| PortMap
    Postman -->|HTTP/HTTPS Request| PortMap
    PortMap --> Security
    Security --> Routes
    AuthR --> RateLimiter --> AuthCtrl
    UsersR --> RBAC --> UserCtrl
    TasksR --> RBAC --> TaskCtrl
    AuditR --> RBAC --> AuditCtrl
    AuthCtrl --> UserDB
    UserCtrl --> UserDB
    TaskCtrl --> TaskDB
    TaskCtrl -.->|Validates FK| UserDB
    AuditCtrl --> AuditDB
```

---

## API Specification

Base URL: `http://localhost:3000/api/v1`

| # | Resource | Method | Endpoint | Allowed Roles | Success Status | Error Statuses |
|---|---|---|---|---|---|---|
| 1 | **System** | `GET` | `/health` | Public | `200 OK` | `500` |
| 2 | **Auth** | `POST` | `/api/v1/auth/register` | Public (Rate-limited) | `201 Created` | `400`, `403`, `409`, `429` |
| 3 | **Auth** | `POST` | `/api/v1/auth/login` | Public (Rate-limited) | `200 OK` | `400`, `401`, `429` |
| 4 | **Auth** | `GET` | `/api/v1/auth/me` | Authenticated | `200 OK` | `401` |
| 5 | **Users** | `GET` | `/api/v1/users` | `manager`, `admin` | `200 OK` | `401`, `403` |
| 6 | **Users** | `GET` | `/api/v1/users/:id` | Self / `manager` / `admin` | `200 OK` | `401`, `403`, `404` |
| 7 | **Users** | `POST` | `/api/v1/users` | `admin` | `201 Created` | `400`, `401`, `403`, `409` |
| 8 | **Users** | `PUT` | `/api/v1/users/:id` | Self / `manager` / `admin` | `200 OK` | `400`, `401`, `403`, `404`, `409` |
| 9 | **Users** | `PATCH` | `/api/v1/users/:id/role` | `admin` | `200 OK` | `400`, `401`, `403`, `404` |
| 10 | **Users** | `DELETE` | `/api/v1/users/:id` | `admin` | `204 No Content` | `401`, `403`, `404` |
| 11 | **Tasks** | `GET` | `/api/v1/tasks` | `member`, `manager`, `admin` | `200 OK` | `401` |
| 12 | **Tasks** | `GET` | `/api/v1/tasks/:id` | `member`, `manager`, `admin` | `200 OK` | `401`, `404` |
| 13 | **Tasks** | `POST` | `/api/v1/tasks` | `manager`, `admin` | `201 Created` | `400`, `401`, `403`, `404` |
| 14 | **Tasks** | `PUT` | `/api/v1/tasks/:id` | `manager`, `admin` | `200 OK` | `400`, `401`, `403`, `404` |
| 15 | **Tasks** | `PATCH` | `/api/v1/tasks/:id/status` | Assignee / `manager` / `admin` | `200 OK` | `400`, `401`, `403`, `404` |
| 16 | **Tasks** | `DELETE` | `/api/v1/tasks/:id` | `manager`, `admin` | `204 No Content` | `401`, `403`, `404` |
| 17 | **Metadata** | `GET` | `/api/v1/tasks/:id/metadata` | `member`, `manager`, `admin` | `200 OK` | `401`, `404` |
| 18 | **Metadata** | `PUT` | `/api/v1/tasks/:id/metadata` | Assignee / `manager` / `admin` | `200 OK` | `401`, `403`, `404` |
| 19 | **Audit** | `GET` | `/api/v1/audit-logs` | `admin` | `200 OK` | `401`, `403` |
| 20 | **Storage** | `GET` | `/api/v1/storage/stats` | `admin` | `200 OK` | `401`, `403` |

> Full schemas and sample JSON payloads are documented in [`API_CONTRACT.md`](./API_CONTRACT.md).

---

## Security & Access Control

The platform implements defense-in-depth across authentication, authorization, input validation, and transport security:

- **RBAC Tiers (`member`, `manager`, `admin`):**
  - **`member`**: Registers/logs in, views tasks, updates status and metadata on tasks assigned directly to them, and edits their own profile.
  - **`manager`**: Inherits member access plus full task creation/editing/deletion and read/update access across non-admin user profiles.
  - **`admin`**: Full access including user provisioning, role updates (`PATCH /api/v1/users/:id/role`), account deletion, storage metrics (`GET /api/v1/storage/stats`), and security audit logs (`GET /api/v1/audit-logs`).
- **Security Controls:** Salted `scrypt` password hashing, HMAC-SHA256 Bearer tokens, rate-limited auth endpoints (`429`), prototype-pollution stripping, defensive HTTP headers, and environment-based secrets (`.env.example`).

> Complete RBAC matrix, sensitive endpoint audit, and 5 identified security risks with mitigations are documented in [`SECURITY.md`](./SECURITY.md).

---

## Polyglot Storage Architecture

The system separates persistence responsibilities across three storage tiers (with production multi-container definitions in [`docker-compose.yml`](./docker-compose.yml) and DDL in [`db/schema.sql`](./db/schema.sql)):

- **Core Transactional Data (PostgreSQL 17):** Stores structured `users`, `tasks`, and `audit_logs` enforcing ACID transactions, `UNIQUE` constraints, and foreign keys (`assigned_user_id -> users.id`).
- **Cache & Ephemeral State (Redis 7):** Powers Cache-Aside TTL reads on `GET /api/v1/tasks` (`X-Cache: HIT | MISS`) with automatic prefix invalidation on mutations, plus auth rate-limit counters.
- **Variable Metadata (MongoDB 7):** Stores schema-flexible task checklists, labels, attachments, and `customFields` via `/api/v1/tasks/:id/metadata`.

> Detailed rationale, criteria matrix, and Cache-Aside flow diagram are documented in [`docs/STORAGE_ARCHITECTURE.md`](./docs/STORAGE_ARCHITECTURE.md).

---

## Testing & CI/CD Pipeline

Automated verification is driven by Node.js's built-in test runner and defined in [`Jenkinsfile`](./Jenkinsfile):

- **Test Failure Gate:** Any failing unit, integration, or security assertion immediately halts the CI pipeline and blocks Docker image creation/deployment.
- **Docker Verification:** Upon test success, the pipeline builds the Docker image, starts a smoke container with `-p 3000:3000`, and validates `/health` before releasing the artifact.

> Detailed test cases (`TC-01`–`TC-06`), CI/CD flowchart, and Docker pipeline integration are documented in [`docs/TESTING_AND_CICD.md`](./docs/TESTING_AND_CICD.md).

---

## Docker & Containerization

### Container Commands

```bash
# 1. Build Docker image
docker build -t task-backend:latest .

# 2. Run container with port mapping (or supply TOKEN_SECRET via -e)
docker run -d -p 3000:3000 --name task-app task-backend:latest

# 3. Check container status and logs
docker ps
docker logs task-app

# 4. Verify health and register a user
curl http://localhost:3000/health
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Demo User","email":"demo@example.com","password":"Password123"}'

# 5. Stop and remove container
docker stop task-app
docker rm task-app
```

### Docker Compose
```bash
docker compose up -d
```

---

## Git Workflow & Branching

- **`main`**: Protected, production-ready codebase.
- **Feature Branches:** Isolated branches (`feature/task-management-api`, `feature/testing-and-cicd`, `feature/auth-rbac-security`, `feature/polyglot-storage-architecture`) merged into `main` following Conventional Commits.

---

## Local Development & Testing

```bash
# Copy environment template
cp .env.example .env

# Install dependencies
npm install

# Run automated unit & integration tests
npm test

# Run tests with code coverage report
npm run test:coverage

# Start development server
npm run dev
```
