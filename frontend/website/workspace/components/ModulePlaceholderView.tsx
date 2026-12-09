import { Button } from "@max/ui";

import { WorkspaceModuleIcon } from "@/workspace/components/WorkspaceModuleIcon";
import type { WorkspaceModuleMeta } from "@/workspace/types/workspace.types";

export interface ModulePlaceholderViewProps {
  module: WorkspaceModuleMeta;
  onBackToDashboard: () => void;
}

/**
 * Calm, structured empty-state view for modules scheduled in upcoming phases.
 * Displays real module scope without fabricated items or placeholder metrics.
 */
export function ModulePlaceholderView({
  module,
  onBackToDashboard,
}: ModulePlaceholderViewProps) {
  return (
    <div className="space-y-5">
      <div>
        <button
          type="button"
          onClick={onBackToDashboard}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-3.5 w-3.5"
            aria-hidden="true"
          >
            <path d="M15 18l-6-6 6-6" />
          </svg>
          Back to Dashboard
        </button>
      </div>

      <div className="max-w-2xl rounded-xl border border-border bg-card p-6 shadow-card sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-background-secondary text-primary">
              <WorkspaceModuleIcon moduleId={module.id} className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-foreground">
                {module.label}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">{module.description}</p>
            </div>
          </div>

          <span className="rounded-md border border-border bg-background-secondary px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
            {module.group} · Next phase
          </span>
        </div>

        <div className="mt-6 border-t border-border pt-5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Module scope
          </div>
          <ul className="mt-3 space-y-2.5">
            {module.capabilities.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm text-foreground">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <span className="text-xs text-muted-foreground">{module.phaseNote}</span>
          <Button type="button" variant="outline" size="sm" onClick={onBackToDashboard}>
            Return to Dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}
