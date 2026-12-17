import { Button, Logo, SidebarNav, cn, type NavItem } from "@max/ui";

import { PremiumBadge } from "@/premium";
import { WorkspaceModuleIcon } from "@/workspace/components/WorkspaceModuleIcon";
import { getCustomModuleDefinition } from "@/workspace/data/custom-module-catalog";
import { WORKSPACE_MODULES } from "@/workspace/data/modules";
import type {
  WorkspaceModuleId,
  WorkspacePageConfig,
} from "@/workspace/types/workspace.types";

const CORE_MODULE_ID_SET = new Set<string>(WORKSPACE_MODULES.map((m) => m.id));

/** Reserved nav id for the centralized Premium page (shared by every workspace). */
export const PREMIUM_NAV_ID = "premium";

/** Reserved nav id for administrator payment review (only visible to verified admins). */
export const ADMIN_REVIEW_NAV_ID = "admin-payments";

function AdminReviewNavIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

function PremiumNavIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l2.6 5.6L20.5 9l-4.2 4.1 1 5.9L12 16.3 6.7 19l1-5.9L3.5 9l5.9-.4z" />
    </svg>
  );
}

export interface WorkspaceSidebarProps {
  activeModule: string;
  onSelectModule: (id: string) => void;
  visibleModules?: readonly string[];
  showGroups?: boolean;
  compact?: boolean;
  customPages?: readonly WorkspacePageConfig[];
  activeCustomPageId?: string | null;
  onSelectCustomPage?: (pageId: string) => void;
  activeWorkspaceName: string;
  workspaceCount?: number;
  onOpenWorkspaceManager?: () => void;
  userName: string;
  userEmail: string | null;
  /** Whether the signed-in user holds an active Premium entitlement. */
  isPremium?: boolean;
  /** Whether the signed-in user is verified as a backend payment administrator. */
  isAdmin?: boolean;
  onLogout: () => void;
  isLoggingOut: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

/** Shared sidebar navigation (desktop rail + mobile drawer + workspace switcher). */
export function WorkspaceSidebar({
  activeModule,
  onSelectModule,
  visibleModules,
  showGroups = true,
  compact = false,
  customPages = [],
  activeCustomPageId = null,
  onSelectCustomPage,
  activeWorkspaceName,
  workspaceCount = 1,
  onOpenWorkspaceManager,
  userName,
  userEmail,
  isPremium = false,
  isAdmin = false,
  onLogout,
  isLoggingOut,
  mobileOpen,
  onCloseMobile,
}: WorkspaceSidebarProps) {
  const coreToRender = visibleModules
    ? WORKSPACE_MODULES.filter(
        (mod) =>
          mod.id === "dashboard" ||
          mod.id === "ai-coach" ||
          mod.id === "advanced-ai" ||
          visibleModules.includes(mod.id),
      )
    : WORKSPACE_MODULES;

  const specializedIds = visibleModules
    ? visibleModules.filter((id) => !CORE_MODULE_ID_SET.has(id))
    : [];

  const extraPages = customPages.filter((p) => p.id !== "overview");

  const navItems: NavItem[] = [
    ...coreToRender.map((mod) => ({
      id: mod.id,
      label: mod.label,
      group: !showGroups || mod.group === "Overview" ? undefined : mod.group,
      icon: <WorkspaceModuleIcon moduleId={mod.id as WorkspaceModuleId} />,
      badge:
        mod.id === "advanced-ai" ? (
          <PremiumBadge label="Premium" />
        ) : undefined,
    })),
    ...specializedIds.map((modId) => {
      const def = getCustomModuleDefinition(modId);
      const label = def
        ? def.label
        : modId.replace(/^custom-/, "").replace(/-/g, " ");
      const groupName = showGroups
        ? def
          ? `${def.category} Modules`
          : "Custom Modules"
        : undefined;
      return {
        id: modId,
        label,
        group: groupName,
        icon: <WorkspaceModuleIcon moduleId="tasks" />,
      };
    }),
    ...extraPages.map((page) => ({
      id: `page:${page.id}`,
      label: page.title,
      group: showGroups ? "Pages" : undefined,
      icon: <WorkspaceModuleIcon moduleId="dashboard" />,
    })),
    {
      id: PREMIUM_NAV_ID,
      label: "Premium",
      group: showGroups ? "Account" : undefined,
      icon: <PremiumNavIcon />,
    },
    ...(isAdmin
      ? [
          {
            id: ADMIN_REVIEW_NAV_ID,
            label: "Admin Panel",
            group: showGroups ? "Account" : undefined,
            icon: <AdminReviewNavIcon />,
          },
        ]
      : []),
  ];

  const activeNavId = activeCustomPageId ? `page:${activeCustomPageId}` : activeModule;

  const handleSelect = (id: string) => {
    if (id.startsWith("page:") && onSelectCustomPage) {
      onSelectCustomPage(id.slice(5));
    } else {
      onSelectModule(id);
    }
    onCloseMobile();
  };

  const switcherButton = onOpenWorkspaceManager ? (
    <button
      type="button"
      data-testid="workspace-switcher-button"
      onClick={onOpenWorkspaceManager}
      className="mt-3 flex w-full items-center justify-between gap-2 rounded-lg border border-sidebar-border bg-card px-2.5 py-1.5 text-left text-xs transition-colors hover:border-primary/50"
    >
      <div className="min-w-0">
        <div className="truncate font-semibold text-foreground">{activeWorkspaceName}</div>
        <div className="text-[10px] text-muted-foreground">
          {workspaceCount} {workspaceCount === 1 ? "workspace" : "workspaces"} · Switch / Manage
        </div>
      </div>
      <span aria-hidden="true" className="text-muted-foreground">
        ⇅
      </span>
    </button>
  ) : null;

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
          <div className="mt-1">
            {isPremium ? (
              <PremiumBadge label="Premium Plan" />
            ) : (
              <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground/75">
                Free plan
              </span>
            )}
          </div>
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
        <span className="sr-only sm:not-sr-only">{isLoggingOut ? "…" : "Out"}</span>
      </button>
    </div>
  );

  return (
    <>
      <SidebarNav
        items={navItems}
        activeId={activeNavId}
        onSelect={handleSelect}
        className={cn("hidden md:flex", compact && "w-52")}
        header={
          <div className="w-full">
            <Logo size={22} />
            {switcherButton}
          </div>
        }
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
              activeId={activeNavId}
              onSelect={handleSelect}
              className="h-full shadow-popover"
              header={
                <div className="w-full">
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
                  {switcherButton}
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
