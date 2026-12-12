import { useEffect, useRef, useState } from "react";

import { MAX_LOGO_SRC, cn } from "@max/ui";

import {
  hasLandingEntranceCompleted,
  markLandingEntranceCompleted,
  renderControlledParticleGroups,
  sampleLetterParticles,
  sampleSymbolParticles,
  type ControlledParticle,
  type ParticleGroupDraw,
} from "@/landing-page/effects/particles/logo-particles";
import { usePrefersReducedMotion } from "@/landing-page/hooks/use-reduced-motion";
import { gsap } from "@/landing-page/lib/gsap";

export interface ParticleLogoEntranceProps {
  /** Called around 3.8s once the symbol + M-A-X brand lockup has completed holding. */
  onHeroRevealStart?: () => void;
  /** Called once entrance phase settles into complete static rendering. */
  onEntranceComplete?: () => void;
  className?: string;
}

type EntrancePhase = "playing" | "complete";

const STAGE_PAD_PX = 76;

/**
 * Controlled particle reconstruction entrance for the complete MAX brand lockup:
 * 1. Official `assets/branding/max-logo.png` symbol:
 *    0.0–0.8s gather -> 0.8–1.8s smooth inward assembly -> 1.8–2.2s settle to exact PNG.
 * 2. Approved MAX wordmark:
 *    2.2–3.4s sequential inward particle reveal for "M", then "A", then "X".
 * 3. Brand hold & handoff:
 *    3.4–3.8s calm hold -> 3.8s onward triggers landing hero reveal & stops canvas loop.
 */
