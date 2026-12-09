import { ButtonLink, Container } from "@max/ui";

import { useRouter } from "@/app/use-router";
import { Reveal } from "@/landing-page/components/reveal";
import { getStartedHref } from "@/landing-page/data/content";

/**
 * Hero — sits directly over the single continuous WebGL water & liquid-silk
 * background so there is zero seam between the hero and the rest of the page.
 */
export function HeroSection() {
  const { navigate } = useRouter();
  return (
    <section id="hero" className="relative isolate overflow-hidden">
      {/* Subtle radial readability scrim behind hero copy; lets the silver-white
          and emerald water remain continuously visible across the viewport. */}
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(65%_52%_at_50%_46%,rgba(6,17,12,0.48),rgba(6,17,12,0.08)_72%,transparent_100%)]" />

      <Container className="relative flex min-h-[88vh] flex-col items-center justify-center py-24 text-center sm:py-28">
        <Reveal>
          <span className="max-glass-chip inline-flex items-center gap-2 rounded-full border-[#2A8A5C]/30 px-3.5 py-1.5 text-xs font-medium text-[#D0D0D0] backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-[#A31C1B]" />
            Local-first productivity intelligence
          </span>
        </Reveal>

        <Reveal delay={90}>
          <h1 className="mt-6 max-w-4xl text-balance text-5xl font-semibold tracking-tight text-[#F5F3EF] sm:text-6xl lg:text-7xl">
            Take Control of Your Focus.
          </h1>
        </Reveal>

        <Reveal delay={180}>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-[#D0D0D0] sm:text-xl">
            Your goals, habits, tasks and productivity intelligence — all in one place.
          </p>
        </Reveal>

        <Reveal delay={260}>
          <div className="mt-9 flex flex-col items-center gap-3 sm:flex-row">
            <ButtonLink
              href={getStartedHref}
              onClick={(event) => {
                if (
                  !event.metaKey &&
                  !event.ctrlKey &&
                  !event.shiftKey &&
                  !event.altKey &&
                  event.button === 0
                ) {
                  event.preventDefault();
                  navigate(getStartedHref);
                }
              }}
              size="lg"
              className="rounded-full bg-[#A31C1B] px-7 text-[#F5F3EF] shadow-[0_10px_28px_-8px_rgba(163,28,27,0.8)] hover:bg-[#b82221]"
            >
              Get Started
            </ButtonLink>
            <ButtonLink
              href="#features"
              variant="outline"
              size="lg"
              className="max-glass-panel rounded-full border-[#2A8A5C]/35 px-7 text-[#F5F3EF] hover:border-[#39b57a]/55 hover:bg-[#0d281b]/70 hover:text-[#F5F3EF]"
            >
              Explore MAX
            </ButtonLink>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
