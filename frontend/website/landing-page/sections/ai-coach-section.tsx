import { useState } from "react";

import { Container, cn } from "@max/ui";

import {
  IconApproval,
  IconCheck,
  IconCpu,
  IconPattern,
  IconSparkles,
} from "@/landing-page/components/icons";
import { Reveal } from "@/landing-page/components/reveal";
import { SectionHeading } from "@/landing-page/components/section-heading";
import { useGsapScope } from "@/landing-page/hooks/use-gsap-scope";
import { ScrollTrigger } from "@/landing-page/lib/gsap";

const capabilities = [
  {
    icon: IconCpu,
    title: "Local AI processing",
    description:
      "Reasoning runs on your own device with Ollama. Nothing has to leave your machine to get useful insight.",
  },
  {
    icon: IconPattern,
    title: "Productivity pattern analysis",
    description:
      "MAX inspects actual patterns across your tasks, habits and focus sessions — not isolated numbers.",
  },
  {
    icon: IconSparkles,
    title: "Evidence-based recommendations",
    description:
      "Each suggestion points directly to observed workspace records, separating facts from advice.",
  },
  {
    icon: IconApproval,
    title: "Human approval of actions",
    description:
      "MAX validates actions before persisting to Firestore; every task or schedule change stays under your control.",
  },
];

const DEMO_STEPS = [
  { id: "request", label: "01 Request" },
  { id: "analyze", label: "02 Context" },
  { id: "recommend", label: "03 Plan" },
  { id: "action", label: "04 Validated Action" },
] as const;

/** Illustrative scroll-linked demonstration of Unified MAX AI (non-fabricated sample). */
function CoachPreview({
  stepIndex,
  onSelectStep,
}: {
  stepIndex: number;
  onSelectStep: (idx: number) => void;
}) {
  return (
    <div
      data-testid="scene-ai-preview"
      data-ai-step={stepIndex}
      className="max-glass-panel rounded-2xl p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#C93332]">
          <IconSparkles className="h-4 w-4" />
          MAX AI Coach
        </div>
        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] text-[#D0D0D0]/80">
          Illustrative sample interaction
        </span>
      </div>

      {/* Step Indicator */}
      <div className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {DEMO_STEPS.map((st, idx) => {
          const active = idx === stepIndex;
          const passed = idx < stepIndex;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => onSelectStep(idx)}
              className={cn(
                "rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium transition-colors",
                active
                  ? "border-[#A31C1B]/70 bg-[#A31C1B]/20 text-[#F5F3EF]"
                  : passed
                    ? "border-[#2A8A5C]/35 bg-[#2A8A5C]/10 text-[#D0D0D0]"
                    : "border-white/10 bg-white/[0.03] text-[#D0D0D0]/65 hover:text-[#F5F3EF]",
              )}
            >
              {st.label}
            </button>
          );
        })}
      </div>

      <div className="mt-5 space-y-3.5">
        {/* Step 1: User Request */}
        <div
          className={cn(
            "rounded-xl border px-4 py-3 transition-all duration-300",
            stepIndex >= 0
              ? "border-white/15 bg-white/[0.05] opacity-100"
              : "border-white/5 opacity-45",
          )}
        >
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#D0D0D0]/70">
            User request
          </div>
          <p className="mt-1 text-sm text-[#F5F3EF]">
            “Plan my focus day around overdue tasks and keep my evening workout streak.”
          </p>
        </div>

        {/* Step 2: Observed Workspace Context */}
        <div
          className={cn(
            "rounded-xl border px-4 py-3 transition-all duration-300",
            stepIndex >= 1
              ? "border-[#2A8A5C]/40 bg-[#06110C]/70 opacity-100"
              : "border-white/5 bg-[#06110C]/30 opacity-40",
          )}
        >
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#39b57a]">
            Observed workspace signals
          </div>
          <div className="mt-2 grid gap-2 text-xs text-[#D0D0D0] sm:grid-cols-3">
            <div className="max-glass-chip rounded-lg px-2.5 py-1.5">
              <span className="block text-[10px] text-[#D0D0D0]/70">Tasks</span>
              1 overdue · 3 due today
            </div>
            <div className="max-glass-chip rounded-lg px-2.5 py-1.5">
              <span className="block text-[10px] text-[#D0D0D0]/70">Focus History</span>
              Best peak 09:00–11:00
            </div>
            <div className="max-glass-chip rounded-lg px-2.5 py-1.5">
              <span className="block text-[10px] text-[#D0D0D0]/70">Habit Streak</span>
              Workout · 9 days
            </div>
          </div>
        </div>

        {/* Step 3: Reasoned Recommendation */}
        <div
          className={cn(
            "rounded-xl border px-4 py-3 transition-all duration-300",
            stepIndex >= 2
              ? "border-white/15 bg-white/[0.04] opacity-100"
              : "border-white/5 bg-white/[0.02] opacity-35",
          )}
        >
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#D0D0D0]/75">
            MAX recommendation
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#F5F3EF]">
            Schedule a 90-minute focus block at <span className="font-semibold">09:00</span> to clear
            the overdue Architecture Spec first, handle due-today items mid-afternoon, and protect{" "}
            <span className="font-semibold">18:30</span> for your workout habit.
          </p>
        </div>

        {/* Step 4: Validated Task Action */}
        <div
          className={cn(
            "max-glass-crimson rounded-xl p-4 transition-all duration-300",
            stepIndex >= 3 ? "scale-100 opacity-100" : "scale-[0.985] opacity-40",
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#F5F3EF]/85">
              Validated task action
            </span>
            {stepIndex >= 3 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#2A8A5C]/25 px-2 py-0.5 text-[10px] font-semibold text-[#6ee7b7]">
                <IconCheck className="h-3 w-3" />
                Schema &amp; owner validated
              </span>
            )}
          </div>
          <div className="mt-1.5 text-sm font-medium text-[#F5F3EF]">
            Create task: “Deep Architecture Spec Review” · Today 09:00 · Priority: High
          </div>
        </div>
      </div>
    </div>
  );
}

