import { useState } from "react";

import { Container, cn } from "@max/ui";

import { Reveal } from "@/landing-page/components/reveal";
import { SectionHeading } from "@/landing-page/components/section-heading";
import { useGsapScope } from "@/landing-page/hooks/use-gsap-scope";
import { ScrollTrigger } from "@/landing-page/lib/gsap";

export interface CustomWorkspaceShowcaseItem {
  id: string;
  label: string;
  themeName: string;
  tagline: string;
  bgHex: string;
  sidebarHex: string;
  surfaceHex: string;
  textHex: string;
  mutedHex: string;
  accentHex: string;
  secondaryHex: string;
  borderHex: string;
  fontClass: string;
  modules: readonly string[];
  widgetTitle: string;
  widgetItems: readonly { label: string; tag: string }[];
  customNote: string;
}

const WORKSPACE_IDENTITIES: readonly CustomWorkspaceShowcaseItem[] = [
  {
    id: "student",
    label: "Student",
    themeName: "Academic Paper",
    tagline: "Warm paper surfaces, deep academic indigo, syllabus and exam readiness.",
    bgHex: "#FAF7F2",
    sidebarHex: "#EEF0F8",
    surfaceHex: "#FFFFFF",
    textHex: "#1E293B",
    mutedHex: "#5B6478",
    accentHex: "#4F46E5",
    secondaryHex: "#7C3AED",
    borderHex: "#E1DACD",
    fontClass: "font-serif",
    modules: ["Study Planner", "Subject Manager", "Exam Countdown", "Flashcards"],
    widgetTitle: "Academic Focus",
    widgetItems: [
      { label: "Algorithms Midterm Revision", tag: "Syllabus · 4d left" },
      { label: "Linear Algebra Problem Set", tag: "Assignment · Due Fri" },
      { label: "Spaced Repetition Deck (OS)", tag: "Flashcards · Active" },
    ],
    customNote: "Combines cleanly with Developer or Personal Life into one unified workspace.",
  },
  {
    id: "developer",
    label: "Developer",
    themeName: "Developer Terminal",
    tagline: "Dark graphite surfaces, terminal green & electric blue, monospace discipline.",
    bgHex: "#111315",
    sidebarHex: "#0D0F12",
    surfaceHex: "#181B20",
    textHex: "#E6EDF3",
    mutedHex: "#8B949E",
    accentHex: "#22C55E",
    secondaryHex: "#38BDF8",
    borderHex: "#262C36",
    fontClass: "font-mono",
    modules: ["Coding Projects", "GitHub Integration", "Issue Tracker", "DSA Practice"],
    widgetTitle: "Engineering Pipeline",
    widgetItems: [
      { label: "Refactor auth token refresh service", tag: "Issue #142 · High" },
      { label: "Graph traversal & DP practice", tag: "DSA Tracker · Daily" },
      { label: "MAX v2.0 Landing WebGL polish", tag: "Milestone · 82%" },
    ],
    customNote: "Monospace tokens, compact widget density, and live GitHub repository hooks.",
  },
  {
    id: "professional",
    label: "Professional",
    themeName: "Executive Slate",
    tagline: "Minimal corporate slate and structured hierarchy built for deep deliverables.",
    bgHex: "#F8FAFC",
    sidebarHex: "#FFFFFF",
    surfaceHex: "#FFFFFF",
    textHex: "#0F172A",
    mutedHex: "#5E6D82",
    accentHex: "#1D4ED8",
    secondaryHex: "#0284C7",
    borderHex: "#CBD5E1",
    fontClass: "font-sans",
    modules: ["Project Management", "Meeting Planner", "Workload Balance", "Career Goals"],
    widgetTitle: "Deliverable Schedule",
    widgetItems: [
      { label: "Q3 Architecture Review Deck", tag: "Deadline · Tomorrow" },
      { label: "Cross-team Sprint Sync", tag: "Meeting · 10:30 AM" },
      { label: "Quarterly Growth Objectives", tag: "Career · On track" },
    ],
    customNote: "Clean structured light mode with high-clarity deadlines and workload balance.",
  },
  {
    id: "entrepreneur",
    label: "Entrepreneur",
    themeName: "Venture Command",
    tagline: "Deep midnight navy, high-signal orange & purple for builders and founders.",
    bgHex: "#0B1120",
    sidebarHex: "#080D1A",
    surfaceHex: "#131C31",
    textHex: "#F8FAFC",
    mutedHex: "#A5B4CF",
    accentHex: "#F97316",
    secondaryHex: "#8B5CF6",
    borderHex: "#24314A",
    fontClass: "font-sans",
    modules: ["Idea Management", "Opportunity Tracker", "Revenue & Expenses", "Strategy Planner"],
    widgetTitle: "Venture Momentum",
    widgetItems: [
      { label: "Launch Cohort Customer Discovery", tag: "Milestone · Q4" },
      { label: "Monthly Runway & Cashflow Audit", tag: "Ledger · Updated" },
      { label: "Product Pricing Experiment Spec", tag: "Decision Journal" },
    ],
    customNote: "Financial ledgers, decision journals, and milestone tracking in one command center.",
  },
  {
    id: "personal",
    label: "Personal Life",
    themeName: "Calm Sage",
    tagline: "Soft cream, sage foliage, and muted earth tones with spacious breathing room.",
    bgHex: "#F4F7F4",
    sidebarHex: "#E8EFE9",
    surfaceHex: "#FFFFFF",
    textHex: "#1F2D24",
    mutedHex: "#54655A",
    accentHex: "#4D7C5D",
    secondaryHex: "#B46938",
    borderHex: "#CEDAD0",
    fontClass: "font-sans",
    modules: ["Habit Tracker", "Journal", "Reading Tracker", "Life Balance"],
    widgetTitle: "Daily Rhythm",
    widgetItems: [
      { label: "Morning mobility & hydration", tag: "Habit · 14d streak" },
      { label: "Evening reading — 25 pages", tag: "Reading · Active" },
      { label: "Sunday reflection entry", tag: "Journal · Weekly" },
    ],
    customNote: "Spacious density, gentle earth highlights, and unhurried daily habit consistency.",
  },
  {
    id: "blank",
    label: "Blank Workspace",
    themeName: "User-Controlled",
    tagline: "Zero forced defaults. Start empty, pick your own colors, fonts, modules and layout.",
    bgHex: "#171717",
    sidebarHex: "#121212",
    surfaceHex: "#212121",
    textHex: "#F5F3EF",
    mutedHex: "#A3A3A3",
    accentHex: "#A31C1B",
    secondaryHex: "#2A8A5C",
    borderHex: "#333333",
    fontClass: "font-sans",
    modules: ["Custom Modules", "Custom Categories", "Widget Sizing (S/M/L)", "Hybrid Blending"],
    widgetTitle: "Full Customizer Control",
    widgetItems: [
      { label: "Pick Background, Surface & Accents", tag: "Color Tokens" },
      { label: "Arrange Drag & Drop Widgets", tag: "Custom Layout" },
      { label: "Combine any profiles or start from zero", tag: "Flexible Engine" },
    ],
    customNote: "Every workspace saves its own independent theme, layout, and custom pages.",
  },
];

