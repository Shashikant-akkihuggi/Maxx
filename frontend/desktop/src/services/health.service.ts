import type { HealthStatus } from "@max/contracts";
import { invoke } from "@tauri-apps/api/core";

/** Calls the native health command over the Tauri IPC bridge. */
export function getHealth(): Promise<HealthStatus> {
  return invoke<HealthStatus>("health_check");
}
