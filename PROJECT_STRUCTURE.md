# MAX — Project Structure

Complete folder tree, the purpose of each major folder, file-organization rules and agent ownership
boundaries. Update this file when the structure changes — do not create new documents.

---

## 1. Folder Tree

```
Maxx/
├── frontend/                         # Everything the user sees (never mixes with backend)
│   ├── website/                      # Public marketing website + auth entry (@max/website)
│   │   ├── app/                      # Shell: entrypoint, providers, global styles
│   │   ├── landing-page/             # Landing module (components · services · types)
│   │   ├── authentication/           # Sign-up / log-in module (components · services · types)
│   │   ├── workspace/                # Workspace shell, dashboards, modules (components · services · types)
│   │   ├── premium/                  # App-wide Premium entitlement (context · components · services · types)
│   │   └── lib/                      # Website-only utilities
│   │
│   └── desktop/                      # Tauri 2 desktop application (@max/desktop)
│       ├── src/                      # React UI (the renderer)
│       │   ├── app/                  # Window shell, routing, providers
│       │   ├── features/             # Feature modules (tasks, goals, habits, focus, …)
│       │   ├── components/           # Desktop-only shared UI
│       │   ├── services/             # Calls Tauri commands / feature services
│       │   ├── stores/               # Client state (UI/session)
│       │   ├── lib/                  # Utilities, config, helpers
│       │   └── types/                # Desktop-local TypeScript types
│       └── src-tauri/                # Rust core (native shell)
│           └── src/
│               ├── commands/         # Tauri IPC command surface (the bridge)
│               ├── db/               # SQLite access + migrations
│               ├── sync/             # Firestore sync engine + outbox
│               └── ai/               # Bridge to the local AI engine
│
├── backend/                          # FastAPI backend (Python) — thin, server-only
│   ├── api/                          # Application factory + versioned routers
│   │   ├── main.py                   # FastAPI entrypoint
│   │   └── routers/                  # One router per feature area
│   ├── modules/                      # Feature modules (domain logic, schemas, routers)
│   ├── database/                     # Server-side persistence + migrations
│   ├── authentication/               # Firebase ID-token verification
│   └── services/                     # Cross-cutting services (AI orchestration, sync metadata)
│
├── ai-engine/                        # Local AI engine (Python) — independent of backend
│   ├── main.py                       # Engine entrypoint
│   ├── models/                       # Model selection & lifecycle
│   ├── inference/                    # Ollama HTTP client + generation
│   ├── prompts/                      # Versioned prompt templates
│   ├── analysis/                     # Productivity analysis over local data
│   └── recommendations/              # Coaching recommendations
│
├── shared/                           # Shared libraries (consumed by any layer)
│   ├── types/                        # @max/types — shared domain types
│   ├── contracts/                    # @max/contracts — cross-boundary communication contracts
│   ├── utilities/                    # @max/utilities — shared TS utilities (cn)
│   └── config/                       # @max/config — tsconfig + Tailwind presets
│
├── infrastructure/                   # Infrastructure-as-code / config
│   ├── firebase/                     # Firestore rules, indexes, project config
│   └── docker/                       # Local dev containers
│
├── scripts/                          # Repo automation & developer scripts
├── assets/
│   └── branding/                     # Official MAX logo (committed unmodified)
│
├── .editorconfig
├── .env.example
├── .gitignore
├── .npmrc
├── .prettierrc
├── package.json
├── pnpm-workspace.yaml
├── turbo.json
├── README.md
├── ARCHITECTURE.md
└── PROJECT_STRUCTURE.md
```

> **Documentation lives at the repository root.** The three primary documents (`README.md`,
> `ARCHITECTURE.md`, `PROJECT_STRUCTURE.md`) are the only Markdown files in the project, so no
> separate `docs/` folder is created. Supporting diagrams, if ever needed, live beside the document
> that references them — not in a new folder.

> **Skeleton only.** Empty leaf directories are kept in Git with a `.gitkeep`. Feature subfolders
> (for example `frontend/desktop/src/features/tasks/**`) are created when the feature is built —
> never in advance.

---

## 2. Purpose of Each Major Folder