/**
 * Scene 3 — Custom Workspaces:
 * Sticky scroll-driven showcase stepping sequentially through all 5 profile
 * visual identities plus the user-controlled Blank Workspace.
 */
export function CustomWorkspacesSection() {
  const [activeIndex, setActiveIndex] = useState(0);
  const active = WORKSPACE_IDENTITIES[activeIndex];

  const scopeRef = useGsapScope<HTMLElement>((section) => {
    const track = section.querySelector("[data-workspaces-track]");
    if (!track) return;

    // Desktop sticky scroll scrub steps cleanly through indices 0..5 forwards and backwards.
    ScrollTrigger.create({
      trigger: track,
      start: "top 30%",
      end: "bottom 75%",
      scrub: true,
      onUpdate: (self) => {
        const idx = Math.min(
          WORKSPACE_IDENTITIES.length - 1,
          Math.max(0, Math.floor(self.progress * WORKSPACE_IDENTITIES.length)),
        );
        setActiveIndex(idx);
      },
    });
  });

  return (
    <section
      ref={scopeRef}
      id="workspaces"
      data-testid="scene-workspaces"
      className="relative scroll-mt-24 py-24 sm:py-28"
    >
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow="Scene 03 · Custom workspaces"
            title="Five distinct identities — or build from zero."
            description="Choose Student, Developer, Professional, Entrepreneur, Personal Life, blend multiple profiles together, or start with a Blank Workspace you control down to every color and widget."
          />
        </Reveal>

        {/* Scroll storytelling wrapper: spacious vertical runway on lg+, compact on mobile */}
        <div
          data-workspaces-track
          className="relative mt-14 lg:min-h-[155vh]"
        >
          <div className="lg:sticky lg:top-24">
            <div className="grid items-start gap-8 lg:grid-cols-12">
              {/* Selector List (left) */}
              <div className="flex flex-col gap-2 lg:col-span-5">
                {WORKSPACE_IDENTITIES.map((item, idx) => {
                  const selected = idx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`scene-workspace-tab-${item.id}`}
                      aria-pressed={selected}
                      onClick={() => setActiveIndex(idx)}
                      className={cn(
                        "flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-all duration-300",
                        selected
                          ? "max-glass-panel border-[#2A8A5C]/50 shadow-lg"
                          : "border-white/[0.08] bg-[#06110C]/45 hover:border-white/20 hover:bg-[#06110C]/70",
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.accentHex }}
                          />
                          <span className="text-sm font-semibold text-[#F5F3EF]">
                            {item.label}
                          </span>
                          <span className="text-[11px] text-[#D0D0D0]/70">
                            · {item.themeName}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#D0D0D0]/85">
                          {item.tagline}
                        </p>
                      </div>
                      <span className="mt-0.5 font-mono text-[10px] text-[#D0D0D0]/60">
                        0{idx + 1}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Interactive Theme Stage Preview (right) */}
              <div className="lg:col-span-7">
                <div
                  data-testid="scene-workspace-preview"
                  data-active-profile={active.id}
                  className={cn(
                    "overflow-hidden rounded-2xl border shadow-2xl transition-[background-color,border-color] duration-200",
                    active.fontClass,
                  )}
                  style={{
                    backgroundColor: active.bgHex,
                    color: active.textHex,
                    borderColor: active.borderHex,
                  }}
                >
                  {/* Simulated top bar */}
                  <div
                    className="flex items-center justify-between border-b px-4 py-3 transition-[border-color] duration-150"
                    style={{ borderColor: active.borderHex }}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: active.accentHex }}
                      />
                      <span className="text-xs font-semibold">
                        {active.label} Workspace
                      </span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                        style={{
                          backgroundColor: `${active.accentHex}22`,
                          color: active.accentHex,
                        }}
                      >
                        {active.themeName}
                      </span>
                    </div>
                    <span className="text-[10px]" style={{ color: active.mutedHex }}>
                      Sample theme preview
                    </span>
                  </div>

                  {/* Sidebar + Main grid */}
                  <div className="grid min-h-[340px] sm:grid-cols-[185px_1fr]">
                    <div
                      className="border-b p-3.5 transition-[background-color,border-color] duration-150 sm:border-b-0 sm:border-r"
                      style={{
                        backgroundColor: active.sidebarHex,
                        borderColor: active.borderHex,
                      }}
                    >
                      <div
                        className="mb-2.5 text-[10px] font-semibold uppercase tracking-[0.14em]"
                        style={{ color: active.mutedHex }}
                      >
                        Enabled Modules
                      </div>
                      <div className="space-y-1">
                        {active.modules.map((mod, mIdx) => (
                          <div
                            key={mod}
                            className="rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors duration-300"
                            style={
                              mIdx === 0
                                ? {
                                    backgroundColor: active.accentHex,
                                    color:
                                      active.id === "developer" || active.id === "entrepreneur"
                                        ? "#0B1120"
                                        : "#FFFFFF",
                                  }
                                : { color: active.textHex, opacity: 0.85 }
                            }
                          >
                            {mod}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col justify-between p-5">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-semibold">{active.widgetTitle}</h3>
                          <span
                            className="rounded-md px-2 py-0.5 text-[10px] font-semibold"
                            style={{
                              backgroundColor: `${active.secondaryHex}24`,
                              color: active.secondaryHex,
                            }}
                          >
                            {active.id === "blank" ? "Customizable" : "Profile Preset"}
                          </span>
                        </div>

                        <div className="mt-4 space-y-2.5">
                          {active.widgetItems.map((row) => (
                            <div
                              key={row.label}
                              className="flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-[background-color,border-color] duration-150"
                              style={{
                                backgroundColor: active.surfaceHex,
                                borderColor: active.borderHex,
                              }}
                            >
                              <span className="text-xs font-medium">{row.label}</span>
                              <span
                                className="shrink-0 text-[10px] font-medium"
                                style={{ color: active.mutedHex }}
                              >
                                {row.tag}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div
                        className="mt-5 flex items-center justify-between gap-3 border-t pt-3.5 text-[11px]"
                        style={{ borderColor: active.borderHex, color: active.mutedHex }}
                      >
                        <span>{active.customNote}</span>
                        <span
                          className="shrink-0 font-semibold"
                          style={{ color: active.accentHex }}
                        >
                          0{activeIndex + 1} / 06
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
