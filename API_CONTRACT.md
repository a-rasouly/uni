# API Contract & System Architecture
## Technical Specification & Architecture Design

---

## 1. Project Resources

The system defines three primary domain resources:
1. **Authentication & Sessions (`Auth`)**: Token issuance (`JWT` HS256) and credential verification.
2. **Users (`User`)**: System members governed by Role-Based Access Control (`member`, `manager`, `admin`).
3. **Tasks (`Task`)**: Actionable work items assigned to users with lifecycle states.
4. **Audit Logs (`AuditLog`)**: Security and administrative event trail accessible to administrators.

### Data Schemas

#### User Schema
| Field | Type | Description | Example |
|---|---|---|---|
| `id` | `string` | Unique identifier | `"usr-101"` |
| `name` | `string` | Full name of the user | `"Arash Rasouli"` |
| `email` | `string` | Unique email address | `"arash@example.com"` |
| `role` | `string` | RBAC role (`member`, `manager`, `admin`) | `"manager"` |
| `createdAt` | `string (ISO 8601)` | Timestamp of creation | `"2026-11-18T20:00:00.000Z"` |

*(Note: `passwordHash` is stored internally using salted `scrypt` and is never exposed in API responses.)*

#### Task Schema
| Field | Type | Description | Example |
|---|---|---|---|
| `id` | `string` | Unique task identifier | `"tsk-201"` |
| `title` | `string` | Brief title of the task | `"Design Dockerfile"` |
| `description` | `string` | Detailed description | `"Containerize backend with port mapping"` |
| `status` | `string` | Enum: `TODO`, `IN_PROGRESS`, `DONE` | `"IN_PROGRESS"` |
| `priority` | `string` | Enum: `LOW`, `MEDIUM`, `HIGH` | `"HIGH"` |
| `assignedUserId` | `string` | ID of assigned User | `"usr-103"` |
| `dueDate` | `string (ISO 8601)` | Deadline date | `"2026-11-25T23:59:59.000Z"` |
| `createdAt` | `string (ISO 8601)` | Timestamp of creation | `"2026-11-18T20:00:00.000Z"` |
| `updatedAt` | `string (ISO 8601)` | Last update timestamp | `"2026-11-18T20:30:00.000Z"` |

---

## 2. API Endpoints Specification

Base URL: `http://localhost:3000/api/v1`

| Resource | HTTP Method | Endpoint | Access / Roles | Description | Success Status | Error Statuses |
|---|---|---|---|---|---|---|
| **System** | `GET` | `/health` | Public | Service health status check | `200 OK` | `500` |
| **Auth** | `POST` | `/api/v1/auth/register` | Public (Rate-limited) | Register a new `member` user | `201 Created` | `400`, `403`, `409`, `429` |
| **Auth** | `POST` | `/api/v1/auth/login` | Public (Rate-limited) | Authenticate & obtain Bearer token | `200 OK` | `400`, `401`, `429` |
| **Auth** | `GET` | `/api/v1/auth/me` | Authenticated | Return active user profile | `200 OK` | `401` |
| **Users** | `GET` | `/api/v1/users` | `manager`, `admin` | Retrieve list of all users | `200 OK` | `401`, `403` |
| **Users** | `GET` | `/api/v1/users/:id` | Self / `manager` / `admin` | Retrieve single user by ID | `200 OK` | `401`, `403`, `404` |
| **Users** | `POST` | `/api/v1/users` | `admin` | Provision user with specified role | `201 Created` | `400`, `401`, `403`, `409` |
| **Users** | `PUT` | `/api/v1/users/:id` | Self / `manager` / `admin` | Update user profile details | `200 OK` | `400`, `401`, `403`, `404`, `409` |
| **Users** | `PATCH` | `/api/v1/users/:id/role` | `admin` | Modify user RBAC role | `200 OK` | `400`, `401`, `403`, `404` |
| **Users** | `DELETE` | `/api/v1/users/:id` | `admin` | Delete user and unassign their tasks | `204 No Content` | `401`, `403`, `404` |
| **Tasks** | `GET` | `/api/v1/tasks` | `member`, `manager`, `admin` | List tasks (`?status=&priority=&userId=`) | `200 OK` | `401` |
| **Tasks** | `GET` | `/api/v1/tasks/:id` | `member`, `manager`, `admin` | Retrieve single task by ID | `200 OK` | `401`, `404` |
| **Tasks** | `POST` | `/api/v1/tasks` | `manager`, `admin` | Create a new task | `201 Created` | `400`, `401`, `403`, `404` |
| **Tasks** | `PUT` | `/api/v1/tasks/:id` | `manager`, `admin` | Fully update a task | `200 OK` | `400`, `401`, `403`, `404` |
| **Tasks** | `PATCH` | `/api/v1/tasks/:id/status` | Assignee / `manager` / `admin` | Update task state (`TODO`/`IN_PROGRESS`/`DONE`) | `200 OK` | `400`, `401`, `403`, `404` |
| **Tasks** | `DELETE` | `/api/v1/tasks/:id` | `manager`, `admin` | Delete a task | `204 No Content` | `401`, `403`, `404` |
| **Metadata** | `GET` | `/api/v1/tasks/:id/metadata` | `member`, `manager`, `admin` | Retrieve flexible task metadata document | `200 OK` | `401`, `404` |
| **Metadata** | `PUT` | `/api/v1/tasks/:id/metadata` | Assignee / `manager` / `admin` | Upsert checklist, labels, custom fields & notes | `200 OK` | `401`, `403`, `404` |
| **Audit** | `GET` | `/api/v1/audit-logs` | `admin` | Retrieve security audit event trail | `200 OK` | `401`, `403` |
| **Storage** | `GET` | `/api/v1/storage/stats` | `admin` | Inspect SQL, Redis cache, and Document tier metrics | `200 OK` | `401`, `403` |

