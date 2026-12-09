import { Container } from "@max/ui";

import { Reveal } from "@/landing-page/components/reveal";
import { SectionHeading } from "@/landing-page/components/section-heading";
import {
  IconAnalytics,
  IconBell,
  IconFocus,
  IconGoals,
  IconHabits,
  IconNotes,
  IconSpreadsheet,
  IconTaskBox,
  IconTasks,
} from "@/landing-page/components/icons";

const fragmentedTools = [
  { label: "Notes", icon: IconNotes },
  { label: "Tasks app", icon: IconTaskBox },
  { label: "Timer", icon: IconFocus },
  { label: "Habit tracker", icon: IconAnalytics },
  { label: "Spreadsheets", icon: IconSpreadsheet },
  { label: "Reminders", icon: IconBell },
];

const modules = [
  { label: "Tasks", icon: IconTasks },
  { label: "Goals", icon: IconGoals },
  { label: "Habits", icon: IconHabits },
  { label: "Focus", icon: IconFocus },
  { label: "Insights", icon: IconAnalytics },
];

const steps = [
  {
    title: "Capture",
    description:
      "Bring your tasks, goals and habits into a single place instead of spreading them across apps.",
  },
  {
    title: "Connect",
    description:
      "Link the work to the goals and habits it serves, so effort and outcome stay in view together.",
  },
  {
    title: "Focus",
    description:
      "Protect deep work and let MAX surface the patterns in how you actually spend your time.",
  },
];

/** Right-hand illustration: fragmented tools converging into one MAX environment. */
function UnifiedPanel() {
  return (
    <div className="max-glass-panel rounded-2xl p-6 sm:p-7">
      <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#D0D0D0]/80">
        Scattered today
      </div>
      <div className="mt-4 flex flex-wrap gap-2.5">
        {fragmentedTools.map((tool) => {
          const Icon = tool.icon;
          return (
            <span
              key={tool.label}
              className="max-glass-chip inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-medium text-[#D0D0D0]"
            >
              <Icon className="h-3.5 w-3.5 text-[#D0D0D0]/75" />
              {tool.label}
            </span>
          );
        })}
      </div>

      <div className="my-6 flex items-center gap-3 text-xs font-medium text-[#C93332]">
        <span className="h-px flex-1 bg-white/10" />
        One environment
        <span className="h-px flex-1 bg-white/10" />
      </div>

      <div className="max-glass-crimson rounded-xl p-5">
        <div className="text-sm font-semibold text-[#F5F3EF]">With MAX</div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {modules.map((module) => {
            const Icon = module.icon;
            return (
              <div
                key={module.label}
                className="max-glass-chip flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#F5F3EF]"
              >
                <Icon className="h-4 w-4 shrink-0 text-[#C93332]" />
                {module.label}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function StepCard({ index, title, description }: { index: number; title: string; description: string }) {
  return (
    <div className="max-glass-panel relative rounded-2xl p-6">
      <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#A31C1B]/45 bg-[#A31C1B]/20 text-sm font-semibold text-[#F5F3EF]">
        {index + 1}
      </div>
      <h3 className="mt-4 text-lg font-semibold text-[#F5F3EF]">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-[#D0D0D0]">{description}</p>
    </div>
  );
}

/** Product introduction plus the "How it works" steps, styled to match the reference. */
export function IntroSection() {
  return (
    <section className="relative py-24 sm:py-28">
      <Container>
        <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-14">
          <Reveal>
            <SectionHeading
              align="left"
              eyebrow="Why MAX"
              title={
                <>
                  Your productivity shouldn&apos;t be{" "}
                  <span className="relative inline-block">
                    scattered.
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 210 18"
                      fill="none"
                      className="pointer-events-none absolute -bottom-2 left-0 w-full"
                    >
                      <path
                        d="M3 12.5C58 4.2 146 3.5 206 11.2"
                        stroke="#A31C1B"
                        strokeWidth="4.2"
                        strokeLinecap="round"
                      />
                      <path
                        d="M28 15.2C84 9.5 148 9.2 192 14.1"
                        stroke="#C93332"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        opacity="0.7"
                      />
                    </svg>
                  </span>
                </>
              }
              description="Notes in one app, tasks in another, habits forgotten entirely. MAX brings goal-setting, task management, habit tracking and focus into a single, coherent environment."
            />
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#D0D0D0]">
              Instead of juggling disconnected tools, you work in one place where what you plan,
              what you do and how you focus all inform each other.
            </p>
          </Reveal>

          <Reveal delay={120}>
            <UnifiedPanel />
          </Reveal>
        </div>

        <div id="how-it-works" className="mt-24 scroll-mt-24 sm:mt-28">
          <Reveal>
            <SectionHeading
              eyebrow="How it works"
              title="Three steps to a calmer week."
              description="No setup maze and no busywork — a simple loop you can return to every day."
            />
          </Reveal>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {steps.map((step, index) => (
              <Reveal key={step.title} delay={index * 90}>
                <StepCard index={index} title={step.title} description={step.description} />
              </Reveal>
            ))}
          </div>
        </div>
      </Container>
    </section>
  );
}
