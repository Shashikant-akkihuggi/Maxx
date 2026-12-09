import { useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";

import { Button, Input } from "@max/ui";

import { MAX_WORKSPACE_NAME_LENGTH } from "@/workspace/services/workspace-preferences.service";

export interface WorkspaceNameEditorProps {
  name: string;
  onRename: (nextName: string) => void;
}

/** Inline editable workspace title in the top navigation bar. */
export function WorkspaceNameEditor({ name, onRename }: WorkspaceNameEditorProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [error, setError] = useState<string | null>(null);

  const startEditing = () => {
    setDraft(name);
    setError(null);
    setEditing(true);
  };

  const cancelEditing = () => {
    setDraft(name);
    setError(null);
    setEditing(false);
  };

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed.length === 0) {
      setError("Workspace name cannot be empty.");
      return;
    }
    onRename(trimmed);
    setError(null);
    setEditing(false);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    commit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelEditing();
    }
  };

  if (editing) {
    return (
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <Input
          aria-label="Workspace name"
          data-testid="workspace-name-input"
          value={draft}
          maxLength={MAX_WORKSPACE_NAME_LENGTH}
          autoFocus
          onChange={(event) => {
            setDraft(event.target.value);
            if (error) setError(null);
          }}
          onKeyDown={handleKeyDown}
          className="h-7 w-40 px-2.5 text-xs font-medium sm:w-52"
        />
        <Button type="submit" size="sm" className="h-7 px-2.5 text-xs">
          Save
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={cancelEditing}
          className="h-7 px-2 text-xs text-muted-foreground"
        >
          Cancel
        </Button>
        {error && (
          <span role="alert" className="ml-1 text-[11px] text-destructive">
            {error}
          </span>
        )}
      </form>
    );
  }

  return (
    <div className="group flex min-w-0 items-center gap-1.5">
      <span
        data-testid="workspace-name-display"
        className="truncate text-sm font-semibold tracking-tight text-foreground"
      >
        {name}
      </span>
      <button
        type="button"
        onClick={startEditing}
        aria-label="Rename workspace"
        data-testid="rename-workspace-button"
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground/70 transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-3 w-3"
          aria-hidden="true"
        >
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      </button>
    </div>
  );
}
