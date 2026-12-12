import { Container, Logo, cn } from "@max/ui";

import { FeatureVisual } from "@/landing-page/components/feature-visuals";
import {
  IconAnalytics,
  IconCheck,
  IconFocus,
  IconGoals,
  IconHabits,
  IconNotes,
  IconTasks,
} from "@/landing-page/components/icons";
import { Reveal } from "@/landing-page/components/reveal";
import { SectionHeading } from "@/landing-page/components/section-heading";
import { features } from "@/landing-page/data/content";
import { useGsapScope } from "@/landing-page/hooks/use-gsap-scope";
import type { FeatureItem } from "@/landing-page/types/landing";
import { gsap } from "@/landing-page/lib/gsap";

const CONNECTED_MODULES = [
  { id: "tasks", label: "Tasks", role: "Daily execution", icon: IconTasks },
  { id: "goals", label: "Goals", role: "Milestones & targets", icon: IconGoals },
  { id: "habits", label: "Habits", role: "Streaks & routines", icon: IconHabits },
  { id: "focus", label: "Focus", role: "Timed deep work", icon: IconFocus },
  { id: "calendar", label: "Calendar", role: "Unified schedule", icon: IconTasks },
  { id: "notes", label: "Notes", role: "Structured context", icon: IconNotes },
  { id: "analytics", label: "Analytics", role: "Real output signals", icon: IconAnalytics },
] as const;

/**
 * Scroll-scrubbed visual hub illustrating Tasks, Goals, Habits, Focus,
 * Calendar, Notes and Analytics converging into the official MAX core.
 */
function ConnectedHubDiagram() {
  const hubRef = useGsapScope<HTMLDivElement>((el) => {
    const lines = el.querySelectorAll<SVGPathElement>("[data-connect-line]");
    const nodes = el.querySelectorAll<HTMLElement>("[data-connect-node]");
    const center = el.querySelector<HTMLElement>("[data-connect-core]");

    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: el,
        start: "top 80%",
        end: "center 48%",
        scrub: 0.5,
      },
    });

    if (lines.length > 0) {
      tl.fromTo(
        lines,
        { strokeDashoffset: 180, opacity: 0.2 },
        { strokeDashoffset: 0, opacity: 0.85, stagger: 0.05, ease: "none", duration: 0.65 },
        0,
      );
    }

    if (nodes.length > 0) {
      tl.fromTo(
        nodes,
        { y: 16, autoAlpha: 0.3 },
        { y: 0, autoAlpha: 1, stagger: 0.05, ease: "none", duration: 0.5 },
        0.08,
      );
    }

    if (center) {
      tl.fromTo(
        center,
        { scale: 0.9, autoAlpha: 0.5 },
        { scale: 1, autoAlpha: 1, ease: "none", duration: 0.5 },
        0.15,
      );
    }
  });

  return (
    <div
      ref={hubRef}
      data-testid="scene-connected-hub"
      className="max-glass-panel relative mt-12 overflow-hidden rounded-3xl p-6 sm:p-8"
    >
      {/* Subtle decorative connection SVG layer on desktop */}
      <svg
        aria-hidden="true"
        viewBox="0 0 800 110"
        fill="none"
        className="pointer-events-none mb-4 hidden h-20 w-full md:block"
      >
        {[85, 190, 295, 400, 505, 610, 715].map((x, idx) => (
          <path
            key={x}
            data-connect-line
            d={`M ${x} 102 C ${x} 52, 400 58, 400 14`}
            stroke={idx % 2 === 0 ? "#2A8A5C" : "#A31C1B"}
            strokeWidth="1.6"
            strokeDasharray="180"
            strokeLinecap="round"
          />
        ))}
      </svg>

      {/* Central untouched MAX emblem */}
      <div className="flex flex-col items-center">
        <div
          data-connect-core
          className="inline-flex items-center gap-3 rounded-full border border-[#2A8A5C]/40 bg-[#06110C]/85 px-5 py-2.5 shadow-[0_0_32px_-8px_rgba(42,138,92,0.5)]"
        >
          <Logo size={26} />
          <span className="text-xs text-[#D0D0D0]">Shared productivity graph</span>
        </div>
      </div>

      {/* 7 Connected Modules Grid */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {CONNECTED_MODULES.map((mod) => {
          const Icon = mod.icon;
          return (
            <div
              key={mod.id}
              data-connect-node
              className="max-glass-chip flex flex-col items-start gap-1.5 rounded-2xl p-3.5"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#2A8A5C]/35 bg-[#06110C]/75 text-[#39b57a]">
                <Icon className="h-4 w-4" />
              </span>
              <span className="text-sm font-semibold text-[#F5F3EF]">{mod.label}</span>
              <span className="text-[11px] leading-snug text-[#D0D0D0]/80">{mod.role}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FeatureRow({ feature, reverse }: { feature: FeatureItem; reverse: boolean }) {
  return (
    <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
      <div className={cn(reverse && "lg:order-2")}>
        <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C93332]">
          {feature.eyebrow}
        </span>
        <h3 className="mt-3 text-2xl font-semibold tracking-tight text-[#F5F3EF] sm:text-3xl">
          {feature.title}
        </h3>
        <p className="mt-4 text-base leading-relaxed text-[#D0D0D0]">{feature.description}</p>
        <ul className="mt-6 flex flex-col gap-3">
          {feature.points.map((point) => (
            <li key={point} className="flex items-start gap-3 text-sm text-[#F5F3EF]">
              <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#C93332]" />
              {point}
            </li>
          ))}
        </ul>
      </div>
      <div className={cn(reverse && "lg:order-1")}>
        <FeatureVisual kind={feature.kind} />
      </div>
    </div>
  );
}

/** Scene 5 — Connected Productivity: 7 modules in one graph + 5 core feature pillars. */
export function FeaturesSection() {
  return (
    <section
      id="features"
      data-testid="scene-connected"
      className="relative scroll-mt-24 py-24 sm:py-28"
    >
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow="Scene 05 · Connected productivity"
            title="Seven modules, one connected system."
            description="Tasks, Goals, Habits, Focus, Calendar, Notes and Analytics share one living model of your work — so progress in one area immediately updates the others."
          />
        </Reveal>

        <ConnectedHubDiagram />

        <div className="mt-20 flex flex-col gap-20 sm:mt-24 sm:gap-24">
          {features.map((feature, index) => (
            <Reveal key={feature.kind}>
              <FeatureRow feature={feature} reverse={index % 2 === 1} />
            </Reveal>
          ))}
        </div>

        <p className="mt-16 text-center text-xs text-muted-foreground">
          Interface illustrations of the connected MAX productivity workspace.
        </p>
      </Container>
    </section>
  );
}
