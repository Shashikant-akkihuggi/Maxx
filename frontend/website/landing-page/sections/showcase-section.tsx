import { Container } from "@max/ui";

import { AppPreview } from "@/landing-page/components/app-preview";
import { Reveal } from "@/landing-page/components/reveal";
import { SectionHeading } from "@/landing-page/components/section-heading";

/** Product showcase (J) — illustrative interface concepts of the workspace. */
export function ShowcaseSection() {
  return (
    <section id="showcase" className="relative scroll-mt-24 py-24 sm:py-28">
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow="Product showcase"
            title="One workspace for the whole picture."
            description="See your board, focus sessions and insights side by side — so decisions are informed by everything, not a single screen."
          />
        </Reveal>

        <Reveal delay={120}>
          <div className="relative mt-14">
            <div className="pointer-events-none absolute inset-x-4 -top-10 h-40 rounded-[2rem] bg-gradient-to-b from-[#2A8A5C]/15 to-transparent" />
            <AppPreview className="relative" />
          </div>
        </Reveal>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Illustrative interface concepts of the intended workspace — not screenshots of a shipped
          build.
        </p>
      </Container>
    </section>
  );
}
