import { useEffect, useState } from "react";

import type { HealthStatus } from "@max/contracts";

import { cn } from "@/lib/utils";
import { getHealth } from "@/services/health.service";

/**
 * Desktop shell. Phase 1 placeholder that exercises the Tauri IPC bridge;
 * productivity features are added in later phases.
 */
export function App() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getHealth()
      .then(setHealth)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  return (
    <main className={cn("min-h-screen", "flex flex-col items-center justify-center gap-4")}>
      <h1 className="text-4xl font-bold tracking-tight">MAX</h1>
      {error ? (
        <p className="text-destructive">Native bridge unavailable: {error}</p>
      ) : (
        <p className="text-muted-foreground">
          {health ? `Core ${health.status} · v${health.version}` : "Connecting to core…"}
        </p>
      )}
    </main>
  );
}