/** Scene 4 — Unified MAX AI: Scroll-linked demonstration + real capabilities. */
export function AiCoachSection() {
  const [stepIndex, setStepIndex] = useState(0);

  const scopeRef = useGsapScope<HTMLElement>((section) => {
    const preview = section.querySelector("[data-ai-story-trigger]");
    if (!preview) return;

    ScrollTrigger.create({
      trigger: section,
      start: "top 65%",
      end: "bottom 55%",
      scrub: true,
      onUpdate: (self) => {
        const next = Math.min(
          DEMO_STEPS.length - 1,
          Math.max(0, Math.floor(self.progress * DEMO_STEPS.length)),
        );
        setStepIndex(next);
      },
    });
  });

  return (
    <section
      ref={scopeRef}
      id="ai-coach"
      data-testid="scene-ai"
      className="relative scroll-mt-24 py-24 sm:py-28"
    >
      <Container>
        <div className="grid items-center gap-14 lg:grid-cols-2 lg:gap-20">
          <Reveal>
            <SectionHeading
              align="left"
              eyebrow="Scene 04 · Unified MAX AI"
              title="An AI that understands how you work."
              description="One local assistant that reads your actual tasks, habits, goals and focus patterns, explains its reasoning clearly, and validates actions before touching your workspace."
            />

            <ul className="mt-8 flex flex-col gap-6">
              {capabilities.map((capability) => {
                const Icon = capability.icon;
                return (
                  <li key={capability.title} className="flex gap-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#A31C1B]/35 bg-[#A31C1B]/15 text-[#C93332]">
                      <Icon className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="text-sm font-semibold text-[#F5F3EF]">{capability.title}</div>
                      <p className="mt-1 text-sm leading-relaxed text-[#D0D0D0]">
                        {capability.description}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Reveal>

          <div data-ai-story-trigger>
            <CoachPreview stepIndex={stepIndex} onSelectStep={setStepIndex} />
          </div>
        </div>
      </Container>
    </section>
  );
}
