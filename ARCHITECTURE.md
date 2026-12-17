# MAX — Architecture

This is the single source of truth for MAX's system design, technology decisions, data flow,
communication contracts, standards and AI-agent coordination. Keep it concise; update this file
instead of creating new ones. **Any major architectural change must be documented here.**

---

## 1. System Overview

MAX is a **local-first** platform: the desktop application owns the authoritative working copy of a
user's data in a local SQLite database, while Firebase provides identity and multi-device sync. The
AI coach runs locally through Ollama, so it keeps working offline.

```
                         ┌───────────────────────────────┐
                         │        Public Website         │
                         │   (React + Vite + TS)         │
                         │  landing · sign-up · log-in   │
                         └───────────────┬───────────────┘
                                         │ Firebase Auth (web SDK)
                                         ▼
      ┌──────────────────────────────────────────────────────────────┐
      │                        Firebase Cloud                         │
      │      Authentication  ·  Cloud Firestore (sync target)         │
      └───────▲───────────────────────────────────────▲──────────────┘
              │ token / sync                            │ verify token
              │                                         │
   ┌──────────┴───────────┐                  ┌──────────┴───────────┐
   │  Desktop App         │                  │     Backend API       │
   │  (Tauri 2 + React)   │  HTTPS JSON      │   (Python/FastAPI)    │
   │  ┌────────────────┐  │◄────────────────►│  auth · contracts ·   │
   │  │ Rust core      │  │                  │  AI orchestration     │
   │  │ commands·db·   │  │                  └──────────┬───────────┘
   │  │ sync·ai        │  │                             │
   │  └───────┬────────┘  │                             │
   │          │           │                  ┌──────────┴───────────┐
   │     ┌────▼─────┐     │  localhost HTTP  │    Local AI Engine    │
   │     │  SQLite  │     │◄────────────────►│  (Python + Ollama)    │
   │     └──────────┘     │                  │  inference · prompts  │
   └──────────────────────┘                  │  analysis · recomms   │
                                             └──────────┬───────────┘
                                                        │ HTTP (localhost)
                                                   ┌────▼─────┐
                                                   │  Ollama  │
                                                   │  Gemma   │
                                                   └──────────┘
```

### Component responsibilities

| Component | Responsibility | Must NOT contain |
| --- | --- | --- |
| **Public website** (`frontend/website`) | Marketing/landing, sign-up & log-in, workspace onboarding entry | Product business logic, direct desktop/DB access |
| **Desktop UI** (`frontend/desktop/src`) | Product experience, navigation, forms, state | Direct DB/FS access — always via Tauri IPC |
| **Desktop core** (`frontend/desktop/src-tauri`) | Native shell, SQLite, sync engine, AI bridge, OS integration | UI rendering, product copy |
| **Backend API** (`backend`) | Auth verification, server-side business logic, contract validation, AI orchestration | UI concerns; product CRUD hot path |
| **Local AI engine** (`ai-engine`) | Ollama client, prompt templates, context assembly, analysis, recommendations | Persistence of product data, HTTP auth |
| **Shared libraries** (`shared/*`) | Cross-layer types, communication contracts, utilities, tooling presets | App-specific logic |

---

## 2. Technology Decisions

| # | Decision | Rationale | Alternatives considered |
| --- | --- | --- | --- |
| D1 | **React + TS + Tailwind + shadcn/ui** for both website and desktop | One UI language, shared primitives, fast iteration | Vue/Svelte (rejected: smaller shadcn ecosystem) |
| D2 | **Tauri 2 over Electron** | Small binaries, Rust core, strong security model, native SQLite | Electron (rejected: heavy, memory) |
| D3 | **SQLite (via Rust) as local source of truth** | True offline-first; fast local queries | IndexedDB (rejected: weaker query model for analytics) |
| D4 | **Firestore as cloud sync target + Firebase Auth** | Managed identity, offline-capable sync, mature ecosystem | Supabase (viable alternative; Firebase chosen as baseline) |
| D5 | **FastAPI for backend** | Typed contracts (Pydantic), auto OpenAPI, strong Python AI ecosystem | Node/NestJS (rejected: weaker Python AI interop) |
| D6 | **Ollama + Gemma-class model, local** | Privacy, offline operation, no per-token cost | Hosted LLM (kept as optional future fallback) |
| D7 | **pnpm workspaces + Turborepo** for JS/TS | Efficient monorepo, task caching | npm/yarn workspaces (weaker), Nx (heavier) |
| D8 | **Shared TypeScript contracts** in `shared/types` + `shared/contracts`; Pydantic mirrors them at the API boundary | Single definition of boundary shapes; prevents drift | Hand-written duplicate types (rejected: drift) |
| D9 | **Feature-based organization** inside applications | Scales with feature count; clear ownership | Layer-based only (rejected: tangles as it grows) |

