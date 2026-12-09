import { Button, Logo, SidebarNav, type NavItem } from "@max/ui";

import { WorkspaceModuleIcon } from "@/workspace/components/WorkspaceModuleIcon";
import { WORKSPACE_MODULES } from "@/workspace/data/modules";
import type { WorkspaceModuleId } from "@/workspace/types/workspace.types";

export interface WorkspaceSidebarProps {
  activeModule: WorkspaceModuleId;
  onSelectModule: (id: WorkspaceModuleId) => void;
  userName: string;
  userEmail: string | null;
  onLogout: () => void;
  isLoggingOut: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

/** Shared sidebar navigation (desktop rail + responsive mobile drawer). */
export function WorkspaceSidebar({
  activeModule,
  onSelectModule,
  userName,
  userEmail,
  onLogout,
  isLoggingOut,
  mobileOpen,
  onCloseMobile,
}: WorkspaceSidebarProps) {
  const navItems: NavItem[] = WORKSPACE_MODULES.map((mod) => ({
    id: mod.id,
    label: mod.label,
    group: mod.group === "Overview" ? undefined : mod.group,
    icon: <WorkspaceModuleIcon moduleId={mod.id} />,
  }));

  const handleSelect = (id: string) => {
    onSelectModule(id as WorkspaceModuleId);
    onCloseMobile();
  };

  const initial = userName.trim().charAt(0).toUpperCase() || "M";

  const footer = (
    <div className="flex items-center justify-between gap-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-sidebar-border bg-card text-xs font-semibold text-foreground"
        >
          {initial}
        </span>
        <div className="min-w-0">
          <div className="truncate text-xs font-medium text-foreground">{userName}</div>
          {userEmail && (
            <div className="truncate text-[11px] text-muted-foreground">{userEmail}</div>
          )}
        </div>
      </div>

      <button
        type="button"
        disabled={isLoggingOut}
        onClick={onLogout}
        title="Sign out"
        aria-label={isLoggingOut ? "Signing out" : "Sign out"}
        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-sidebar-active hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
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
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" x2="9" y1="12" y2="12" />
        </svg>
        <span className="sr-only sm:not-sr-only">
          {isLoggingOut ? "…" : "Out"}
        </span>
      </button>
    </div>
  );

  return (
    <>
      <SidebarNav
        items={navItems}
        activeId={activeModule}
        onSelect={handleSelect}
        className="hidden md:flex"
        header={<Logo size={22} />}
        footer={footer}
      />

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <button
            type="button"
            aria-label="Close workspace navigation"
            className="absolute inset-0 bg-black/55 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 flex h-full">
            <SidebarNav
              items={navItems}
              activeId={activeModule}
              onSelect={handleSelect}
              className="h-full shadow-popover"
              header={
                <div className="flex w-full items-center justify-between">
                  <Logo size={22} />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label="Close menu"
                    onClick={onCloseMobile}
                    className="h-7 px-2 text-xs"
                  >
                    ✕
                  </Button>
                </div>
              }
              footer={footer}
            />
          </div>
        </div>
      )}
    </>
  );
}
