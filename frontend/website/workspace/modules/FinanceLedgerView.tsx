import { useState } from "react";
import type { FormEvent } from "react";

import { Button, Input, cn } from "@max/ui";

import type { UseWorkspaceItemsResult } from "@/workspace/hooks/useWorkspaceItems";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export interface FinanceLedgerViewProps {
  moduleId: string;
  moduleLabel: string;
  itemsState: UseWorkspaceItemsResult;
  onBackToDashboard: () => void;
}

export function FinanceLedgerView({
  moduleId,
  moduleLabel,
  itemsState,
  onBackToDashboard,
}: FinanceLedgerViewProps) {
  const { items, loading, error, createItem, deleteItem } = itemsState;
  const ledgerItems = items.filter((i) => i.moduleId === moduleId && i.entryType === "ledger");

  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [entryKind, setEntryKind] = useState<"revenue" | "expense">("revenue");
  const [category, setCategory] = useState("General");
  const [date, setDate] = useState(getLocalTodayIso());
  const [saving, setSaving] = useState(false);

  const totalRevenue = ledgerItems
    .filter((i) => i.entryKind === "revenue")
    .reduce((sum, i) => sum + (i.amount ?? 0), 0);
  const totalExpenses = ledgerItems
    .filter((i) => i.entryKind === "expense")
    .reduce((sum, i) => sum + (i.amount ?? 0), 0);
  const netBalance = totalRevenue - totalExpenses;

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!title.trim() || !Number.isFinite(numeric) || numeric <= 0 || saving) return;
    setSaving(true);
    try {
      await createItem({
        moduleId,
        entryType: "ledger",
        title,
        content: "",
        entryKind,
        amount: numeric,
        category,
        dueDate: date || getLocalTodayIso(),
        status: "recorded",
      });
      setTitle("");
      setAmount("");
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
        <p className="text-xs text-muted-foreground">
          User-entered revenue and expense ledger. Totals reflect only recorded entries.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4 shadow-card">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Revenue</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-emerald-400">
            ${totalRevenue.toFixed(2)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-card">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Expenses</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-destructive">
            ${totalExpenses.toFixed(2)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-card">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Net Balance</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            ${netBalance.toFixed(2)}
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          {error}
        </div>
      )}

      <form
        onSubmit={handleAdd}
        className="grid gap-3 rounded-xl border border-border bg-card p-5 shadow-card sm:grid-cols-6"
      >
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Description (e.g. Stripe payout, hosting)"
          className="sm:col-span-2"
        />
        <Input
          type="number"
          step="0.01"
          min="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount"
        />
        <Input
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="Category"
        />
        <select
          aria-label="Entry type"
          value={entryKind}
          onChange={(e) => setEntryKind(e.target.value as "revenue" | "expense")}
          className="h-10 rounded-md border border-border bg-background-secondary px-3 text-xs text-foreground"
        >
          <option value="revenue">Revenue (+)</option>
          <option value="expense">Expense (-)</option>
        </select>
        <div className="flex gap-2">
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="min-w-0 flex-1"
          />
          <Button type="submit" disabled={saving || !title.trim() || !amount}>
            {saving ? "Saving…" : "Record"}
          </Button>
        </div>
      </form>

      {loading ? (
        <div className="text-xs text-muted-foreground">Loading ledger…</div>
      ) : ledgerItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-xs text-muted-foreground">
          No financial entries recorded yet.
        </div>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-card">
          {ledgerItems.map((entry) => (
            <div key={entry.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
              <div>
                <div className="font-medium text-foreground">{entry.title}</div>
                <div className="text-[11px] text-muted-foreground">
                  {entry.dueDate} {entry.category ? `· ${entry.category}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span
                  className={cn(
                    "font-semibold tabular-nums",
                    entry.entryKind === "revenue" ? "text-emerald-400" : "text-destructive",
                  )}
                >
                  {entry.entryKind === "revenue" ? "+" : "-"}${(entry.amount ?? 0).toFixed(2)}
                </span>
                <button
                  type="button"
                  onClick={() => void deleteItem(entry.id)}
                  className="text-destructive hover:underline"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
