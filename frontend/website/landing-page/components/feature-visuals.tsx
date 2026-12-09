import type { ReactNode } from "react";

import { cn } from "@max/ui";

import type { FeatureKind } from "@/landing-page/types/landing";

/**
 * Bespoke, illustrative visuals for the five productivity pillars. Each pillar
 * gets a purpose-built mini-interface rather than a repeated generic card.
 *
 * These are clearly interface illustrations of the intended product, not
 * screenshots of shipped features.
 */

function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "max-glass-panel relative overflow-hidden rounded-2xl p-5",
        className,
      )}
    >
      {children}
    </div>
  );
}

function TaskVisual() {
  const tasks = [
    { label: "Draft Q3 product brief", meta: "Work", done: true },
    { label: "Review design-system tokens", meta: "Design", done: true },
    { label: "Prepare focus session", meta: "Today", done: false },
    { label: "Inbox: reply to team", meta: "Inbox", done: false },
  ];

  return (
    <Panel>
      <div className="mb-4 flex items-center justify-between">
        <span className="text-sm font-semibold text-foreground">Today</span>
        <span className="rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-accent-foreground">
          2 of 4 done
        </span>
      </div>
      <ul className="flex flex-col gap-2">
        {tasks.map((task) => (
          <li
            key={task.label}
            className="max-glass-chip flex items-center gap-3 rounded-lg px-3 py-2.5"
          >
            <span
              className={cn(
                "flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border",
                task.done ? "border-primary bg-primary text-primary-foreground" : "border-input",
              )}
            >
              {task.done && (
                <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={3}>
                  <path d="m5 12.5 4.5 4.5L19 7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </span>
            <span
              className={cn(
                "flex-1 text-sm",
                task.done ? "text-muted-foreground line-through" : "text-foreground",
              )}
            >
              {task.label}
            </span>
            <span className="text-xs text-muted-foreground">{task.meta}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function ProgressRing({ value }: { value: number }) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 80 80" className="h-20 w-20">
      <circle cx="40" cy="40" r={radius} fill="none" stroke="hsl(var(--border))" strokeWidth={7} />
      <circle
        cx="40"
        cy="40"
        r={radius}
        fill="none"
        stroke="hsl(var(--primary))"
        strokeWidth={7}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - value)}
        transform="rotate(-90 40 40)"
      />
      <text
        x="40"
        y="45"
        textAnchor="middle"
        className="fill-foreground text-base font-semibold"
        style={{ fontSize: 16 }}
      >
        {Math.round(value * 100)}%
      </text>
    </svg>
  );
}

function GoalVisual() {
  const milestones = [
    { label: "Foundation phase", done: true },
    { label: "Build consistency", done: true },
    { label: "Full distance", done: false },
  ];

  return (
    <Panel>
      <div className="flex items-center gap-5">
        <ProgressRing value={0.68} />
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-primary">Outcome goal</span>
          <span className="text-sm font-semibold text-foreground">Run a half marathon</span>
          <span className="text-xs text-muted-foreground">3 milestones · 2 tasks linked</span>
        </div>
      </div>
      <div className="mt-5 flex flex-col gap-2">
        {milestones.map((milestone) => (
          <div
            key={milestone.label}
            className="max-glass-chip flex items-center gap-3 rounded-lg px-3 py-2"
          >
            <span
              className={cn(
                "h-2 w-2 rounded-full",
                milestone.done ? "bg-primary" : "bg-border",
              )}
            />
            <span className={cn("text-sm", milestone.done ? "text-foreground" : "text-muted-foreground")}>
              {milestone.label}
            </span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function HabitVisual() {
  // 5 weeks x 7 days; a plausible streak pattern.
  const pattern = [
    [1, 1, 0, 1, 1, 1, 1],
    [1, 1, 1, 1, 0, 1, 1],
    [1, 1, 1, 1, 1, 1, 1],
    [1, 0, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 0, 0],
  ];

  return (
    <Panel>
      <div className="mb-4 flex items-center justify-between">
        <div className="flex flex-col">
          <span className="text-sm font-semibold text-foreground">Morning routine</span>
          <span className="text-xs text-muted-foreground">Daily habit</span>
        </div>
        <span className="rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-accent-foreground">
          12 day streak
        </span>
      </div>
      <div className="flex flex-col gap-1.5">
        {pattern.map((week, weekIndex) => (
          <div key={weekIndex} className="grid grid-cols-7 gap-1.5">
            {week.map((day, dayIndex) => (
              <span
                key={dayIndex}
                className={cn(
                  "aspect-square rounded-md",
                  day ? "bg-primary/80" : "border border-border bg-card",
                )}
              />
            ))}
          </div>
        ))}
      </div>
    </Panel>
  );
}

function FocusVisual() {
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  return (
    <Panel className="flex items-center justify-center">
      <div className="flex flex-col items-center gap-4 py-2">
        <div className="relative">
          <svg viewBox="0 0 120 120" className="h-44 w-44 -rotate-90">
            <circle cx="60" cy="60" r={radius} fill="none" stroke="hsl(var(--border))" strokeWidth={8} />
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="hsl(var(--primary))"
              strokeWidth={8}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * 0.35}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-semibold tracking-tight text-foreground">24:18</span>
            <span className="text-xs uppercase tracking-widest text-muted-foreground">Deep work</span>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="h-1.5 w-1.5 rounded-full bg-success" />
          Session linked to “Product brief”
        </div>
      </div>
    </Panel>
  );
}

function AnalyticsVisual() {
  const bars = [42, 58, 50, 72, 64, 88, 76];
  const labels = ["M", "T", "W", "T", "F", "S", "S"];

  return (
    <Panel>
      <div className="mb-4 flex items-center justify-between">
        <div className="flex flex-col">
          <span className="text-sm font-semibold text-foreground">Focus this week</span>
          <span className="text-xs text-muted-foreground">7-day trend</span>
        </div>
        <span className="rounded-full bg-success/15 px-2.5 py-1 text-xs font-medium text-success">
          ↑ 18%
        </span>
      </div>
      <div className="flex h-36 items-end gap-2">
        {bars.map((height, index) => (
          <div key={index} className="flex flex-1 flex-col items-center gap-2">
            <div className="flex h-28 w-full items-end rounded-md bg-muted/60">
              <div
                className="w-full rounded-md bg-gradient-to-t from-primary/70 to-primary"
                style={{ height: `${height}%` }}
              />
            </div>
            <span className="text-[10px] font-medium text-muted-foreground">{labels[index]}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function FeatureVisual({ kind }: { kind: FeatureKind }) {
  switch (kind) {
    case "tasks":
      return <TaskVisual />;
    case "goals":
      return <GoalVisual />;
    case "habits":
      return <HabitVisual />;
    case "focus":
      return <FocusVisual />;
    case "analytics":
      return <AnalyticsVisual />;
  }
}
