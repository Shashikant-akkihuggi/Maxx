import { ScrollProgressRail } from "@/landing-page/components/scroll-progress-rail";
import { SiteFooter } from "@/landing-page/components/site-footer";
import { SiteNavbar } from "@/landing-page/components/site-navbar";
import { FluidBackground } from "@/landing-page/effects/fluid/fluid-background";
import { AiCoachSection } from "@/landing-page/sections/ai-coach-section";
import { CustomWorkspacesSection } from "@/landing-page/sections/custom-workspaces-section";
import { FeaturesSection } from "@/landing-page/sections/features-section";
import { FinalCtaSection } from "@/landing-page/sections/final-cta-section";
import { HeroSection } from "@/landing-page/sections/hero-section";
import { IntroSection } from "@/landing-page/sections/intro-section";
import { PrivacySection } from "@/landing-page/sections/privacy-section";
import { ShowcaseSection } from "@/landing-page/sections/showcase-section";
import { TeamBookSection } from "@/landing-page/sections/team-book-section";

/**
 * The complete public landing page:
 *
 * One continuous WebGL water & liquid-silk background sits behind a 6-scene
 * scroll-driven product story:
 *   Scene 1: MAX Identity (Particle logo + sequential M-A-X reveal + Hero)
 *   Intro  : Why MAX & Three Steps
 *   Scene 2: Productivity Universe (Scroll-assembled Workspace Showcase)
 *   Scene 3: Custom Workspaces (Pinned transition across 5 profile themes + Blank)
 *   Scene 4: Unified MAX AI (Scroll-linked request -> analysis -> recommendation -> validated action)
 *   Scene 5: Connected Productivity (7-module unified graph + 5 core pillars)
 *   Privacy: Local-first privacy architecture
 *   Scene 6: Final CTA
 */
export function LandingPage() {
  return (
    <>
      <FluidBackground />
      <ScrollProgressRail />
      <div className="relative z-10">
        <SiteNavbar />
        <main>
          <HeroSection />
          <IntroSection />
          <ShowcaseSection />
          <CustomWorkspacesSection />
          <AiCoachSection />
          <FeaturesSection />
          <PrivacySection />
          <TeamBookSection />
          <FinalCtaSection />
        </main>
        <SiteFooter />
      </div>
    </>
  );
}
