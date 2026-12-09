import { SiteFooter } from "@/landing-page/components/site-footer";
import { SiteNavbar } from "@/landing-page/components/site-navbar";
import { FluidBackground } from "@/landing-page/effects/fluid/fluid-background";
import { AiCoachSection } from "@/landing-page/sections/ai-coach-section";
import { FeaturesSection } from "@/landing-page/sections/features-section";
import { FinalCtaSection } from "@/landing-page/sections/final-cta-section";
import { HeroSection } from "@/landing-page/sections/hero-section";
import { IntroSection } from "@/landing-page/sections/intro-section";
import { PrivacySection } from "@/landing-page/sections/privacy-section";
import { ShowcaseSection } from "@/landing-page/sections/showcase-section";

/**
 * The complete public landing page.
 *
 * One continuous WebGL water & liquid-silk background sits on a fixed layer
 * behind the content (pointer-events: none) and evolves smoothly with both
 * cursor movement and scroll position across every section.
 */
export function LandingPage() {
  return (
    <>
      <FluidBackground />
      <div className="relative z-10">
        <SiteNavbar />
        <main>
          <HeroSection />
          <IntroSection />
          <FeaturesSection />
          <AiCoachSection />
          <PrivacySection />
          <ShowcaseSection />
          <FinalCtaSection />
        </main>
        <SiteFooter />
      </div>
    </>
  );
}
