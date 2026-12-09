import { useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";

import { WORKSPACE_THEMES } from "@max/ui";

import { useWorkspaceTheme } from "@/workspace/hooks/useWorkspaceTheme";
import "@/workspace/components/pull-cord.css";

const MAX_PULL_PX = 34;
const TRIGGER_PULL_PX = 16;
const CLICK_TOLERANCE_PX = 5;

/**
 * Interactive hanging pull-cord that cycles sequentially through all five
 * workspace themes on drag-release, click/tap, or keyboard Enter/Space.
 */
export function PullCord() {
  const { theme, themeIndex, totalThemes, activeThemeLabel, isPrebuiltTheme, cycleTheme } =
    useWorkspaceTheme();
  const [pullPx, setPullPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const startYRef = useRef<number | null>(null);
  const maxDragRef = useRef(0);
  const snapTimerRef = useRef<number | null>(null);

  const nextTheme = WORKSPACE_THEMES[(themeIndex + 1) % totalThemes];

  useEffect(() => {
    return () => {
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
      }
    };
  }, []);

  const triggerPullFeedback = () => {
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
    }
    setPullPx(20);
    cycleTheme();
    snapTimerRef.current = window.setTimeout(() => {
      setPullPx(0);
      snapTimerRef.current = null;
    }, 150);
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    startYRef.current = event.clientY;
    maxDragRef.current = 0;
    setIsDragging(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (!isDragging || startYRef.current === null) return;
    const rawDelta = Math.max(0, event.clientY - startYRef.current);
    const damped = Math.min(MAX_PULL_PX, rawDelta * 0.72);
    maxDragRef.current = Math.max(maxDragRef.current, rawDelta);
    setPullPx(damped);
  };

  const finishDrag = () => {
    if (!isDragging) return;
    const dragged = maxDragRef.current;
    const currentPull = pullPx;
    startYRef.current = null;
    setIsDragging(false);

    if (currentPull >= TRIGGER_PULL_PX || dragged <= CLICK_TOLERANCE_PX) {
      triggerPullFeedback();
    } else {
      setPullPx(0);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      triggerPullFeedback();
    }
  };

  return (
    <div className="flex items-start gap-3">
      <div className="hidden h-12 items-center gap-2 sm:flex">
        <span
          className="h-2 w-2 rounded-full bg-primary"
          aria-hidden="true"
        />
        <span className="text-xs font-medium text-foreground" data-testid="active-theme-label">
          {isPrebuiltTheme ? theme.name : activeThemeLabel}
        </span>
        {isPrebuiltTheme && (
          <span className="text-[11px] text-muted-foreground">
            {themeIndex + 1}/{totalThemes}
          </span>
        )}
      </div>

      <div className="max-pull-cord-anchor">
        <div className="max-pull-cord-mount" aria-hidden="true" />
        <button
          type="button"
          data-testid="theme-pull-cord"
          data-dragging={isDragging}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onKeyDown={handleKeyDown}
          title={`Pull cord to switch theme (current: ${theme.name}, next: ${nextTheme.name})`}
          aria-label={`Switch workspace theme. Current theme: ${theme.name} (${themeIndex + 1} of ${totalThemes}). Pull or press Enter to switch to ${nextTheme.name}.`}
          className="max-pull-cord-button"
          style={{ "--cord-pull": `${pullPx}px` } as CSSProperties}
        >
          <span className="max-pull-cord-string" aria-hidden="true" />
          <span className="max-pull-cord-handle" aria-hidden="true">
            <span className="max-pull-cord-ridge" />
            <span className="max-pull-cord-ridge" />
            <span className="max-pull-cord-gem" />
          </span>
        </button>
      </div>

      <span className="sr-only" aria-live="polite">
        Active theme: {theme.name} ({themeIndex + 1} of {totalThemes})
      </span>
    </div>
  );
}
