import { useEffect, useState } from "react";

import { cn } from "@max/ui";

import { usePrefersReducedMotion } from "@/landing-page/hooks/use-reduced-motion";
import { ScrollTrigger } from "@/landing-page/lib/gsap";

interface StorySceneItem {
  id: string;
  num: string;
  label: string;
}

const LANDING_STORY_SCENES: readonly StorySceneItem[] = [
  { id: "hero", num: "01", label: "Identity" },
  { id: "showcase", num: "02", label: "Universe" },
  { id: "workspaces", num: "03", label: "Workspaces" },
  { id: "ai-coach", num: "04", label: "MAX AI" },
  { id: "features", num: "05", label: "Connected" },
  { id: "our-team", num: "06", label: "Our Team" },
  { id: "get-started", num: "07", label: "Start" },
];

/**
 * Restrained vertical storytelling progress rail (desktop `xl:` only).
 * Tracks active scene & normalized progress cleanly via GSAP ScrollTrigger.
 */
export function ScrollProgressRail() {
  const [activeId, setActiveId] = useState<string>("hero");
  const [progressPct, setProgressPct] = useState<number>(0);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const triggers: ScrollTrigger[] = [];
    const main = document.querySelector("main");

    if (main) {
      triggers.push(
        ScrollTrigger.create({
          trigger: main,
          start: "top top",
          end: "bottom bottom",
          onUpdate: (self) => {
            setProgressPct(Math.round(self.progress * 100));
          },
        }),
      );
    }

    for (const scene of LANDING_STORY_SCENES) {
      const el = document.getElementById(scene.id);
      if (!el) continue;
      triggers.push(
        ScrollTrigger.create({
          trigger: el,
          start: "top 55%",
          end: "bottom 45%",
          onEnter: () => setActiveId(scene.id),
          onEnterBack: () => setActiveId(scene.id),
        }),
      );
    }

    // Refresh after layout settles so dynamic sticky heights calculate cleanly.
    const refreshId = window.setTimeout(() => ScrollTrigger.refresh(), 250);

    return () => {
      window.clearTimeout(refreshId);
      for (const trigger of triggers) {
        trigger.kill();
      }
    };
  }, []);

  const handleJump = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    if (reducedMotion) {
      target.scrollIntoView({ behavior: "auto" });
      return;
    }
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <aside
      aria-label="Story sections"
      data-testid="landing-scroll-progress"
      data-active-scene={activeId}
      className="pointer-events-auto fixed right-5 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-end gap-2.5 2xl:flex"
    >
      <div className="mb-1 flex items-center gap-2 text-[10px] font-mono text-[#D0D0D0]/65">
        <span>{progressPct}%</span>
        <div className="h-24 w-[2px] overflow-hidden rounded-full bg-white/10">
          <div
            className="w-full origin-top rounded-full bg-[#A31C1B] transition-[height] duration-150"
            style={{ height: `${Math.max(8, progressPct)}%` }}
          />
        </div>
      </div>

      {LANDING_STORY_SCENES.map((scene) => {
        const active = scene.id === activeId;
        return (
          <button
            key={scene.id}
            type="button"
            onClick={() => handleJump(scene.id)}
            aria-current={active ? "location" : undefined}
            className={cn(
              "group flex items-center gap-2 rounded-full px-2.5 py-1 text-[11px] transition-all",
              active
                ? "border border-[#A31C1B]/50 bg-[#06110C]/85 text-[#F5F3EF] shadow-sm"
                : "text-[#D0D0D0]/60 hover:text-[#F5F3EF]",
            )}
          >
            <span
              className={cn(
                "font-mono text-[10px] transition-opacity",
                active ? "text-[#C93332] opacity-100" : "opacity-0 group-hover:opacity-75",
              )}
            >
              {scene.num}
            </span>
            <span className={cn(active ? "font-medium" : "font-normal")}>{scene.label}</span>
            <span
              aria-hidden="true"
              className={cn(
                "h-1.5 w-1.5 rounded-full transition-colors",
                active ? "bg-[#A31C1B]" : "bg-white/25 group-hover:bg-white/60",
              )}
            />
          </button>
        );
      })}
    </aside>
  );
}
