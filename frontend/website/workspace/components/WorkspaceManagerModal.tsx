import { useState } from "react";

import type { WorkspaceSetupMode } from "@max/types";
import { Button, Input, Modal, cn } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { CustomWorkspaceBuilderWizard } from "@/workspace/components/CustomWorkspaceBuilderWizard";
import { getWorkspaceProfileOption } from "@/workspace/data/profiles";
import type { UseWorkspaceSessionResult } from "@/workspace/hooks/useWorkspaceSession";
import type { CustomWorkspaceConfigInput } from "@/workspace/types/workspace.types";

export interface WorkspaceManagerModalProps {
  open: boolean;
  onClose: () => void;
  session: UseWorkspaceSessionResult;
  userDisplayName?: string | null;
  onWorkspaceActivated?: () => void;
}

/**
 * Multi-workspace manager:
 * Create independent workspaces (Pre-built, Multi-Profile Hybrid, or Blank),
 * switch, rename, duplicate, set default, archive, restore, and delete with confirmation.
 */
export function WorkspaceManagerModal({
  open,
  onClose,
  session,
  userDisplayName,
  onWorkspaceActivated,
}: WorkspaceManagerModalProps) {
  const {
    activeWorkspace,
    activeWorkspaces,
    archivedWorkspaces,
    submitting,
    error,
    createWorkspace,
    switchWorkspace,
    saveWorkspaceSetup,
    duplicateExistingWorkspace,
    archiveExistingWorkspace,
    restoreArchivedWorkspace,
    deleteExistingWorkspace,
    makeDefaultWorkspace,
  } = session;

  const [creatingMode, setCreatingMode] = useState<"none" | "choose" | "custom-wizard">("none");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleClose = () => {
    setCreatingMode("none");
    setConfirmDeleteId(null);
    setRenamingId(null);
    onClose();
  };

  const handleSwitch = async (id: string) => {
    const next = await switchWorkspace(id);
    if (next) {
      onWorkspaceActivated?.();
      handleClose();
    }
  };

  const handleCreateCustom = async (params: {
    setupMode: WorkspaceSetupMode;
    config: CustomWorkspaceConfigInput;
  }) => {
    const created = await createWorkspace("custom", {
      setupMode: params.setupMode,
      config: params.config,
      userDisplayName,
    });
    if (created) {
      setCreatingMode("none");
      onWorkspaceActivated?.();
      handleClose();
    }
  };

  const handleCreatePrebuilt = async () => {
    const created = await createWorkspace("prebuilt", {
      config: { name: `MAX Workspace ${activeWorkspaces.length + 1}` },
    });
    if (created) {
      setCreatingMode("none");
      onWorkspaceActivated?.();
      handleClose();
    }
  };

  const handleRenameSubmit = async (id: string) => {
    const clean = renameDraft.trim();
    if (!clean) return;
    if (activeWorkspace?.id === id) {
      await saveWorkspaceSetup({ name: clean });
    } else {
      await switchWorkspace(id);
    }
    setRenamingId(null);
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      size="xl"
      className="theme-workspace max-h-[88vh] overflow-y-auto"
      title={
        creatingMode === "custom-wizard"
          ? "Create Custom Workspace"
          : "Workspaces"
      }
      description={
        creatingMode === "custom-wizard"
          ? "Combine profiles or start blank in an independent workspace."
          : "Switch between independent workspaces, duplicate setups, archive, or create a new environment."
      }
    >
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {error}
        </div>
      )}

      {creatingMode === "custom-wizard" ? (
        <div className="rounded-xl bg-[#171717] p-4">
          <CustomWorkspaceBuilderWizard
            userDisplayName={userDisplayName}
            submitting={submitting}
            error={error}
            onBackToRoot={() => setCreatingMode("choose")}
            onCreateWorkspace={handleCreateCustom}
          />
        </div>
      ) : creatingMode === "choose" ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              data-testid="new-workspace-custom-btn"
              onClick={() => setCreatingMode("custom-wizard")}
              className="rounded-xl border border-primary/50 bg-primary/10 p-4 text-left transition-colors hover:bg-primary/15"
            >
              <div className="text-sm font-semibold text-foreground">
                Custom Multi-Profile or Blank
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Combine Student, Professional, Developer, Entrepreneur, Personal Life, or start from
                zero.
              </p>
            </button>

            <button
              type="button"
              data-testid="new-workspace-prebuilt-btn"
              disabled={submitting}
              onClick={() => void handleCreatePrebuilt()}
              className="rounded-xl border border-border bg-background-secondary p-4 text-left transition-colors hover:border-primary/40"
            >
              <div className="text-sm font-semibold text-foreground">Pre-built MAX Workspace</div>
              <p className="mt-1 text-xs text-muted-foreground">
                Spin up a clean MAX workspace with the 7 core productivity modules enabled.
              </p>
            </button>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setCreatingMode("none")}>
            ← Back to workspaces
          </Button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Active workspaces ({activeWorkspaces.length})
            </span>
            <div className="flex items-center gap-2.5">
              {submitting && (
                <SpeederLoader
                  variant="inline"
                  showLabel
                  label="Switching…"
                  className="text-muted-foreground"
                />
              )}
              <Button
                type="button"
                size="sm"
                data-testid="create-new-workspace-btn"
                disabled={submitting}
                onClick={() => setCreatingMode("choose")}
              >
                + New workspace
              </Button>
            </div>
          </div>

          <div className="space-y-2.5">
            {activeWorkspaces.map((ws) => {
              const isCurrent = activeWorkspace?.id === ws.id;
              const isConfirmDelete = confirmDeleteId === ws.id;
              return (
                <div
                  key={ws.id}
                  data-testid={`workspace-row-${ws.id}`}
                  className={cn(
                    "rounded-xl border p-3.5 transition-colors",
                    isCurrent
                      ? "border-primary bg-primary/10"
                      : "border-border bg-background-secondary",
                  )}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      {renamingId === ws.id ? (
                        <div className="flex items-center gap-2">
                          <Input
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            className="h-8 text-xs"
                          />
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => void handleRenameSubmit(ws.id)}
                          >
                            Save
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setRenamingId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-foreground">
                            {ws.name}
                          </span>
                          {isCurrent && (
                            <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                              Active
                            </span>
                          )}
                          {ws.isDefault && (
                            <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-400">
                              Default
                            </span>
                          )}
                          <span className="text-[11px] text-muted-foreground">
                            {ws.kind === "prebuilt"
                              ? "Pre-built"
                              : ws.selectedProfiles.length > 0
                                ? ws.selectedProfiles
                                    .map((p) => getWorkspaceProfileOption(p).shortLabel)
                                    .join(" + ")
                                : "Custom"}
                          </span>
                        </div>
                      )}
                      {ws.description && (
                        <p className="truncate text-xs text-muted-foreground">{ws.description}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {!isCurrent && (
                        <Button
                          type="button"
                          size="sm"
                          data-testid={`switch-workspace-${ws.id}`}
                          disabled={submitting}
                          onClick={() => void handleSwitch(ws.id)}
                        >
                          Switch
                        </Button>
                      )}
                      {isCurrent && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={submitting}
                          onClick={() => {
                            setRenamingId(ws.id);
                            setRenameDraft(ws.name);
                          }}
                        >
                          Rename
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        data-testid={`duplicate-workspace-${ws.id}`}
                        disabled={submitting}
                        onClick={() => void duplicateExistingWorkspace(ws.id)}
                      >
                        Duplicate
                      </Button>
                      {!ws.isDefault && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={submitting}
                          onClick={() => void makeDefaultWorkspace(ws.id)}
                        >
                          Set default
                        </Button>
                      )}
                      {activeWorkspaces.length > 1 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          data-testid={`archive-workspace-${ws.id}`}
                          disabled={submitting}
                          onClick={() => void archiveExistingWorkspace(ws.id)}
                        >
                          Archive
                        </Button>
                      )}
                      {activeWorkspaces.length > 1 &&
                        (isConfirmDelete ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            data-testid={`confirm-delete-workspace-${ws.id}`}
                            disabled={submitting}
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void deleteExistingWorkspace(ws.id);
                            }}
                          >
                            Confirm delete
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            data-testid={`delete-workspace-${ws.id}`}
                            disabled={submitting}
                            onClick={() => setConfirmDeleteId(ws.id)}
                            className="text-destructive"
                          >
                            Delete
                          </Button>
                        ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {archivedWorkspaces.length > 0 && (
            <div className="space-y-2 border-t border-border pt-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Archived workspaces ({archivedWorkspaces.length})
              </div>
              <div className="space-y-2">
                {archivedWorkspaces.map((ws) => (
                  <div
                    key={ws.id}
                    data-testid={`archived-workspace-row-${ws.id}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-medium text-muted-foreground">{ws.name}</span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        data-testid={`restore-workspace-${ws.id}`}
                        disabled={submitting}
                        onClick={() => void restoreArchivedWorkspace(ws.id)}
                      >
                        Restore
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        data-testid={`delete-archived-workspace-${ws.id}`}
                        disabled={submitting}
                        onClick={() => void deleteExistingWorkspace(ws.id)}
                        className="text-destructive"
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
