import { Container, cn } from "@max/ui";

import { FeatureVisual } from "@/landing-page/components/feature-visuals";
import { IconCheck } from "@/landing-page/components/icons";
import { Reveal } from "@/landing-page/components/reveal";
import { SectionHeading } from "@/landing-page/components/section-heading";
import { features } from "@/landing-page/data/content";
import type { FeatureItem } from "@/landing-page/types/landing";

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

/** Product features (G) — five distinct pillars, each with its own visual. */
export function FeaturesSection() {
  return (
    <section id="features" className="relative scroll-mt-24 py-24 sm:py-28">
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow="Product features"
            title="Five pillars, one connected system."
            description="Every capability shares one model of your work — so progress in one area is visible in the others."
          />
        </Reveal>

        <div className="mt-16 flex flex-col gap-20 sm:mt-20 sm:gap-24">
          {features.map((feature, index) => (
            <Reveal key={feature.kind}>
              <FeatureRow feature={feature} reverse={index % 2 === 1} />
            </Reveal>
          ))}
        </div>

        <p className="mt-16 text-center text-xs text-muted-foreground">
          Interface illustrations of the intended product — MAX is under active development.
        </p>
      </Container>
    </section>
  );
}
