import { Logo, cn } from "@max/ui";

import { IconAnalytics, IconFocus, IconGoals, IconHabits, IconTasks } from "./icons";

const sidebarItems = [
  { label: "Overview", icon: IconAnalytics },
  { label: "Tasks", icon: IconTasks },
  { label: "Goals", icon: IconGoals },
  { label: "Habits", icon: IconHabits },
  { label: "Focus", icon: IconFocus },
];

const columns = [
  {
    title: "To do",
    cards: [
      { label: "Outline launch plan", meta: "Work" },
      { label: "Read chapter 4", meta: "Learning" },
    ],
  },
  {
    title: "In progress",
    cards: [
      { label: "Design review — tokens", meta: "Design" },
      { label: "Draft weekly summary", meta: "Admin" },
    ],
  },
  {
    title: "Done",
    cards: [
      { label: "Inbox zero", meta: "Today" },
      { label: "Morning routine", meta: "Habit" },
    ],
  },
];

/**
 * Illustrative desktop-workspace concept used in the product showcase. This is
 * a design illustration of the intended interface — not a screenshot of a
 * shipped build.
 */
export function AppPreview({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "max-glass-panel overflow-hidden rounded-2xl",
        className,
      )}
    >
      <div className="flex items-center gap-2 border-b border-white/[0.08] bg-[#06110C]/65 px-4 py-3">
        <span className="h-2.5 w-2.5 rounded-full bg-[#A31C1B]/80" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#F5F3EF]/35" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#2A8A5C]/75" />
        <span className="ml-3 text-xs text-[#D0D0D0]/80">MAX — Workspace</span>
      </div>

      <div className="grid min-h-[420px] grid-cols-1 sm:grid-cols-[176px_1fr]">
        <aside
          data-universe-sidebar
          className="hidden flex-col gap-1 border-r border-white/[0.08] bg-[#06110C]/45 p-3 sm:flex"
        >
          <div className="mb-3 px-2">
            <Logo size={20} />
          </div>
          {sidebarItems.map((item, index) => {
            const Icon = item.icon;
            const active = index === 1;
            return (
              <div
                key={item.label}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors",
                  active
                    ? "bg-accent font-medium text-accent-foreground"
                    : "text-muted-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </div>
            );
          })}
        </aside>

        <div className="flex flex-col gap-5 p-5">
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "Focus today", value: "1h 40m" },
              { label: "Tasks done", value: "6" },
              { label: "Habit streak", value: "12d" },
            ].map((stat) => (
              <div
                key={stat.label}
                data-universe-stat
                className="max-glass-chip rounded-xl p-3"
              >
                <div className="text-xs text-[#D0D0D0]/80">{stat.label}</div>
                <div className="mt-1 text-lg font-semibold tracking-tight text-[#F5F3EF]">
                  {stat.value}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {columns.map((column) => (
              <div key={column.title} className="flex flex-col gap-3">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {column.title}
                  </span>
                  <span className="text-xs text-muted-foreground">{column.cards.length}</span>
                </div>
                {column.cards.map((card) => (
                  <div
                    key={card.label}
                    data-universe-card
                    className="max-glass-chip rounded-xl p-3"
                  >
                    <div className="text-sm font-medium text-foreground">{card.label}</div>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                        {card.meta}
                      </span>
                      <span className="h-4 w-4 rounded-full bg-accent" />
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
