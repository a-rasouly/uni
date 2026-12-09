# Storage Architecture & Polyglot Persistence Design

This document defines the multi-tier storage architecture for `task-manager-backend`, separating **Core Transactional Data**, **High-Speed Cache & Ephemeral State**, and **Variable Metadata** across **PostgreSQL**, **Redis**, and **MongoDB**.

---

## 1. Data Classification & Separation

Every piece of state in the Task Manager belongs to a distinct storage tier based on consistency requirements, schema rigidity, and access frequency:

| Data Category | Examples in System | Selected Technology | Persistence & Consistency Guarantee |
|---|---|---|---|
| **Core / Primary Data** | `users`, `tasks`, `roles`, `assigned_user_id` relationships, `audit_logs` | **SQL (PostgreSQL 17)** | Durable ACID transactions, strict relational schemas, `UNIQUE` email constraints, and `FOREIGN KEY` integrity (`ON DELETE SET NULL`). |
| **Cache & Ephemeral State** | Task list query results (`tasks:list:*`), single task lookups (`tasks:item:*`), auth rate-limit counters | **Key-Value (Redis 7)** | Sub-millisecond in-memory reads with `TTL` expiration (`CACHE_TTL_MS=60000`) and immediate invalidation on write; **does not replace durable backups**. |
| **Variable / Semi-Structured Data** | Task `checklist` arrays, dynamic `customFields`, `labels`, `attachments`, freeform `notes` | **Document DB (MongoDB 7)** | Schema-flexible JSON/BSON documents keyed by `taskId`, evolving per team/project without running SQL `ALTER TABLE` migrations. |

---

## 2. Why Each Storage Engine Was Selected

### A. PostgreSQL (SQL) — Why Relational Storage for Core Entities
1. **Strong Relationships & Referential Integrity:** Every task references an assigned user (`tasks.assigned_user_id -> users.id`). PostgreSQL enforces foreign keys and `CHECK` constraints (`status IN ('TODO', 'IN_PROGRESS', 'DONE')`) at the database engine level (`db/schema.sql`).
2. **ACID Transactions:** Critical operations—such as deleting a user while safely unassigning their tasks or promoting roles alongside audit log insertion—require atomic all-or-nothing guarantees.
3. **Predictable Tabular Queries:** Filtering tasks by `status`, `priority`, and `assigned_user_id` maps cleanly to indexed B-tree columns (`idx_tasks_status`, `idx_tasks_assignee`).

### B. Redis (Key-Value Cache) — Why Cache-Aside & Ephemeral Storage
1. **Read Performance & Database Offloading:** Task boards and lists are read orders of magnitude more frequently than they are modified. Caching read responses (`GET /api/v1/tasks`) via Cache-Aside (`X-Cache: HIT | MISS`) slashes latency and protects PostgreSQL from repetitive query load.
2. **Native TTL & Automatic Expiry:** Auth brute-force sliding-window counters and cached read projections naturally expire after a bounded TTL window without manual cleanup cron jobs.
3. **Important Boundary:** Redis is an **accelerator, not a system of record**. Every `POST`, `PUT`, `PATCH`, or `DELETE` immediately invalidates affected `tasks:*` keys, and all authoritative state remains persisted in PostgreSQL/MongoDB.

### C. MongoDB (Document DB) — Why Flexible Documents for Variable Task Metadata
1. **Evolving & Heterogenous Shapes:** Different tasks carry wildly different extra attributes (e.g., Docker tasks hold `baseImage` and `exposedPort`, design tasks hold `attachments` and `figmaUrl`, review tasks hold multi-step `checklist` items).
2. **Zero Migration Friction:** Storing variable metadata (`GET/PUT /api/v1/tasks/:id/metadata`) as self-contained documents lets teams add arbitrary `customFields` without nullable column sprawl in SQL.

---

## 3. Polyglot Architecture & Cache-Aside Flow

```mermaid
flowchart TD
    Client["Client Application / API Consumer"] --> Express["Express REST API (:3000)"]

    Express -->|"1. Check Cache (GET /tasks)"| Redis["Redis 7 Cache Tier<br/>(Key-Value + TTL 60s)"]
    Redis -->|"Cache HIT (X-Cache: HIT)"| Express
    Redis -.->|"Cache MISS"| SQL["PostgreSQL 17 Core Tier<br/>(Users, Tasks, Audit Logs)"]
    SQL -->|"2. Populate Cache (SET + TTL)"| Redis

    Express -->|"Write / Mutate (POST/PUT/PATCH/DELETE)"| SQL
    Express -->|"3. Invalidate Prefix (tasks:*)"| Redis

    Express -->|"Variable Metadata (GET/PUT /tasks/:id/metadata)"| Mongo["MongoDB 7 Document Tier<br/>(Checklists, CustomFields, Notes)"]
    Express -->|"Auth Rate Limit Counters"| Redis
```

---

## 4. Storage Selection Criteria & Tradeoff Analysis

| Evaluation Criterion | PostgreSQL (Core) | Redis (Cache) | MongoDB (Metadata) |
|---|---|---|---|
| **Data Model** | Rigid relational tables & FKs | Flat Key-Value / TTL entries | Nested JSON/BSON documents |
| **Transactions & Integrity** | Full multi-row ACID | Atomic single-key ops (volatile) | Document-level atomicity |
| **Primary Access Pattern** | Filtered joins & constraint writes | High-frequency reads & counters | Keyed document fetch/upsert by `taskId` |
| **Scaling Profile** | Vertical + read replicas | In-memory sub-ms + clustering | Horizontal sharding by `taskId` |
| **Operational Tradeoff** | Requires schema migrations | Requires cache invalidation discipline | Adds operational surface if data is small |

> **Pragmatic Note:** For early-stage deployments with low traffic, PostgreSQL `JSONB` columns can substitute for MongoDB to minimize infrastructure overhead (`docker run` standalone uses built-in adapters cleanly), while introducing dedicated Redis and MongoDB containers via `docker-compose.yml` once scale demands independent caching and document throughput.