> **Dependency policy:** the baseline stack above is fixed. Any *additional* dependency must be
> justified in a PR description (what it replaces, bundle/maintenance cost) before adoption.
> No dependency is installed for a feature before that feature's phase.

---

## 3. Data Flow

### 3.1 Read / write (desktop, offline-first)

1. UI calls a feature service in `frontend/desktop/src/features/*/services`.
2. The service invokes a Tauri command (`src-tauri/src/commands`) via `invoke`.
3. The command delegates to `src-tauri/src/db` (SQLite) for the authoritative local read/write.
4. The write is recorded in a local outbox for later sync.
5. UI state updates from the command result (client store).

**Rule:** the UI never touches SQLite, the filesystem, or Firestore directly. All native access goes
through the Tauri command surface.

### 3.2 Cloud sync

1. Auth establishes the user identity and workspace scope.
2. The sync engine (`src-tauri/src/sync`) drains the outbox to Firestore and pulls remote changes.
3. Conflict handling (initial strategy): **last-write-wins per record using an `updatedAt`
   timestamp, scoped per workspace**. See risk R2 for the upgrade path.
4. Firestore is a **sync target**, not the desktop's primary read path.

### 3.3 AI request (local)

1. A desktop feature requests coaching/insight through the AI bridge (`src-tauri/src/ai`).
2. The bridge calls the local AI engine (`ai-engine`), which assembles **minimal, relevant context**
   from local data (e.g. today's tasks, recent habit streaks).
3. The engine calls Ollama (Gemma-class model) over localhost HTTP.
4. The response returns to the UI. **No user data leaves the device.**

### 3.4 Backend API usage

The API (`backend`) is used for: Firebase token verification, server-side/paginated operations that
are awkward client-side, and optional AI orchestration. It is **not** the hot path for local CRUD
(see R1/R3).

---

## 4. Communication Contracts

Contracts are the **only** way the layers talk to each other. They are defined once in
`shared/contracts` (with shared domain types in `shared/types`) and **frozen before parallel
development**. Changes are additive and go through the Architect Agent.

| Boundary | Transport | Contract | Definition |
| --- | --- | --- | --- |
| Website ↔ Firebase | HTTPS (Firebase SDK) | Firebase Auth session | external SDK |
| Website / Desktop ↔ Backend | HTTPS JSON | `AuthSession`, `ApiError`, `HealthStatus` | `shared/contracts` |
| Desktop UI ↔ Rust core | Tauri IPC (`invoke`) | Tauri command payloads (e.g. `HealthStatus`) | `shared/contracts` + `src-tauri/src/commands` |
| Desktop core ↔ AI engine | localhost HTTP | `AiCoachRequest` / `AiCoachResponse` | `shared/contracts` |
| AI engine ↔ Ollama | localhost HTTP | Ollama REST API | external |
| Any synced record | Firestore | `RecordEnvelope` (`id`, `workspaceId`, `ownerId`, `createdAt`, `updatedAt`, `deletedAt`) | `shared/contracts` |

**Rules:**

- Shapes are **defined once** in `shared/contracts` / `shared/types` and imported — never re-declared.
- The backend **mirrors** these shapes as Pydantic models; a mismatch is a bug.
- Requests carry the Firebase ID token; the backend verifies it and returns `ApiError` on failure.
- The AI engine receives no credentials and persists nothing; it returns `AiCoachResponse` only.

---

## 5. Authentication & Authorization

- **Identity:** Firebase Authentication (email/password + OAuth providers added later).
- **Clients:** both website and desktop authenticate with the Firebase client SDK.
- **Token verification:** the FastAPI backend verifies Firebase ID tokens; it never trusts the client.
- **Authorization model:** every record is scoped to an **owner (`uid`) + workspace (`workspaceId`)**.
  Access is enforced in two places:
  1. **Firestore Security Rules** (`infrastructure/firebase`) — default deny; allow only same-user,
     same-workspace access.
  2. **Backend API** — validate `uid`/`workspaceId` ownership on every request.
- **Local data:** the desktop SQLite database is scoped to the signed-in user and encrypted at rest
  where the platform permits.
- **Secrets:** never in source. All configuration flows through environment variables
  (see `.env.example`). Service-account credentials live only on the server.

---

## 6. Local AI Architecture

| Concern | Approach |
| --- | --- |
| Runtime | Ollama on localhost; MAX talks to it through the AI engine |
| Model | Gemma-class lightweight instruct model (configurable via `OLLAMA_MODEL`) |
| Inference | `ai-engine/inference` — dependency-free Ollama HTTP client |
| Prompt templates | Versioned in `ai-engine/prompts` — no inline prompts in UI or backend |
| Analysis | `ai-engine/analysis` derives metrics/patterns from local data to ground the coach |
| Recommendations | `ai-engine/recommendations` turns analysis into coaching suggestions |
| Model lifecycle | `ai-engine/models` selects and keeps the model warm |
| Privacy | Data stays on-device; no telemetry or cloud LLM by default |
| Failure mode | If Ollama/model is unavailable, the coach degrades gracefully; the rest of MAX works |

**Constraint:** the local coach is a **desktop-only** capability in early phases (a browser cannot
host Ollama). A cloud fallback is a future, explicit decision — not a Phase 1 goal (see R4).

---

## 7. Coding Standards

- **TypeScript:** `strict` mode on; no `any` without justification; explicit return types on
  exported functions; path aliases per workspace (`@/…`).
- **Python:** `ruff` (lint + format) + `mypy` (typing); Pydantic v2 models for all I/O boundaries.
- **Rust:** `rustfmt` + `clippy` (deny warnings in CI).
- **Naming conventions:**
  - Folders/files: `kebab-case` (TS), `snake_case` (Python), files `snake_case.rs` (Rust).
  - React components & types: `PascalCase`; hooks: `useThing`; booleans: `is/has/should…`.
  - API routes: plural nouns, versioned (`/api/v1/tasks`).
  - npm packages: `@max/<name>`.
- **Structure rules (mandatory):**
  - One responsibility per file; never a monolithic file or an oversized component.
  - Frontend, backend and AI logic stay independent — no cross-imports that violate layer boundaries.
  - API calls live only in `services/`; shared shapes live in `shared/types` + `shared/contracts`.
  - No duplicate components or business logic; promote genuinely shared code to `shared/`.
  - No circular dependencies and no application files created in the repository root.
- **Commits:** Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
- **Secrets:** environment variables only; `.env` is git-ignored, `.env.example` is committed.

---

## 8. AI Agent Coordination Rules

Six agents own the codebase. **Contracts and ownership are defined before parallel work begins.**

### 8.1 Ownership map (directories only an owner writes to)

| Agent | Owns (writes) | Depends on |
| --- | --- | --- |
| **Architect Agent** | the three root documents, `shared/config/**`, root config, contracts & reviews | — |
| **Frontend Agent** | `frontend/website/**`, `frontend/desktop/src/**`, `shared/ui/**`, `shared/utilities/**` | shared contracts, Tauri command surface |
| **Desktop Engineer Agent** | `frontend/desktop/src-tauri/**` | AI bridge contract, sync contract |
| **Backend Agent** | `backend/**` | shared contracts |
| **AI Engineer Agent** | `ai-engine/**` | AI bridge contract |
| **Integration Agent** | `infrastructure/**`, `scripts/**`, `.github/**`, e2e wiring, sync/AI contracts | all of the above |

### 8.2 Shared contracts (frozen before parallel work)

- **Website/Desktop ↔ API contract:** `AuthSession` / `ApiError` / `HealthStatus` in
  `shared/contracts`, mirrored by Pydantic models in `backend`.
- **Tauri IPC contract:** command names + payload/return shapes documented in
  `frontend/desktop/src-tauri/src/commands` and typed via `shared/contracts`.
- **AI bridge contract:** `AiCoachRequest` / `AiCoachResponse` between `src-tauri/src/ai` and
  `ai-engine`.
- **Sync contract:** `RecordEnvelope` (`id`, `workspaceId`, `ownerId`, `updatedAt`, `deletedAt`).

### 8.3 Git workflow

- `main` — protected, release-ready, no direct pushes.
- `develop` — integration branch.
- `feature/<agent>/<scope>` — one feature per branch (e.g. `feature/frontend/task-board`).
- `integration/<scope>` — cross-cutting work owned by the Integration Agent.
- Every change lands via PR: owner self-review + Architect Agent approval; CI must pass.
- Never edit a directory you do not own — raise the change with the owning agent.

---

## 9. Architectural Risks & Conflicts

| # | Risk / conflict | Impact | Proposed mitigation | Status |
| --- | --- | --- | --- | --- |
| R1 | **Two backends** (Tauri/Rust vs FastAPI). Where does logic live? | Duplicated logic, unclear ownership | **Resolved:** Rust core owns native/local concerns (DB, FS, sync, IPC); FastAPI is thin — auth-token verification + AI orchestration only. No product CRUD duplicated. | Resolved |
| R2 | **Local-first ↔ Firestore sync** is hard (conflicts, deletes, ordering) | Data loss / divergence | **Resolved:** per-record LWW by `updatedAt`, per-workspace scope, soft deletes (`deletedAt`), local outbox. Revisit CRDT/op-log if real conflicts appear. | Resolved (LWW) |
| R3 | **Data access pattern:** direct Firestore SDK from clients vs API-mediated | Security surface, duplication | **Resolved:** website uses Auth + Firebase SDK for its thin needs; desktop writes locally and syncs via its engine. API is not the CRUD hot path. | Resolved |
| R4 | **AI scope:** a browser cannot run Ollama | Feature gap on web | **Resolved:** local coach is desktop-only; no cloud LLM. The rest of MAX works without AI. | Resolved (desktop-only) |
| R5 | **Cross-language monorepo** (JS + Python + Rust): Turborepo only orchestrates Node | Fragmented commands/CI | Thin `scripts/` wrappers + a unified command surface; CI jobs per language. | Approach fixed |
| R6 | **Firebase lock-in** vs a local-first product | Migration cost | Keep data access behind services/repositories so the provider can be swapped later. | Watch |
| R7 | **Official MAX logo not yet supplied** | Branding blocked | `assets/branding/` reserved; the logo must be committed **unmodified** (no redraw/recolor/resize distortion). | **Open — asset needed** |
| R8 | **`docs/` folder vs root documents** conflict in the required layout | Ambiguous documentation home | **Resolved:** the three primary documents live in the repository root (as the required layout shows); no separate `docs/` folder is created, honoring "only three Markdown files" and "no purposeless folders". | Resolved |

> Decisions confirmed by the project owner on 2026-12-09: R1 = Rust core + thin API · R2 = per-record
> LWW · R3 = clients sync directly, API not the CRUD hot path · R4 = desktop-only local AI.
> The only remaining open item is **R7** (supply the original MAX logo asset).

---

## 10. Implementation Roadmap

| Phase | Scope | Exit criteria |
| --- | --- | --- |
| **0 — Foundation** *(complete)* | Architecture, folder structure, 3 docs, ownership, risks | Approved |
| **1 — Tooling & Scaffolding** *(complete)* | pnpm/turbo workspaces; minimal runnable website, desktop (Tauri), backend API, AI engine; env + lint/format | All four surfaces boot locally; one smoke check each |
| **2 — Design System & Frontend Foundation** *(current)* | `@max/ui` design tokens + reusable component library; both apps wired to the preset and themed | Tokens + components presented; website ≠ workspace visually; landing page not yet built |
| **3 — Auth & Workspaces** | Firebase Auth (website + desktop), workspace selection (pre-built vs custom entry) | Sign-up/log-in and workspace selection work end-to-end |
| **4 — Core Productivity Modules** | Tasks, goals, habits, focus timer | Each module usable and persisted locally |
| **5 — Persistence & Sync** | SQLite schema + migrations, sync engine to Firestore, conflict strategy | Offline create → online sync verified on two devices |
| **6 — Local AI Coach** | Ollama integration, prompts, context assembly, first agent tools | Coach answers grounded in local data, fully offline |
| **7 — Calendar, Planning & Analytics** | Calendar/planning views, productivity analytics | Insights computed from local data |
| **8 — Custom Workspace Builder** | User-composable workspaces | User can build and persist a custom workspace |
| **9 — Hardening & Release** | Packaging, signing, performance, security review | Signed installers + release checklist |

Each phase requires **explicit approval** before it starts.

---

## 11. Global Premium Entitlement

Premium is an **application-wide user entitlement**, never a workspace feature. It is keyed to the
authenticated Firebase **UID**, so it survives switching, creating, duplicating, archiving or
restoring a workspace, selecting a different profile, and signing in on another authenticated
device. No workspace operation creates, resets or removes it. Every workspace type — pre-built,
Student, Professional, Developer, Entrepreneur, Personal Life, Blank and custom — shares this one
entitlement.

### 11.1 Data model

```
users/{uid}/subscription/current            # canonical entitlement (read-only to the client)
users/{uid}/premium-payments/{orderId}      # payment record / state machine (server-only)
users/{uid}/premium-activations/{orderId}   # activation audit trail (server-only)
premium-settlements/{claimId}               # cross-account UTR uniqueness claim (server-only)
```

| Field | Type | Value |
| --- | --- | --- |
| `plan` | `free` \| `premium` | |
| `status` | `pending` \| `active` \| `expired` \| `refunded` \| `revoked` | |
| `purchaseType` | `one_time` | |
| `amount` | `10000` | minor units (paise) — 10000 paise = ₹100 |
| `currency` | `INR` | |
| `provider` | `youpi_pg` | |
| `orderId` | string \| null | |
| `transactionReference` | string \| null | |
| `activatedAt` | timestamp \| null | |
| `updatedAt` | timestamp \| null | |

Canonical shapes live in `shared/types` + `shared/contracts`, mirrored by Pydantic models in
`backend/services/premium_service.py`. `shared/contracts` wins on any mismatch (D8).

### 11.2 Trust boundary

- **Client is read-only.** `frontend/website/premium/services/premium.service.ts` subscribes to
  `users/{uid}/subscription/current` with `onSnapshot`; `PremiumProvider` exposes it app-wide (mounted
  in `app/App.tsx`, outside all workspace state) via `usePremium()`.
- **Premium activates only on verified settlement.** `backend/services/premium_service.py`
  performs one idempotent Firestore transaction that writes the entitlement, a cross-account
  uniqueness claim and an audit record atomically. It is invoked from exactly one place —
  `backend/services/premium_payment_service.py::stage_b_activation_hook` — and only on a genuine
  transition into `RECONCILED`, which YouPI-PG emits solely after an admin imports a matching
  bank-statement line. A generic `SUCCESS`/`OBSERVED_SUCCESS` webhook never activates Premium.
- **One payment cannot activate two accounts.** The activation transaction claims the bank
  settlement reference (UTR) in the global `premium-settlements` collection; a second account (or a
  second order) presenting the same reference is refused (`duplicate_settlement`) and held for
  manual review.
- **The UID is never taken from the request body.** `backend/api/routers/premium.py` derives it from
  the verified Firebase ID token (`require_firebase_user`); a body `uid` is ignored.
- **The manual activation endpoint is operator-gated.** `POST /premium/activate` is a manual escape
  hatch that returns `503` until the operator provisions `MAX_PREMIUM_ACTIVATION_KEY`, then requires
  the matching `X-MAX-Activation-Key` header (`403` otherwise). Automatic settlement activation does
  not depend on it.

### 11.3 UI entry points (available in every workspace type)

- Shared sidebar: a `Premium` entry (`PREMIUM_NAV_ID` in `workspace/components/WorkspaceSidebar.tsx`)
  plus a plan badge in the footer.
- One centralized purchase page: `premium/pages/PremiumPage.tsx` — never duplicated per dashboard.
- Feature gate: `premium/components/PremiumGate.tsx` wraps premium-only modules; currently the
  **AI Coach** is the sole gated feature, all other modules stay free.
- The centralized YouPI-PG purchase service is `premium/services/premium-payment.service.ts`; it
  initiates checkout only through the trusted backend, never chooses the amount, and never activates
  Premium (the entitlement arrives via the Firestore subscription listener after settlement).

### 11.4 Security rules

`infrastructure/firebase/firestore.rules`:
- `users/{uid}/subscription/{docId}` — `get` for the owner only; **no** client create/update/delete.
- `users/{uid}/premium-payments/{paymentId}` — no client read or write.
- `users/{uid}/premium-activations/{activationId}` — no client read or write.
- `premium-settlements/{settlementId}` — no client read or write.

The Firebase Admin SDK (backend) bypasses these rules and is the only writer of entitlement or
payment verification fields.

### 11.5 Deployment requirements

- `firebase-admin` installed in the backend runtime (used lazily by the trusted storage layer).
- `FIREBASE_SERVICE_ACCOUNT_JSON` provisioned on the server (Admin credentials).
- `MAX_PREMIUM_ACTIVATION_KEY` set only when the operator intentionally enables the *manual*
  `POST /premium/activate` escape hatch (automatic settlement activation does not need it).
- Firestore rules deployed manually — **never** auto-deploy from client scripts.
