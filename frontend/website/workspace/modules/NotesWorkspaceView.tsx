import { useState } from "react";
import type { FormEvent } from "react";

import { Button, Input, Textarea } from "@max/ui";

import type { UseWorkspaceItemsResult } from "@/workspace/hooks/useWorkspaceItems";
import type { WorkspaceItemRecord } from "@/workspace/types/workspace.types";

export interface NotesWorkspaceViewProps {
  moduleId: string;
  moduleLabel: string;
  moduleDescription: string;
  defaultCategory?: string;
  itemsState: UseWorkspaceItemsResult;
  onBackToDashboard: () => void;
}

export function NotesWorkspaceView({
  moduleId,
  moduleLabel,
  moduleDescription,
  defaultCategory = "",
  itemsState,
  onBackToDashboard,
}: NotesWorkspaceViewProps) {
  const { items, loading, error, createItem, updateItem, deleteItem } = itemsState;
  const moduleItems = items.filter((item) => item.moduleId === moduleId);

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState(defaultCategory);
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filtered = moduleItems.filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.content.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q)
    );
  });

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      if (editingId) {
        await updateItem(editingId, { title, content, category });
        setEditingId(null);
      } else {
        await createItem({
          moduleId,
          entryType: "note",
          title,
          content,
          category,
          status: "active",
        });
      }
      setTitle("");
      setContent("");
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (item: WorkspaceItemRecord) => {
    setEditingId(item.id);
    setTitle(item.title);
    setContent(item.content);
    setCategory(item.category);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <button
            type="button"
            onClick={onBackToDashboard}
            className="text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            ← Back to Dashboard
          </button>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            {moduleLabel}
          </h1>
          <p className="text-xs text-muted-foreground">{moduleDescription}</p>
        </div>
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search entries…"
          className="h-8 w-full text-xs sm:w-56"
        />
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="space-y-3 rounded-xl border border-border bg-card p-5 shadow-card"
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={`New ${moduleLabel.toLowerCase()} title…`}
            className="sm:col-span-2"
            disabled={saving}
          />
          <Input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Category (e.g. CS101, Q4)"
            disabled={saving}
          />
        </div>
        <Textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Write structured notes, takeaways, or reflections…"
          rows={4}
          disabled={saving}
        />
        <div className="flex justify-end gap-2">
          {editingId && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditingId(null);
                setTitle("");
                setContent("");
              }}
            >
              Cancel edit
            </Button>
          )}
          <Button type="submit" size="sm" disabled={saving || !title.trim()}>
            {saving ? "Saving…" : editingId ? "Update entry" : "Save entry"}
          </Button>
        </div>
      </form>

      {loading ? (
        <div className="text-xs text-muted-foreground">Loading entries…</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-xs text-muted-foreground">
          No entries in {moduleLabel} yet. Add your first note above.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 shadow-card"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-sm font-semibold text-foreground">{item.title}</h2>
                  {item.category && (
                    <span className="shrink-0 rounded bg-background-secondary px-2 py-0.5 text-[10px] text-muted-foreground">
                      {item.category}
                    </span>
                  )}
                </div>
                {item.content && (
                  <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                    {item.content}
                  </p>
                )}
              </div>
              <div className="mt-3 flex items-center justify-end gap-2 border-t border-border pt-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => startEdit(item)}
                  className="font-medium text-primary hover:underline"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void deleteItem(item.id)}
                  className="text-destructive hover:underline"
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

