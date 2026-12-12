import { useCallback, useEffect, useRef, useState } from "react";

import { ButtonLink, Container, cn } from "@max/ui";

import { useRouter } from "@/app/use-router";
import { ParticleLogoEntrance } from "@/landing-page/components/particle-logo-entrance";
import { getStartedHref } from "@/landing-page/data/content";
import { hasLandingEntranceCompleted } from "@/landing-page/effects/particles/logo-particles";
import { useGsapScope } from "@/landing-page/hooks/use-gsap-scope";
import { usePrefersReducedMotion } from "@/landing-page/hooks/use-reduced-motion";
import { gsap } from "@/landing-page/lib/gsap";

/**
 * Hero — sits directly over the single continuous WebGL water & liquid-silk
 * background so there is zero seam between the hero and the rest of the page.
 *
 * Features a one-time particle-based entrance animation for the official MAX logo
 * that transitions seamlessly into the hero copy and primary CTAs without blocking
 * user interaction or causing layout shift.
 */
export function HeroSection() {
  const { navigate } = useRouter();
  const prefersReducedMotion = usePrefersReducedMotion();

  const skipEntranceRevealDelay = prefersReducedMotion || hasLandingEntranceCompleted();
  const [heroRevealed, setHeroRevealed] = useState<boolean>(() => skipEntranceRevealDelay);

  const copyWrapperRef = useRef<HTMLDivElement | null>(null);
  const animatedCopyRef = useRef<boolean>(skipEntranceRevealDelay);

  const heroParallaxRef = useGsapScope<HTMLElement>((section) => {
    const stage = section.querySelector("[data-hero-scene-stage]");
    if (!stage) return;
    gsap.fromTo(
      stage,
      { y: 0, scale: 1 },
      {
        y: -28,
        scale: 0.975,
        ease: "none",
        scrollTrigger: {
          trigger: section,
          start: "top top",
          end: "bottom top",
          scrub: 0.45,
        },
      },
    );
  });

  useEffect(() => {
    if (prefersReducedMotion) {
      setHeroRevealed(true);
      animatedCopyRef.current = true;
    }
  }, [prefersReducedMotion]);

  const handleHeroRevealStart = useCallback(() => {
    setHeroRevealed(true);
  }, []);

  useEffect(() => {
    const container = copyWrapperRef.current;
    if (!heroRevealed || !container) return;

    const items = container.querySelectorAll<HTMLElement>("[data-hero-reveal]");
    if (items.length === 0) return;

    if (animatedCopyRef.current) {
      gsap.set(items, { opacity: 1, clearProps: "transform" });
      return;
    }

    animatedCopyRef.current = true;
    const tween = gsap.fromTo(
      items,
      { opacity: 0, y: 16 },
      {
        opacity: 1,
        y: 0,
        duration: 0.68,
        stagger: 0.08,
        ease: "power3.out",
        clearProps: "transform",
      },
    );

    return () => {
      tween.kill();
    };
  }, [heroRevealed]);

  return (
    <section
      ref={heroParallaxRef}
      id="hero"
      data-testid="scene-identity"
      className="relative isolate overflow-hidden"
    >
      {/* Subtle radial readability scrim behind hero copy; lets the silver-white
          and emerald water remain continuously visible across the viewport. */}
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(65%_52%_at_50%_46%,rgba(6,17,12,0.48),rgba(6,17,12,0.08)_72%,transparent_100%)]" />

      {/* Initial MAX-branded dark entrance backdrop that fades cleanly into live water */}
      <div
        aria-hidden="true"
        data-testid="hero-entrance-backdrop"
        className={cn(
          "pointer-events-none absolute inset-0 -z-[5] bg-[#06110C]/90 transition-opacity duration-700 ease-out",
          heroRevealed ? "opacity-0" : "opacity-100",
        )}
      />

      <Container className="relative flex min-h-[88vh] flex-col items-center justify-center py-20 text-center sm:py-24">
        <div data-hero-scene-stage className="flex w-full flex-col items-center">
          {/* Centered official MAX symbol + M-A-X wordmark particle entrance */}
          <ParticleLogoEntrance
            onHeroRevealStart={handleHeroRevealStart}
            className="mb-5"
          />

        <div ref={copyWrapperRef} className="flex flex-col items-center">
          <div
            data-hero-reveal
            className={heroRevealed ? undefined : "opacity-0"}
          >
            <span className="max-glass-chip inline-flex items-center gap-2 rounded-full border-[#2A8A5C]/30 px-3.5 py-1.5 text-xs font-medium text-[#D0D0D0] backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-[#A31C1B]" />
              Local-first productivity intelligence
            </span>
          </div>

          <h1
            data-hero-reveal
            className={cn(
              "mt-6 max-w-4xl text-balance text-5xl font-semibold tracking-tight text-[#F5F3EF] sm:text-6xl lg:text-7xl",
              !heroRevealed && "opacity-0",
            )}
          >
            Take Control of Your Focus.
          </h1>

          <p
            data-hero-reveal
            className={cn(
              "mt-6 max-w-2xl text-lg leading-relaxed text-[#D0D0D0] sm:text-xl",
              !heroRevealed && "opacity-0",
            )}
          >
            Your goals, habits, tasks and productivity intelligence — all in one place.
          </p>

          <div
            data-hero-reveal
            className={cn(
              "mt-9 flex flex-col items-center gap-3 sm:flex-row",
              !heroRevealed && "opacity-0",
            )}
          >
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
        </div>
        </div>
      </Container>
    </section>
  );
}
