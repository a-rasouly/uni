# Security Review & Access Control Policy

This document outlines the Role-Based Access Control (RBAC) architecture, sensitive endpoint classifications, threat analysis, and security mitigations implemented in `task-manager-backend`.

---

## 1. Role-Based Access Control (RBAC) Matrix

Access is governed by three hierarchical roles enforced via `authenticate` and `authorizeRoles` middleware (`src/middleware/auth.js`): **`member`**, **`manager`**, and **`admin`**.

| Capability / Operation | Endpoint | Member | Manager | Admin |
|---|---|---|---|---|
| Public Registration (`member` only) & Login | `POST /api/v1/auth/register`, `/login` | Yes (Public) | Yes (Public) | Yes (Public) |
| View Own Session Profile | `GET /api/v1/auth/me` | Yes | Yes | Yes |
| View All Tasks & Single Task Details | `GET /api/v1/tasks`, `GET /api/v1/tasks/:id` | Yes | Yes | Yes |
| Update Status of Own Assigned Task | `PATCH /api/v1/tasks/:id/status` | Own tasks only | Any task | Any task |
| Create, Edit, Reassign, or Delete Tasks | `POST/PUT/DELETE /api/v1/tasks` | Denied (`403`) | Yes | Yes |
| Read & Update Variable Task Metadata | `GET/PUT /api/v1/tasks/:id/metadata` | Read all / Write own | Yes | Yes |
| List All System Users | `GET /api/v1/users` | Denied (`403`) | Yes | Yes |
| View Specific User Profile | `GET /api/v1/users/:id` | Own profile only | Yes | Yes |
| Update User Profile Details (non-role) | `PUT /api/v1/users/:id` | Own profile only | Non-admin users | Any user |
| Provision New Users with Custom Roles | `POST /api/v1/users` | Denied (`403`) | Denied (`403`) | Yes |
| Change User Roles (`member`/`manager`/`admin`) | `PATCH /api/v1/users/:id/role` | Denied (`403`) | Denied (`403`) | Yes |
| Delete User Accounts | `DELETE /api/v1/users/:id` | Denied (`403`) | Denied (`403`) | Yes |
| Inspect Security & Audit Logs | `GET /api/v1/audit-logs` | Denied (`403`) | Denied (`403`) | Yes |
| Inspect Polyglot Storage Metrics | `GET /api/v1/storage/stats` | Denied (`403`) | Denied (`403`) | Yes |

---

## 2. Sensitive Endpoints Classification

| Endpoint | Risk Level | Security Sensitivity Rationale | Protections Enforced |
|---|---|---|---|
| `POST /api/v1/auth/login`<br>`POST /api/v1/auth/register` | **Critical** | Primary target for brute-force, credential stuffing, and account enumeration or self-elevation attacks. | Sliding-window rate limiting (`429`), salted `scrypt` password hashing, password complexity enforcement, generic failure messages, and role-escalation blocking (`403`). |
| `PATCH /api/v1/users/:id/role` | **Critical** | Unauthorized access allows vertical privilege escalation to `admin`. | Mandatory Bearer JWT verification, strict `admin`-only role guard, and immutable audit log entry on change. |
| `DELETE /api/v1/users/:id` | **High** | Destructive account deletion that can disrupt workflow continuity or orphan tasks. | Strictly `admin`-only access, atomic task unassignment to prevent dangling references, and audit logging. |
| `GET /api/v1/audit-logs` | **High** | Exposes user IDs, actor roles, security anomalies, and IP metadata. | Strictly `admin`-only access, bounded log retention, and zero storage of passwords or tokens. |
| `POST / PUT / DELETE /api/v1/tasks` | **Medium** | Unauthorized task modification or deletion impacts operational integrity. | Requires `manager` or `admin` role; foreign key check ensures valid assignee; payload keys sanitized. |
| `PATCH /api/v1/tasks/:id/status` | **Medium** | Horizontal tampering risk if a member modifies tasks belonging to peers. | Enforces object-level ownership check (`task.assignedUserId === req.user.id`) for `member` users. |

---

## 3. Security Risks & Mitigations

| # | Security Risk | Threat Impact | Implemented Mitigation |
|---|---|---|---|
| **1** | **Brute-Force & Credential Stuffing Attacks** | Attackers could automate high-volume password guessing against `/api/v1/auth/login` to compromise accounts. | Implemented sliding-window rate limiting (`src/middleware/rateLimiter.js`) returning `429 Too Many Requests` with `Retry-After` headers, combined with generic `"Invalid email or password"` responses and `scrypt` key derivation with unique 16-byte random salts. |
| **2** | **Broken Access Control & Privilege Escalation (IDOR)** | Low-privilege users could assign themselves `admin` roles on registration, delete users, or alter tasks assigned to colleagues. | Implemented server-side authentication (`authenticate`) and RBAC middleware (`authorizeRoles`), blocked non-`member` roles during public registration (`403`), enforced `admin`-only role management, and verified object ownership before allowing members to update task statuses. |
| **3** | **Secret Exposure & Token Forgery** | Hardcoded signing secrets or weak tokens allow attackers to forge valid authentication tokens or expose credentials in API responses. | Signing keys are loaded from `process.env.TOKEN_SECRET` (with `.env` excluded via `.gitignore` and `.dockerignore`); tokens use HMAC-SHA256 with `exp` claims verified via `crypto.timingSafeEqual`; `passwordHash` is stripped from every API payload via `sanitizeUser()`. |
| **4** | **Payload Injection & Prototype Pollution** | Crafted JSON payloads containing `__proto__`, `constructor`, or oversized bodies can corrupt application state or trigger DoS. | Added recursive `inputSanitizer` middleware stripping dangerous prototype keys, enforced strict server-side type/enum allow-lists (`TODO`/`IN_PROGRESS`/`DONE`), and capped request JSON payloads at `100kb`. |
| **5** | **Information Leakage & Missing Transport Protections** | Verbose stack traces, framework headers (`X-Powered-By`), or unencrypted traffic reveal internal vulnerabilities or intercept tokens. | Disabled `x-powered-by`, applied defensive HTTP headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy`, `Cache-Control: no-store`), sanitized global error handlers to withhold stack traces, and enforce HTTPS/TLS termination in production reverse proxies. |