| Folder | Purpose | Notes |
| --- | --- | --- |
| `frontend/website` | Public website: landing page, sign-up/log-in, funnel into the desktop app | Thin; Auth + Firebase SDK only |
| `frontend/website/landing-page` | The interactive landing experience | Own `components/`, `services/`, `types/` |
| `frontend/website/authentication` | Sign-up / log-in entry | Own `components/`, `services/`, `types/` |
| `frontend/website/workspace` | Workspace shell: dashboards, sidebar, per-module views | Shared by every workspace type |
| `frontend/website/premium` | App-wide Premium entitlement UI + read-only Firestore client | Keyed to Firebase UID, never a workspace |
| `frontend/desktop` | The MAX product — Tauri shell plus React UI | UI (`src`) split from native core (`src-tauri`) |
| `frontend/desktop/src` | Renderer: features, components, stores, services | Never touches DB/FS directly |
| `frontend/desktop/src-tauri` | Native core: IPC, SQLite, sync, AI bridge | The only place with DB/FS access |
| `backend/api` | FastAPI application factory and routers | Thin: auth + orchestration |
| `backend/modules` | Per-domain backend logic (routers, schemas, business rules) | One package per module |
| `backend/database` | Server-side persistence and migrations | Firestore is the canonical cloud store |
| `backend/authentication` | Firebase token verification, request identity | Never trusts the client |
| `backend/services` | Cross-cutting services shared by modules | No UI concerns |
| `ai-engine` | Local AI: Ollama client, prompts, analysis, recommendations | No product persistence |
| `shared/types` | Cross-layer domain types | Consumed by all layers |
| `shared/contracts` | Frozen communication contracts between frontend, backend and AI engine | Single source of boundary truth |
| `shared/utilities` | Environment-agnostic TS helpers (e.g. `cn`) | No app-specific logic |
| `shared/config` | Shared tsconfig + Tailwind presets | Keeps tooling consistent |
| `infrastructure/firebase` | Firestore rules, indexes, project config | Default-deny security rules |
| `infrastructure/docker` | Local dev containers | Optional, dev-only |
| `scripts` | Bootstrap, dev orchestration, codegen helpers | Cross-language glue |
| `assets/branding` | Official MAX logo and brand assets | Never modify the logo |

---

## 3. File Organization Rules

1. **Feature-based first.** Inside an application, group by feature (`landing-page/…`), then by
   concern within a feature (`components/`, `services/`, `types/`, `hooks/`, `utils/`).
2. **Frontend and backend never mix.** `frontend/**` and `backend/**` share only `shared/**` contracts.
3. **Website and desktop stay separate.** They are independent applications, not one codebase.
4. **The AI engine is independent of the backend.** It is not imported by `backend/**`; the two
   communicate only through shared contracts.
5. **One responsibility per file.** No monolithic files; no oversized components.
6. **Services own I/O.** All API / Tauri / Firestore / Ollama calls live in `services/` — never in
   components.
7. **Shared types are centralized.** Cross-layer shapes live in `shared/types` and
   `shared/contracts`; never redefine them per app.
8. **No duplication.** Promote genuinely shared UI/logic to `shared/` instead of copying it.
9. **No circular dependencies.** Import order is one-directional: `shared → modules/features → app`.
10. **Keep the root clean.** Only repo-level config and the three documents live in the repository
    root — no application files.
11. **Secrets out of source.** Configuration via environment variables; `.env` is ignored,
    `.env.example` documents required keys.
12. **No speculative scaffolds.** Do not create placeholder files for unbuilt features.

### Naming conventions

| Item | Convention | Example |
| --- | --- | --- |
| TS/JS folders & files | `kebab-case` | `focus-timer.service.ts` |
| React components / types | `PascalCase` | `TaskBoard.tsx`, `Workspace` |
| Hooks | `use` prefix | `useTasks` |
| Python modules | `snake_case` | `task_service.py` |
| Python packages | `snake_case` | `authentication/` |
| Rust modules | `snake_case` | `sync_engine.rs` |
| API routes | plural, versioned | `/api/v1/tasks` |
| npm packages | `@max/<name>` | `@max/contracts` |

---

## 4. Agent Ownership Boundaries

Each directory has exactly **one owning agent**. Never write outside your ownership — request the
change from the owner (see [ARCHITECTURE.md §7](ARCHITECTURE.md)).

| Agent | Owned paths | Must not touch |
| --- | --- | --- |
| **Architect Agent** | root config, `shared/config/**`, the three root documents, contracts & reviews | feature code in `frontend/**`, `backend/**`, `ai-engine/**` |
| **Frontend Agent** | `frontend/website/**`, `frontend/desktop/src/**`, `shared/ui/**`, `shared/utilities/**` | `src-tauri/**`, `backend/**`, `ai-engine/**` |
| **Desktop Engineer Agent** | `frontend/desktop/src-tauri/**` | React UI, backend, AI engine internals |
| **Backend Agent** | `backend/**` | UI, desktop core, AI engine internals |
| **AI Engineer Agent** | `ai-engine/**` | product persistence, UI, backend |
| **Integration Agent** | `infrastructure/**`, `scripts/**`, `.github/**`, sync & AI bridge wiring | feature logic owned by others |

**Shared-contract rule:** `shared/types`, `shared/contracts` and `shared/utilities` are shared.
Changes there require the owning consumer's sign-off and flow through the Architect Agent's review.

**Branch rule:** work happens on `feature/<agent>/<scope>` off `develop`; cross-cutting work uses
`integration/<scope>`. `main` is protected — merge via reviewed PR only.