export function ParticleLogoEntrance({
  onHeroRevealStart,
  onEntranceComplete,
  className,
}: ParticleLogoEntranceProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const shouldPlay = !prefersReducedMotion && !hasLandingEntranceCompleted();

  const [phase, setPhase] = useState<EntrancePhase>(() =>
    shouldPlay ? "playing" : "complete",
  );

  const stageRef = useRef<HTMLDivElement | null>(null);
  const symbolBoxRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const mRef = useRef<HTMLSpanElement | null>(null);
  const aRef = useRef<HTMLSpanElement | null>(null);
  const xRef = useRef<HTMLSpanElement | null>(null);

  const revealCallbackRef = useRef(onHeroRevealStart);
  const completeCallbackRef = useRef(onEntranceComplete);
  revealCallbackRef.current = onHeroRevealStart;
  completeCallbackRef.current = onEntranceComplete;

  useEffect(() => {
    if (!shouldPlay) {
      setPhase("complete");
      markLandingEntranceCompleted();
      revealCallbackRef.current?.();
      completeCallbackRef.current?.();
      return;
    }

    let cancelled = false;
    let timeline: gsap.core.Timeline | null = null;
    let loadTimeout: number | null = null;
    let revealFired = false;

    const triggerHeroReveal = () => {
      if (revealFired || cancelled) return;
      revealFired = true;
      revealCallbackRef.current?.();
    };

    const finishToStatic = () => {
      if (cancelled) return;
      markLandingEntranceCompleted();
      triggerHeroReveal();
      setPhase("complete");
      completeCallbackRef.current?.();
    };

    // Fallback only if image loading stalls prior to playback start.
    loadTimeout = window.setTimeout(() => {
      finishToStatic();
    }, 5000);

    const startEntranceTimeline = (img: HTMLImageElement) => {
      if (cancelled) return;
      if (loadTimeout !== null) {
        window.clearTimeout(loadTimeout);
        loadTimeout = null;
      }

      const stageEl = stageRef.current;
      const symbolEl = symbolBoxRef.current;
      const canvas = canvasRef.current;
      const logoImg = logoImgRef.current;
      const glowEl = glowRef.current;
      const mEl = mRef.current;
      const aEl = aRef.current;
      const xEl = xRef.current;

      if (!stageEl || !symbolEl || !canvas || !logoImg || !mEl || !aEl || !xEl) {
        finishToStatic();
        return;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        finishToStatic();
        return;
      }

      const stageRect = stageEl.getBoundingClientRect();
      const symRect = symbolEl.getBoundingClientRect();
      const mRect = mEl.getBoundingClientRect();
      const aRect = aEl.getBoundingClientRect();
      const xRect = xEl.getBoundingClientRect();

      if (stageRect.width < 40 || symRect.width < 40) {
        finishToStatic();
        return;
      }

      const canvasW = Math.ceil(stageRect.width + STAGE_PAD_PX * 2);
      const canvasH = Math.ceil(stageRect.height + STAGE_PAD_PX * 2);
      const isCompact = window.innerWidth < 640;
      const isLowPower =
        typeof navigator.hardwareConcurrency === "number" &&
        navigator.hardwareConcurrency <= 4;
      const dpr = Math.min(window.devicePixelRatio || 1, isCompact ? 1.5 : 2);

      canvas.style.width = `${canvasW}px`;
      canvas.style.height = `${canvasH}px`;
      canvas.width = Math.round(canvasW * dpr);
      canvas.height = Math.round(canvasH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const symbolParticles = sampleSymbolParticles({
        image: img,
        symbolWidth: symRect.width,
        symbolHeight: symRect.height,
        offsetX: symRect.left - stageRect.left + STAGE_PAD_PX,
        offsetY: symRect.top - stageRect.top + STAGE_PAD_PX,
        maxParticles: isCompact || isLowPower ? 380 : 720,
      });

      const computedFont = (() => {
        const cs = window.getComputedStyle(mEl);
        return `${cs.fontWeight || "600"} ${cs.fontSize || "48px"} ${cs.fontFamily}`;
      })();

      const perLetterCap = isCompact || isLowPower ? 95 : 150;
      const sampleLetter = (
        letter: string,
        rect: DOMRect,
        seedOffset: number,
      ): ControlledParticle[] | null =>
        sampleLetterParticles({
          letter,
          fontCss: computedFont,
          width: rect.width,
          height: rect.height,
          offsetX: rect.left - stageRect.left + STAGE_PAD_PX,
          offsetY: rect.top - stageRect.top + STAGE_PAD_PX,
          maxParticles: perLetterCap,
          seedOffset,
        });

      const mParticles = sampleLetter("M", mRect, 1);
      const aParticles = sampleLetter("A", aRect, 2);
      const xParticles = sampleLetter("X", xRect, 3);

      if (!symbolParticles || !mParticles || !aParticles || !xParticles) {
        finishToStatic();
        return;
      }

      const anim = {
        symProgress: 0,
        symAlpha: 0,
        mProgress: 0,
        mAlpha: 0,
        aProgress: 0,
        aAlpha: 0,
        xProgress: 0,
        xAlpha: 0,
      };

      const renderFrame = () => {
        if (cancelled) return;
        const groups: ParticleGroupDraw[] = [
          {
            particles: symbolParticles,
            progress: anim.symProgress,
            alpha: anim.symAlpha,
            tintTransition: true,
          },
          {
            particles: mParticles,
            progress: anim.mProgress,
            alpha: anim.mAlpha,
            tintTransition: false,
          },
          {
            particles: aParticles,
            progress: anim.aProgress,
            alpha: anim.aAlpha,
            tintTransition: false,
          },
          {
            particles: xParticles,
            progress: anim.xProgress,
            alpha: anim.xAlpha,
            tintTransition: false,
          },
        ];
        renderControlledParticleGroups(ctx, canvasW, canvasH, groups);
      };

      // Hide static crisp DOM marks initially; reveal them smoothly as each part settles.
      gsap.set([logoImg, mEl, aEl, xEl], { opacity: 0 });
      if (glowEl) {
        gsap.set(glowEl, { opacity: 0, scale: 0.85 });
      }

      renderFrame();

      timeline = gsap.timeline({
        onUpdate: renderFrame,
        onComplete: () => {
          ctx.clearRect(0, 0, canvasW, canvasH);
          finishToStatic();
        },
      });

      // 0.0–0.8s: Particles gently gather around the MAX symbol center.
      timeline
        .to(anim, { symAlpha: 1, duration: 0.55, ease: "sine.out" }, 0)
        .to(anim, { symProgress: 0.16, duration: 0.8, ease: "sine.inOut" }, 0);

      // 0.8–1.8s: Original symbol assembles steadily inward along laminar paths.
      timeline.to(
        anim,
        { symProgress: 1, duration: 1.0, ease: "none" },
        0.8,
      );

      // Soft restrained glow as symbol closes in.
      if (glowEl) {
        timeline
          .to(glowEl, { opacity: 0.55, scale: 1.02, duration: 0.8, ease: "sine.out" }, 0.95)
          .to(glowEl, { opacity: 0.25, scale: 1, duration: 0.55, ease: "sine.inOut" }, 1.85);
      }

      // 1.8–2.2s: Symbol settles into crisp untouched official PNG with zero residual movement.
      timeline
        .to(logoImg, { opacity: 1, duration: 0.36, ease: "sine.out" }, 1.8)
        .to(anim, { symAlpha: 0, duration: 0.34, ease: "sine.out" }, 1.84);

      // 2.2–3.4s: M, A, and X appear sequentially in balanced ~0.42s inward steps.
      const addLetterReveal = (
        progKey: "mProgress" | "aProgress" | "xProgress",
        alphaKey: "mAlpha" | "aAlpha" | "xAlpha",
        el: HTMLSpanElement,
        startSec: number,
      ) => {
        timeline!
          .to(anim, { [alphaKey]: 1, duration: 0.14, ease: "sine.out" }, startSec)
          .to(anim, { [progKey]: 1, duration: 0.34, ease: "none" }, startSec)
          .to(el, { opacity: 1, duration: 0.2, ease: "sine.out" }, startSec + 0.26)
          .to(anim, { [alphaKey]: 0, duration: 0.2, ease: "sine.out" }, startSec + 0.28);
      };

      // Sequentially reveal M (2.2s), A (2.56s), X (2.92s) — completes by ~3.4s
      addLetterReveal("mProgress", "mAlpha", mEl, 2.2);
      addLetterReveal("aProgress", "aAlpha", aEl, 2.56);
      addLetterReveal("xProgress", "xAlpha", xEl, 2.92);

      // 3.4–3.8s: Complete MAX brand identity holds calmly, then triggers hero reveal at 3.8s.
      timeline.call(triggerHeroReveal, undefined, 3.8);
    };

    const sourceImg = new Image();
    sourceImg.decoding = "async";

    const handleLoad = () => {
      if (cancelled) return;
      window.requestAnimationFrame(() => {
        if (!cancelled) {
          startEntranceTimeline(sourceImg);
        }
      });
    };

    sourceImg.onload = handleLoad;
    sourceImg.onerror = finishToStatic;
    sourceImg.src = MAX_LOGO_SRC;

    if (sourceImg.complete && sourceImg.naturalWidth > 0) {
      handleLoad();
    }

    return () => {
      cancelled = true;
      sourceImg.onload = null;
      sourceImg.onerror = null;
      if (loadTimeout !== null) {
        window.clearTimeout(loadTimeout);
      }
      if (timeline) {
        timeline.kill();
      }
    };
  }, [shouldPlay]);

  return (
    <div
      ref={stageRef}
      data-testid="hero-logo-entrance"
      data-entrance-phase={phase}
      className={cn(
        "relative mx-auto inline-flex items-center justify-center select-none",
        className,
      )}
    >
      {/* Restrained radial glow behind the assembled mark */}
      <div
        ref={glowRef}
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute -inset-x-6 -inset-y-4 rounded-full blur-2xl",
          "bg-[radial-gradient(circle,rgba(245,243,239,0.16)_0%,rgba(42,138,92,0.22)_50%,rgba(163,28,27,0.10)_76%,transparent_100%)]",
          phase === "complete" ? "opacity-25 transition-opacity duration-500" : "opacity-0",
        )}
      />

      {/* Pointer-events-none particle canvas aligned exactly over stage + padding */}
      {phase === "playing" && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          data-testid="hero-logo-particle-canvas"
          style={{ left: -STAGE_PAD_PX, top: -STAGE_PAD_PX }}
          className="pointer-events-none absolute z-20"
        />
      )}

      {/* Official untouched MAX symbol */}
      <div
        ref={symbolBoxRef}
        className="relative h-[76px] w-[76px] shrink-0 sm:h-[104px] sm:w-[104px]"
      >
        <img
          ref={logoImgRef}
          src={MAX_LOGO_SRC}
          alt="MAX logo mark"
          data-testid="hero-official-logo"
          draggable={false}
          className={cn(
            "relative z-10 h-full w-full select-none object-contain drop-shadow-[0_10px_24px_rgba(6,17,12,0.7)]",
            phase === "complete" ? "opacity-100" : "opacity-0",
          )}
        />
      </div>

      {/* Official MAX wordmark rendered sequentially letter-by-letter (M -> A -> X) */}
      <div
        data-testid="hero-wordmark"
        aria-label="MAX"
        className="relative z-10 -ml-2 inline-flex items-baseline gap-[0.03em] font-sans text-[36px] font-semibold leading-none tracking-tight text-[#F5F3EF] sm:-ml-3 sm:text-[50px]"
      >
        <span
          ref={mRef}
          data-testid="hero-wordmark-m"
          className={cn("inline-block px-[1px]", phase === "complete" ? "opacity-100" : "opacity-0")}
        >
          M
        </span>
        <span
          ref={aRef}
          data-testid="hero-wordmark-a"
          className={cn("inline-block px-[1px]", phase === "complete" ? "opacity-100" : "opacity-0")}
        >
          A
        </span>
        <span
          ref={xRef}
          data-testid="hero-wordmark-x"
          className={cn("inline-block px-[1px]", phase === "complete" ? "opacity-100" : "opacity-0")}
        >
          X
        </span>
      </div>
    </div>
  );
}
