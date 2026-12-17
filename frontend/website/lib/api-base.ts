/**
 * Resolves the MAX FastAPI base URL for `frontend/website`:
 * - Explicit `VITE_API_BASE_URL` takes precedence (e.g. `http://localhost:8000` or `/api`).
 * - In production builds on Vercel, defaults to `/api` (routed to the `backend`
 *   service via root `vercel.json` rewrites).
 * - In local dev/test, defaults to `http://localhost:8000`.
 */
export function getBackendBaseUrl(): string {
  const raw = import.meta.env.VITE_API_BASE_URL;
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw.trim().replace(/\/+$/, "");
  }
  return import.meta.env.PROD ? "/api" : "http://localhost:8000";
}

