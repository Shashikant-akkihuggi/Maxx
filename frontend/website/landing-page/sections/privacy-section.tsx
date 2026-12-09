import { Container } from "@max/ui";

import { IconCloud, IconDevice, IconLock } from "@/landing-page/components/icons";
import { Reveal } from "@/landing-page/components/reveal";
import { SectionHeading } from "@/landing-page/components/section-heading";

const pillars = [
  {
    icon: IconDevice,
    title: "Local-first by default",
    description:
      "Your tasks, goals, habits and focus data live on your own device. The core experience is designed to work without sending anything away.",
  },
  {
    icon: IconLock,
    title: "You decide what leaves",
    description:
      "Cloud features are opt-in. You choose whether to enable synchronisation — and what it covers.",
  },
  {
    icon: IconCloud,
    title: "Optional cloud sync",
    description:
      "When you want to move between devices, an optional sync layer keeps them aligned. It is off unless you turn it on.",
  },
];

function SyncDiagram() {
  return (
    <div className="max-glass-panel rounded-2xl p-6">
      <div className="flex flex-col items-stretch gap-4 sm:flex-row sm:items-center">
        <div className="max-glass-crimson flex-1 rounded-xl p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F3EF]">
            <IconDevice className="h-4 w-4 text-[#C93332]" />
            Your device
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {["Tasks", "Goals", "Habits", "Focus", "Insights"].map((item) => (
              <span
                key={item}
                className="max-glass-chip rounded-md px-2.5 py-1 text-xs text-[#D0D0D0]"
              >
                {item}
              </span>
            ))}
          </div>
          <div className="mt-3 text-xs text-[#D0D0D0]/80">Local storage, owned by you</div>
        </div>

        <div className="flex shrink-0 flex-col items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-[#D0D0D0]/75">
          <span className="hidden h-px w-10 bg-white/15 sm:block" />
          <span className="block h-6 w-px bg-white/15 sm:hidden" />
          optional
        </div>

        <div className="flex-1 rounded-xl border border-dashed border-[#2A8A5C]/35 bg-[#06110C]/45 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#D0D0D0]">
            <IconCloud className="h-4 w-4 text-[#2A8A5C]" />
            Cloud sync
          </div>
          <div className="mt-3 text-xs leading-relaxed text-[#D0D0D0]/85">
            Off by default. Enabled only when you ask for it, so nothing is uploaded unless you
            choose.
          </div>
        </div>
      </div>
    </div>
  );
}

/** Privacy (I) — the intended local-first architecture with optional sync. */
export function PrivacySection() {
  return (
    <section id="privacy" className="relative scroll-mt-24 py-24 sm:py-28">
      <Container>
        <Reveal>
          <SectionHeading eyebrow="Privacy" title="Your data. Your control." />
        </Reveal>

        <div className="mt-14 grid items-center gap-14 lg:grid-cols-2 lg:gap-20">
          <Reveal>
            <div className="flex flex-col gap-8">
              {pillars.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <div key={pillar.title} className="flex gap-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#A31C1B]/35 bg-[#A31C1B]/15 text-[#C93332]">
                      <Icon className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="text-sm font-semibold text-[#F5F3EF]">{pillar.title}</div>
                      <p className="mt-1 text-sm leading-relaxed text-[#D0D0D0]">
                        {pillar.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </Reveal>

          <Reveal delay={140}>
            <SyncDiagram />
          </Reveal>
        </div>
      </Container>
    </section>
  );
}
