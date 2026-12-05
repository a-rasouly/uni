# Testing Strategy & CI/CD Pipeline Architecture

This document defines the automated test plan, core test cases, CI/CD workflow architecture, failure-gate semantics, and Docker container verification pipeline for `task-manager-backend`.

---

## 1. Core Test Cases Matrix

The following test cases validate functional correctness, data integrity, error handling, and access security across the system:

| Test ID | Test Case Name | Category | Preconditions | Input / Action | Expected Result |
|---|---|---|---|---|---|
| **TC-01** | Service Health & Readiness Probe | Integration | HTTP server running on port `3000` | `GET /health` | Status `200 OK`; JSON body returns `status: "UP"` and `service: "task-manager-backend"`. |
| **TC-02** | User Registration & Duplicate Prevention | Integration | Auth endpoint active; user `alice@example.com` registered | `POST /api/v1/auth/register` with duplicate email `alice@example.com` | Status `409 Conflict`; descriptive error stating email already exists; password hash never returned. |
| **TC-03** | Task Creation with Foreign Key Validation | Integration | Authenticated `manager` token; user ID `usr-unknown` does not exist | `POST /api/v1/tasks` with `assignedUserId: "usr-unknown"` | Status `404 Not Found`; task is rejected to preserve referential integrity. |
| **TC-04** | Task Lifecycle Transition & Unassignment on User Delete | Unit | Store initialized with user `usr-101` owning task `tsk-201` | Delete user `usr-101` via `store.deleteUser("usr-101")` | Returns `true`; `tsk-201.assignedUserId` automatically resets to `null` instead of dangling reference. |
| **TC-05** | Role-Based Access Control (RBAC) Enforcement | Security | Authenticated `member` token attempting privileged operation | `DELETE /api/v1/users/usr-102` or `POST /api/v1/tasks` with `member` token | Status `403 Forbidden`; request blocked prior to controller mutation; audit event logged. |
| **TC-06** | Login Brute-Force Rate Limiting | Security | Rate limiter active on `/api/v1/auth/login` | Send consecutive failed login requests exceeding threshold | Returns `429 Too Many Requests` with `Retry-After` header; subsequent attempts blocked until window expires. |

---

## 2. Conceptual CI/CD Pipeline

The Continuous Integration and Continuous Delivery (CI/CD) pipeline ensures every commit and pull request passes automated validation before building or deploying a Docker container image.

```mermaid
flowchart TD
    Trigger["1. Git Push / Pull Request"] --> Checkout["2. Checkout Source Code"]
    Checkout --> Install["3. Install Clean Dependencies (npm ci)"]
    Install --> Audit["4. Security Audit & Env Check (npm audit)"]
    Audit --> TestStage["5. Run Automated Test Suite (npm test)"]
    TestStage --> TestGate{"6. Test Failure Gate<br/>All Tests Passed?"}

    TestGate -- "NO (Test Failure)" --> FailBlock["HALT PIPELINE<br/>Block Docker Build & Deploy"]
    FailBlock --> FailReport["Emit Failure Report & Notify Team<br/>(Exit Code 1)"]

    TestGate -- "YES (All Green)" --> DockerBuild["7. Build Docker Image<br/>(docker build -t task-backend:$SHA .)"]
    DockerBuild --> ContainerRun["8. Run Container with Port Mapping<br/>(docker run -d -p 3000:3000)"]
    ContainerRun --> SmokeTest["9. Container Smoke Test<br/>(GET /health -> 200 OK)"]
    SmokeTest --> SmokeGate{"Container Healthy?"}

    SmokeGate -- "NO" --> ContainerCleanup["Stop Container & Fail Pipeline"]
    SmokeGate -- "YES" --> SuccessReport["10. Publish Verified Image & Success Report"]
```

---

## 3. Test Failure Gate Semantics

The **Test Failure Gate** (Step 6) is a strict blocking control in the pipeline:

1. **Zero-Tolerance Blocking:** If any single unit, integration, or security assertion fails (`exit code != 0`), the pipeline immediately aborts execution.
2. **Preventing Broken Artifacts:** Downstream stages (`Docker Build`, `Container Smoke Test`, and `Release/Deploy`) are never executed when tests fail. No untested or broken Docker image can ever be tagged or pushed to the registry.
3. **Rapid Developer Feedback:** Execution logs identify the exact failing test case, HTTP status mismatch, or assertion diff so developers can fix the issue on their feature branch before merging into `main`.

---

## 4. Pipeline & Docker Integration

The CI/CD workflow connects automated testing directly to containerized delivery:

1. **Deterministic Build Context:** Once `npm test` passes, the pipeline invokes `docker build -t task-backend:${GIT_COMMIT} .`, utilizing `.dockerignore` to exclude `node_modules`, `.git`, tests, and local secrets.
2. **Containerized Production Parity:** The pipeline installs production-only dependencies (`npm ci --omit=dev`) inside `node:20-alpine` under the unprivileged `node` user, guaranteeing identical runtime behavior across CI and production.
3. **Automated Port Mapping & Smoke Verification:** The pipeline spins up an ephemeral container (`docker run -d -p 3000:3000 --name task-smoke task-backend:${GIT_COMMIT}`) and executes HTTP checks against `http://localhost:3000/health` to prove the container boots, listens on the mapped port, and serves traffic properly before tearing it down.
4. **Immutable Release Artifact:** Only containers that pass both the source-level test suite and the live container smoke check are tagged `:latest` and cleared for deployment.
