import { useState } from "react";
import type { FormEvent } from "react";

import { Button, Input, cn } from "@max/ui";

import type { UseWorkspaceItemsResult } from "@/workspace/hooks/useWorkspaceItems";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export interface ModularTrackerViewProps {
  moduleId: string;
  moduleLabel: string;
  moduleDescription: string;
  engineType: "tracker" | "flashcards" | "custom";
  defaultCategory?: string;
  itemsState: UseWorkspaceItemsResult;
  onBackToDashboard: () => void;
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso}T00:00:00`);
  const b = new Date(`${toIso}T00:00:00`);
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

export function ModularTrackerView({
  moduleId,
  moduleLabel,
  moduleDescription,
  engineType,
  defaultCategory = "",
  itemsState,
  onBackToDashboard,
}: ModularTrackerViewProps) {
  const { items, loading, error, createItem, updateItem, deleteItem } = itemsState;
  const moduleItems = items.filter((item) => item.moduleId === moduleId);
  const todayIso = getLocalTodayIso();
  const isFlashcard = engineType === "flashcards";
  const isExam = moduleId === "exam-countdown";

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState(defaultCategory);
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<"low" | "medium" | "high" | "urgent">("medium");
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      await createItem({
        moduleId,
        entryType: isFlashcard ? "flashcard" : "tracker",
        title,
        content,
        category,
        priority,
        dueDate: dueDate || null,
        progress: 0,
        status: "active",
      });
      setTitle("");
      setContent("");
      setDueDate("");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-4">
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

      {error && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          {error}
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="space-y-3 rounded-xl border border-border bg-card p-5 shadow-card"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              isFlashcard
                ? "Front / Prompt question…"
                : isExam
                  ? "Exam name (e.g. Algorithms Final)"
                  : `New ${moduleLabel.toLowerCase()} item…`
            }
            className="sm:col-span-2"
            disabled={saving}
          />
          <Input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Category / Topic"
            disabled={saving}
          />
          <Input
            type="date"
            aria-label="Target or due date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            disabled={saving}
          />
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Input
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={isFlashcard ? "Back / Answer explanation…" : "Details, syllabus chapter, notes…"}
            className="flex-1"
            disabled={saving}
          />
          <select
            aria-label="Priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as typeof priority)}
            className="h-10 rounded-md border border-border bg-background-secondary px-3 text-xs text-foreground"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
          <Button type="submit" disabled={saving || !title.trim()}>
            {saving ? "Adding…" : isFlashcard ? "Add flashcard" : "Add item"}
          </Button>
        </div>
      </form>

      {loading ? (
        <div className="text-xs text-muted-foreground">Loading {moduleLabel}…</div>
      ) : moduleItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-xs text-muted-foreground">
          No items recorded in {moduleLabel} yet.
        </div>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-card">
          {moduleItems.map((item) => {
            const done = item.status === "completed";
            const daysLeft = item.dueDate ? daysBetweenIso(todayIso, item.dueDate) : null;
            const flipped = Boolean(flippedIds[item.id]);
            return (
              <div
                key={item.id}
                className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "text-sm font-medium",
                        done ? "text-muted-foreground line-through" : "text-foreground",
                      )}
                    >
                      {item.title}
                    </span>
                    {item.category && (
                      <span className="rounded bg-background-secondary px-2 py-0.5 text-[10px] text-muted-foreground">
                        {item.category}
                      </span>
                    )}
                    {isExam && daysLeft !== null && (
                      <span
                        className={cn(
                          "rounded px-2 py-0.5 text-[10px] font-semibold",
                          daysLeft < 0
                            ? "bg-muted text-muted-foreground"
                            : daysLeft <= 7
                              ? "bg-destructive/15 text-destructive"
                              : "bg-emerald-500/15 text-emerald-400",
                        )}
                      >
                        {daysLeft === 0
                          ? "Today"
                          : daysLeft > 0
                            ? `${daysLeft}d remaining`
                            : `${Math.abs(daysLeft)}d ago`}
                      </span>
                    )}
                    {!isExam && item.dueDate && (
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        Due {item.dueDate}
                      </span>
                    )}
                  </div>

                  {isFlashcard ? (
                    <div className="text-xs text-muted-foreground">
                      <button
                        type="button"
                        onClick={() =>
                          setFlippedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                        }
                        className="font-medium text-primary hover:underline"
                      >
                        {flipped ? "Hide answer" : "Reveal answer"}
                      </button>
                      {flipped && (
                        <div className="mt-1 rounded bg-background-secondary px-3 py-2 text-foreground">
                          {item.content || "No answer recorded."}
                        </div>
                      )}
                    </div>
                  ) : (
                    item.content && <p className="text-xs text-muted-foreground">{item.content}</p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void updateItem(item.id, {
                        status: done ? "active" : "completed",
                        progress: done ? 0 : 100,
                      })
                    }
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-xs font-medium",
                      done
                        ? "border-primary/40 bg-primary/15 text-primary"
                        : "border-border bg-background-secondary text-foreground hover:border-primary",
                    )}
                  >
                    {done ? "Completed" : isFlashcard ? "Mark reviewed" : "Complete"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteItem(item.id)}
                    className="rounded-md border border-border px-2 py-1 text-xs text-destructive hover:bg-destructive/10"
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

