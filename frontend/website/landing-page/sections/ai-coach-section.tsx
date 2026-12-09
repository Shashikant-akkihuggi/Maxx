import { Container } from "@max/ui";

import {
  IconApproval,
  IconCpu,
  IconPattern,
  IconSparkles,
} from "@/landing-page/components/icons";
import { Reveal } from "@/landing-page/components/reveal";
import { SectionHeading } from "@/landing-page/components/section-heading";

const capabilities = [
  {
    icon: IconCpu,
    title: "Local AI processing",
    description:
      "Reasoning runs on your own device with a local model. Nothing has to leave your machine to get useful insight.",
  },
  {
    icon: IconPattern,
    title: "Productivity pattern analysis",
    description:
      "MAX looks for recurring patterns across your tasks, habits and focus sessions — not isolated numbers.",
  },
  {
    icon: IconSparkles,
    title: "Evidence-based recommendations",
    description:
      "Each suggestion points back to the observations behind it, so you can judge the reasoning for yourself.",
  },
  {
    icon: IconApproval,
    title: "Human approval of actions",
    description:
      "MAX proposes; you decide. Suggested changes are never applied to your workspace without your approval.",
  },
];

/** Illustrative coach suggestion. Presentational only — the actions are inert. */
function CoachPreview() {
  return (
    <div className="max-glass-panel rounded-2xl p-6">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#C93332]">
        <IconSparkles className="h-4 w-4" />
        Coach suggestion
      </div>

      <p className="mt-4 text-sm leading-relaxed text-[#F5F3EF]">
        Your focus sessions run about <span className="font-semibold">32% longer</span> before
        11:00. Earlier sessions also complete more of the linked tasks.
      </p>

      <div className="max-glass-crimson mt-5 rounded-xl p-4">
        <div className="text-xs font-medium uppercase tracking-wider text-[#D0D0D0]">
          Suggested action
        </div>
        <div className="mt-1.5 text-sm font-medium text-[#F5F3EF]">
          Move the “Deep work” block to 9:00–10:30 on weekdays.
        </div>
      </div>

      <div className="mt-5 flex items-center gap-3">
        <span className="inline-flex h-9 items-center rounded-full bg-[#A31C1B] px-4 text-sm font-medium text-[#F5F3EF]">
          Approve
        </span>
        <span className="max-glass-chip inline-flex h-9 items-center rounded-full px-4 text-sm font-medium text-[#D0D0D0]">
          Dismiss
        </span>
        <span className="ml-auto text-xs text-[#D0D0D0]/80">Requires your approval</span>
      </div>
    </div>
  );
}

/** MAX AI Coach (H) — described as intended behaviour, not shipped functionality. */
export function AiCoachSection() {
  return (
    <section id="ai-coach" className="relative scroll-mt-24 py-24 sm:py-28">
      <Container>
        <div className="grid items-center gap-14 lg:grid-cols-2 lg:gap-20">
          <Reveal>
            <SectionHeading
              align="left"
              eyebrow="MAX AI Coach"
              title="An AI that understands how you work."
              description="A local assistant that studies your own patterns and recommends small, well-reasoned changes — while leaving every decision in your hands."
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

          <Reveal delay={140}>
            <div className="flex flex-col gap-3">
              <CoachPreview />
              <p className="text-center text-xs text-muted-foreground">
                Illustrative concept — the AI Coach describes MAX’s intended design and is on the
                roadmap, not yet implemented.
              </p>
            </div>
          </Reveal>
        </div>
      </Container>
    </section>
  );
}
