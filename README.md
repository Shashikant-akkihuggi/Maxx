# MAX — AI-Powered Personal Productivity Platform

> MAX is a **local-first**, AI-powered personal productivity platform. It helps people manage
> tasks, goals, habits, focus sessions, calendars and planning — with a **local AI productivity
> coach** that keeps working even when you are offline.

**Project status: Phase 0 — Foundation complete; Phase 1 — Tooling & Scaffolding in progress.**
The repository currently contains the architecture, the folder structure and minimal runnable
skeletons. Product features are implemented in later phases.

---

## Overview

MAX is delivered as three cooperating surfaces on top of a shared foundation:

1. **Public website** — interactive landing page, sign-up / log-in entry point.
2. **Desktop application** — the main product (Tauri 2 + React). Users choose a **pre-built
   workspace** or build a **custom workspace**. Data is stored locally and synced to the cloud.
3. **Local AI engine** — an on-device productivity coach powered by Ollama (Gemma-class model).

Planned product capabilities: task management, goal management, habit tracking, a focus timer,
calendar & planning, productivity analytics, a local AI coach, multiple workspaces, and a custom
workspace builder.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the system design and
[PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md) for the folder layout and ownership rules.

---

## Technology Stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| Website & desktop UI | React + TypeScript + Tailwind CSS + shadcn/ui | One UI language across website and desktop |
| Desktop shell | Tauri 2 + Rust | Native window, filesystem, IPC, background sync |
| Backend API | Python + FastAPI | Auth-token verification, contract validation, AI orchestration |
| Cloud | Firebase Authentication + Cloud Firestore | Identity and multi-device data sync |
| Local database | SQLite | Offline-first source of truth on the desktop |
| Local AI | Ollama + Gemma-class model | On-device productivity coach |
| Monorepo tooling | pnpm workspaces + Turborepo | JS/TS orchestration and task caching |
| Python tooling | uv | Backend and AI-engine dependency management |

> The stack above is the **agreed baseline**. Additional dependencies are evaluated deliberately —
> see *Technology Decisions* and *Architectural Risks* in [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Prerequisites

- **Node.js** LTS (>= 20) + **pnpm**
- **Python** 3.11+ and **uv** (backend + AI engine)
- **Rust** stable toolchain + **Tauri 2** prerequisites for your OS (desktop app)
- **Ollama** installed locally with a Gemma-class model pulled (`ollama pull gemma`) — for the AI coach
- **Firebase** project access (Authentication + Firestore)

---

## Installation

```bash
# 1. Clone
git clone <repository-url> Maxx
cd Maxx

# 2. JavaScript/TypeScript workspaces
pnpm install

# 3. Python environments (created on first run)
uv sync --project backend
uv sync --project ai-engine

# 4. Configuration
cp .env.example .env    # PowerShell: Copy-Item .env.example .env
# then fill in the required values
```

---

## Development Commands

| Command | Purpose |
| --- | --- |
| `pnpm install` | Install JS/TS workspace dependencies |
| `pnpm dev:website` | Run the public website locally (http://localhost:5173) |
| `pnpm dev:desktop` | Run the Tauri desktop app in dev mode |
| `pnpm dev:api` | Run the FastAPI backend (http://localhost:8000) |
| `pnpm dev:ai` | Run the local AI engine smoke entrypoint |
| `pnpm build` | Build all JS/TS workspaces |
| `pnpm lint` | Lint all JS/TS workspaces |
| `pnpm typecheck` | Type-check all JS/TS workspaces |
| `pnpm format` | Format the repository with Prettier |

---

## Repository Layout (top level)

```
frontend/       User-facing apps: website (landing + auth) and desktop (Tauri + React)
backend/        FastAPI backend: api, modules, database, authentication, services
ai-engine/      Local AI engine: models, inference, prompts, analysis, recommendations
shared/         Shared libraries: types, contracts, utilities, config
infrastructure/ Firebase rules/config and local dev infrastructure
scripts/        Repository automation and developer scripts
assets/         Branding assets (official MAX logo, committed unmodified)
```

The three primary documents live in the repository root:
[README.md](README.md) · [ARCHITECTURE.md](ARCHITECTURE.md) · [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md).

---

## Branding

The official MAX logo is supplied by the project owner and lives in `assets/branding/`. It must be
used **exactly as provided** — never redesigned, redrawn, recolored or replaced, and its original
proportions must be preserved.
