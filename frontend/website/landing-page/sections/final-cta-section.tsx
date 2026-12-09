import { ButtonLink, Container } from "@max/ui";

import { useRouter } from "@/app/use-router";
import { Reveal } from "@/landing-page/components/reveal";
import { getStartedHref } from "@/landing-page/data/content";

/** Final call to action (K). */
export function FinalCtaSection() {
  const { navigate } = useRouter();
  return (
    <section id="get-started" className="relative scroll-mt-24 py-24 sm:py-28">
      <Container>
        <Reveal>
          <div className="max-glass-panel relative overflow-hidden rounded-3xl px-6 py-16 text-center sm:px-12 sm:py-20">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_115%_at_50%_-15%,rgba(163,28,27,0.16),transparent_68%)]" />
            <div className="relative mx-auto flex max-w-2xl flex-col items-center">
              <h2 className="text-3xl font-semibold tracking-tight text-[#F5F3EF] sm:text-4xl lg:text-5xl">
                Make your productivity intentional.
              </h2>
              <p className="mt-5 text-base leading-relaxed text-[#D0D0D0] sm:text-lg">
                Bring your goals, habits, tasks and focus into one environment — and let MAX help
                you keep them that way.
              </p>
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
                  className="max-glass-chip rounded-full border-[#2A8A5C]/35 px-7 text-[#F5F3EF] hover:border-[#39b57a]/55 hover:bg-[#0d281b]/70 hover:text-[#F5F3EF]"
                >
                  Explore MAX
                </ButtonLink>
              </div>
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