---

## 3. Request & Response Payload Examples

### `POST /api/v1/auth/login`
**Request Body:**
```json
{
  "email": "arash@example.com",
  "password": "YourStrongPassword123"
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "message": "Authentication successful",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "data": {
    "id": "usr-101",
    "name": "Arash Rasouli",
    "email": "arash@example.com",
    "role": "admin",
    "createdAt": "2026-11-18T20:00:00.000Z"
  }
}
```

### `POST /api/v1/tasks`
**Headers:** `Authorization: Bearer <manager_or_admin_token>`  
**Request Body:**
```json
{
  "title": "Configure Automated Security Checks",
  "description": "Verify RBAC guards and rate limiting across auth endpoints",
  "status": "TODO",
  "priority": "HIGH",
  "assignedUserId": "usr-103",
  "dueDate": "2026-12-15T00:00:00.000Z"
}
```
**Response (201 Created):**
```json
{
  "success": true,
  "message": "Task created successfully",
  "data": {
    "id": "tsk-1731960000000-124",
    "title": "Configure Automated Security Checks",
    "description": "Verify RBAC guards and rate limiting across auth endpoints",
    "status": "TODO",
    "priority": "HIGH",
    "assignedUserId": "usr-103",
    "dueDate": "2026-12-15T00:00:00.000Z",
    "createdAt": "2026-12-05T13:30:00.000Z",
    "updatedAt": "2026-12-05T13:30:00.000Z"
  }
}
```

---

## 4. System Architecture Diagram

```mermaid
flowchart TD
    subgraph External["Client Layer (Front-End)"]
        UserBrowser["Web Browser / SPA Client"]
        PostmanClient["Postman / API Testing Client"]
        CurlCLI["cURL / CLI Client"]
    end

    subgraph Host["Docker Host (Local Machine)"]
        PortMap["Port Mapping: Host 3000 -> Container 3000"]
    end

    subgraph Container["Docker Container: task-backend"]
        subgraph SecurityPipeline["Security & Middleware Pipeline"]
            SecHeaders["Security Headers & No-Fingerprint"]
            JSONParser["JSON Body Parser (100kb limit)"]
            Sanitizer["Input Sanitizer (Anti-Prototype Pollution)"]
            RateLimit["Auth Rate Limiter (429 Guard)"]
            AuthN["Bearer Token AuthN & RBAC AuthZ"]
        end

        subgraph RoutingLayer["REST API Routing Layer"]
            HealthRoute["/health (Public)"]
            AuthRouter["/api/v1/auth"]
            UsersRouter["/api/v1/users"]
            TasksRouter["/api/v1/tasks"]
            AuditRouter["/api/v1/audit-logs"]
        end

        subgraph Controllers["Back-End Controller Layer"]
            AuthController["Auth Controller (scrypt + JWT)"]
            UserController["User Controller (RBAC CRUD)"]
            TaskController["Task Controller (Ownership + FK)"]
            AuditController["Audit Controller"]
        end

        subgraph DataLayer["Database / Persistence Layer"]
            StoreUsers["Users Collection (Sanitized DTO)"]
            StoreTasks["Tasks Collection (FK to Users)"]
            AuditStore["Audit Event Ring Buffer"]
        end
    end

    UserBrowser -->|HTTPS / JSON| PortMap
    PostmanClient -->|HTTP / JSON| PortMap
    CurlCLI -->|HTTP / JSON| PortMap

    PortMap --> SecurityPipeline
    SecurityPipeline --> RoutingLayer
    HealthRoute -->|200 UP| SecurityPipeline
    AuthRouter --> RateLimit --> AuthController
    UsersRouter --> AuthN --> UserController
    TasksRouter --> AuthN --> TaskController
    AuditRouter --> AuthN --> AuditController
    AuthController --> StoreUsers
    UserController --> StoreUsers
    TaskController --> StoreTasks
    TaskController -.->|Validates FK| StoreUsers
    AuditController --> AuditStore
```
