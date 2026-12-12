import { Container } from "@max/ui";

import { AppPreview } from "@/landing-page/components/app-preview";
import { Reveal } from "@/landing-page/components/reveal";
import { SectionHeading } from "@/landing-page/components/section-heading";
import { useGsapScope } from "@/landing-page/hooks/use-gsap-scope";
import { gsap } from "@/landing-page/lib/gsap";

/**
 * Scene 2 — Productivity Universe:
 * Scroll-scrubbed assembly demonstrating how dashboard sidebar, focus stats,
 * and workflow columns come together inside one calm workspace.
 */
export function ShowcaseSection() {
  const scopeRef = useGsapScope<HTMLElement>((section) => {
    const frame = section.querySelector("[data-universe-frame]");
    const sidebar = section.querySelector("[data-universe-sidebar]");
    const stats = section.querySelectorAll("[data-universe-stat]");
    const cards = section.querySelectorAll("[data-universe-card]");

    if (!frame) return;

    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: section,
        start: "top 82%",
        end: "center 42%",
        scrub: 0.55,
      },
    });

    tl.fromTo(
      frame,
      { y: 36, scale: 0.96, autoAlpha: 0.35 },
      { y: 0, scale: 1, autoAlpha: 1, ease: "none", duration: 0.5 },
      0,
    );

    if (sidebar) {
      tl.fromTo(
        sidebar,
        { x: -18, autoAlpha: 0.2 },
        { x: 0, autoAlpha: 1, ease: "none", duration: 0.45 },
        0.12,
      );
    }

    if (stats.length > 0) {
      tl.fromTo(
        stats,
        { y: 18, autoAlpha: 0.15 },
        { y: 0, autoAlpha: 1, stagger: 0.08, ease: "none", duration: 0.42 },
        0.22,
      );
    }

    if (cards.length > 0) {
      tl.fromTo(
        cards,
        { y: 24, autoAlpha: 0.15 },
        { y: 0, autoAlpha: 1, stagger: 0.06, ease: "none", duration: 0.5 },
        0.35,
      );
    }
  });

  return (
    <section
      ref={scopeRef}
      id="showcase"
      data-testid="scene-universe"
      className="relative scroll-mt-24 py-24 sm:py-28"
    >
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow="Scene 02 · Productivity universe"
            title="One workspace for the whole picture."
            description="See your board, focus sessions and insights side by side — as your planning, execution and reflection assemble into a single environment."
          />
        </Reveal>

        <div data-universe-frame className="relative mt-14">
          <div className="pointer-events-none absolute inset-x-4 -top-10 h-40 rounded-[2rem] bg-gradient-to-b from-[#2A8A5C]/15 to-transparent" />
          <AppPreview className="relative" />
        </div>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Illustrative product showcase — panels reflect actual MAX workspace architecture.
        </p>
      </Container>
    </section>
  );
}
