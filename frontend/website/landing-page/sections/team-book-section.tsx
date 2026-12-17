import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent, TouchEvent } from "react";

import { Container, Logo, cn } from "@max/ui";

import { Reveal } from "@/landing-page/components/reveal";
import { SectionHeading } from "@/landing-page/components/section-heading";
import "@/landing-page/components/team-book.css";
import { teamBookMeta, teamMemberPages } from "@/landing-page/data/content";
import { usePrefersReducedMotion } from "@/landing-page/hooks/use-reduced-motion";
import type { TeamMemberPage } from "@/landing-page/types/landing";

const TOTAL_MEMBER_PAGES = teamMemberPages.length;
const FLIP_DURATION_MS = 780;

function padPage(num: number): string {
  return String(num).padStart(2, "0");
}

function HardcoverFrontFace({
  onOpen,
}: {
  onOpen?: () => void;
}) {
  return (
    <div className="max-book-cover-grain relative flex h-full w-full flex-col justify-between bg-[#141518] p-6 text-[#F5F3EF] sm:p-8">
      {/* Decorative crimson foil bookmark & perimeter rule */}
      <div className="pointer-events-none absolute inset-3 rounded-lg border border-[#A31C1B]/45" />
      <div className="pointer-events-none absolute inset-4 rounded-md border border-white/[0.06]" />
      <div className="pointer-events-none absolute bottom-0 left-9 top-0 w-[3px] bg-gradient-to-b from-[#A31C1B]/90 via-[#A31C1B]/55 to-[#A31C1B]/90" />

      <div className="relative flex items-center justify-between pl-4">
        <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#B8B8B8]">
          {teamBookMeta.editionLabel}
        </span>
        <span className="h-1.5 w-1.5 rounded-full bg-[#A31C1B]" />
      </div>

      <div className="relative my-auto flex flex-col items-start pl-4">
        <div className="mb-5 inline-flex items-center rounded-full border border-white/10 bg-[#0b0c0e]/90 px-3.5 py-2 shadow-[0_8px_24px_-8px_rgba(163,28,27,0.5)]">
          <Logo size={26} />
        </div>
        <div className="h-px w-14 bg-[#A31C1B]" />
        <h3 className="mt-4 font-serif text-2xl font-semibold tracking-[0.04em] text-[#F5F3EF] sm:text-3xl lg:text-[2.05rem] lg:leading-[1.15]">
          {teamBookMeta.title}
        </h3>
        <p className="mt-3 text-sm font-medium tracking-wide text-[#D0D0D0]">
          {teamBookMeta.coverSubtitle}
        </p>
        <p className="mt-2 max-w-[28ch] text-xs leading-relaxed text-[#B8B8B8]/85">
          {teamBookMeta.visionSubtitle}
        </p>
      </div>

      <div className="relative flex items-center justify-between border-t border-white/[0.08] pl-4 pt-3 text-[11px] text-[#B8B8B8]">
        <span>Hardcover Edition · {TOTAL_MEMBER_PAGES} Profiles</span>
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#A31C1B]/50 bg-[#A31C1B]/20 px-3 py-1 font-medium text-[#F5F3EF] transition-colors hover:bg-[#A31C1B]/35"
          >
            Open Book <span aria-hidden="true">→</span>
          </button>
        ) : (
          <span className="text-[#C93332]">MAX Press</span>
        )}
      </div>
    </div>
  );
}

function InsideCoverFrontispiece({
  activePage,
  onSelectPage,
  onCloseCover,
}: {
  activePage: number;
  onSelectPage: (page: number) => void;
  onCloseCover: () => void;
}) {
  return (
    <div className="max-book-paper relative flex h-full w-full flex-col justify-between p-6 text-[#F5F3EF] lg:p-8">
      <div className="max-book-gutter-left pointer-events-none absolute inset-0" />
      <div className="relative flex items-center justify-between border-b border-white/[0.08] pb-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#B8B8B8]">
          Frontispiece
        </span>
        <button
          type="button"
          onClick={onCloseCover}
          className="text-[11px] font-medium text-[#B8B8B8] transition-colors hover:text-[#F5F3EF]"
          aria-label="Close front cover"
        >
          ← Close Cover
        </button>
      </div>

      <div className="relative my-auto space-y-5">
        <div className="inline-flex items-center gap-2.5">
          <Logo size={24} />
          <span className="h-3 w-px bg-white/15" />
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#C93332]">
            Founding Folio
          </span>
        </div>

        <div>
          <h3 className="font-serif text-xl font-semibold tracking-[0.04em] text-[#F5F3EF] lg:text-2xl">
            {teamBookMeta.title}
          </h3>
          <p className="mt-2 text-xs font-medium text-[#D0D0D0] lg:text-sm">
            {teamBookMeta.coverSubtitle}
          </p>
          <p className="mt-2 text-xs leading-relaxed text-[#B8B8B8]">
            {teamBookMeta.visionSubtitle}
          </p>
        </div>

        <div className="border-t border-white/[0.08] pt-4">
          <div className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.18em] text-[#B8B8B8]/80">
            Table of Contents
          </div>
          <ul className="space-y-1.5">
            {teamMemberPages.map((member) => {
              const current = activePage === member.pageNumber;
              return (
                <li key={member.id}>
                  <button
                    type="button"
                    onClick={() => onSelectPage(member.pageNumber)}
                    className={cn(
                      "flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-xs transition-colors",
                      current
                        ? "bg-[#A31C1B]/20 text-[#F5F3EF]"
                        : "text-[#B8B8B8] hover:bg-white/[0.04] hover:text-[#F5F3EF]",
                    )}
                  >
                    <span className="truncate font-medium">
                      <span className="mr-2 font-mono text-[10px] text-[#C93332]">
                        {padPage(member.pageNumber)}
                      </span>
                      {member.name}
                    </span>
                    <span className="ml-2 shrink-0 text-[10px] text-[#B8B8B8]/70">
                      p.{member.pageNumber}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div className="relative flex items-center justify-between border-t border-white/[0.08] pt-3 text-[11px] text-[#B8B8B8]/80">
        <span>Click right page to turn</span>
        <span className="font-mono">FOLIO I</span>
      </div>
    </div>
  );
}

function LeftRetrospectiveFace({
  member,
  onTurnBack,
}: {
  member: TeamMemberPage;
  onTurnBack: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onTurnBack}
      aria-label={`Turn back to Page ${member.pageNumber}: ${member.name}`}
      className="max-book-paper group relative flex h-full w-full cursor-pointer flex-col justify-between p-6 text-left text-[#F5F3EF] transition-colors hover:bg-[#1b1c20]/40 lg:p-8"
    >
      <div className="max-book-gutter-left pointer-events-none absolute inset-0" />

      <div className="relative flex items-center justify-between border-b border-white/[0.08] pb-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#B8B8B8]">
          Chapter {padPage(member.pageNumber)}
        </span>
        <span className="text-[11px] font-medium text-[#B8B8B8] transition-colors group-hover:text-[#F5F3EF]">
          ← Turn Back
        </span>
      </div>

      <div className="relative my-auto flex flex-col items-start gap-4">
        <div className="relative h-36 w-28 overflow-hidden rounded-lg border border-white/15 bg-[#0e0f12] shadow-lg lg:h-44 lg:w-36">
          <img
            src={member.photoSrc}
            alt={member.photoAlt}
            loading="lazy"
            className="h-full w-full object-cover opacity-90 grayscale-[18%] transition-transform duration-500 group-hover:scale-[1.03]"
            style={{ objectPosition: member.objectPosition }}
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
          <span className="absolute bottom-2 left-2 font-mono text-[10px] text-[#F5F3EF]/90">
            p.{padPage(member.pageNumber)}
          </span>
        </div>

        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#C93332]">
            {member.chapterTitle}
          </div>
          <div className="mt-1 font-serif text-lg font-semibold text-[#F5F3EF]">
            {member.name}
          </div>
          <p className="mt-2 max-w-[32ch] text-xs leading-relaxed text-[#B8B8B8]">
            {member.folioNote}
          </p>
        </div>
      </div>

      <div className="relative flex items-center justify-between border-t border-white/[0.08] pt-3 text-[11px] text-[#B8B8B8]/80">
        <span className="group-hover:text-[#F5F3EF]">Click left page for previous profile</span>
        <span className="font-mono">{padPage(member.pageNumber)}v</span>
      </div>
    </button>
  );
}

function MemberProfilePageFace({
  member,
  canTurnForward,
  onTurnForward,
  compact = false,
}: {
  member: TeamMemberPage;
  canTurnForward: boolean;
  onTurnForward?: () => void;
  compact?: boolean;
}) {
  const inner = (
    <div
      className={cn(
        "max-book-paper relative flex h-full w-full flex-col justify-between text-left text-[#F5F3EF]",
        compact ? "p-5" : "p-5 lg:p-7",
      )}
    >
      <div className="max-book-gutter-right pointer-events-none absolute inset-0" />

      {/* Top Running Header */}
      <div className="relative flex items-center justify-between border-b border-white/[0.08] pb-2.5">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#C93332]">
          Page {padPage(member.pageNumber)} · Creator Profile
        </span>
        <span className="font-mono text-[10px] text-[#B8B8B8]">
          {padPage(member.pageNumber)} / {padPage(TOTAL_MEMBER_PAGES)}
        </span>
      </div>

      {/* Portrait + Identity (consistent 4:5 portrait frame preserves aspect ratio & faces) */}
      <div className="relative mt-4 flex items-center gap-4 sm:gap-5">
        <div
          className={cn(
            "relative aspect-[4/5] shrink-0 overflow-hidden rounded-lg border border-white/15 bg-[#0c0d0f] shadow-[0_12px_28px_-12px_rgba(0,0,0,0.85)]",
            compact ? "w-[116px] sm:w-[130px]" : "w-[132px] lg:w-[152px]",
          )}
        >
          <img
            src={member.photoSrc}
            alt={member.photoAlt}
            loading="lazy"
            className="h-full w-full object-cover"
            style={{ objectPosition: member.objectPosition }}
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#131417]/40 via-transparent to-transparent" />
        </div>

        <div className="min-w-0 flex-1">
          <span className="inline-block rounded border border-[#A31C1B]/45 bg-[#A31C1B]/15 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#F5F3EF]">
            {member.role}
          </span>
          <h3
            className={cn(
              "mt-2 font-serif font-semibold tracking-tight text-[#F5F3EF]",
              compact ? "text-xl leading-tight" : "text-xl leading-tight lg:text-2xl",
            )}
          >
            {member.name}
          </h3>
          <div className="mt-2 h-[2px] w-10 bg-[#A31C1B]" />
          <p className="mt-2 text-xs leading-relaxed text-[#B8B8B8]">
            {member.chapterTitle}
          </p>
        </div>
      </div>

      {/* Contributions */}
      <div className="relative mt-4 border-t border-white/[0.08] pt-3.5">
        <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#B8B8B8]">
          Key Contributions
        </div>
        <ul className="mt-2 space-y-2 text-xs leading-snug text-[#D0D0D0] lg:text-[13px]">
          {member.contributions.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#A31C1B]"
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Bottom Folio Footer */}
      <div className="relative mt-3 flex items-center justify-between border-t border-white/[0.08] pt-2.5 text-[11px] text-[#B8B8B8]">
        <span>{member.chapterTitle}</span>
        {canTurnForward ? (
          <span className="font-medium text-[#F5F3EF] transition-transform group-hover:translate-x-0.5">
            Next Page →
          </span>
        ) : (
          <span className="font-mono text-[#C93332]">Final Profile</span>
        )}
      </div>
    </div>
  );

  if (canTurnForward && onTurnForward) {
    return (
      <button
        type="button"
        onClick={onTurnForward}
        aria-label={`Turn to page ${member.pageNumber + 1}`}
        className="group block h-full w-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A31C1B]"
      >
        {inner}
      </button>
    );
  }

  return <div className="h-full w-full">{inner}</div>;
}

/** Interactive 3D hardcover book showcasing the four creators of MAX 2.0. */
export function TeamBookSection() {
  // Start closed on the dark charcoal hardcover until the visitor explicitly opens the book.
  const [activePage, setActivePage] = useState<number>(0);
  const [turningLeaf, setTurningLeaf] = useState<number | null>(null);
  const [mobileDirection, setMobileDirection] = useState<"next" | "prev" | null>(null);
  const turnTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    return () => {
      if (turnTimerRef.current !== null) {
        window.clearTimeout(turnTimerRef.current);
      }
    };
  }, []);

  const goToPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(0, Math.min(TOTAL_MEMBER_PAGES, nextPage));
      if (clamped === activePage) return;

      setMobileDirection(clamped > activePage ? "next" : "prev");

      if (!reducedMotion) {
        const movingLeaf = clamped > activePage ? activePage : clamped;
        setTurningLeaf(movingLeaf);
        if (turnTimerRef.current !== null) {
          window.clearTimeout(turnTimerRef.current);
        }
        turnTimerRef.current = window.setTimeout(() => {
          setTurningLeaf(null);
          turnTimerRef.current = null;
        }, FLIP_DURATION_MS);
      } else {
        setTurningLeaf(null);
      }

      setActivePage(clamped);
    },
    [activePage, reducedMotion],
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      goToPage(activePage + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      goToPage(activePage - 1);
    }
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) return;

    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 42 || Math.abs(dx) <= Math.abs(dy)) {
      return;
    }

    if (dx < 0) {
      goToPage(activePage + 1);
    } else {
      goToPage(activePage - 1);
    }
  };

  const isClosed = activePage === 0;
  const currentMember = activePage >= 1 ? teamMemberPages[activePage - 1] : null;
  const pageStatusLabel = isClosed
    ? `Cover · ${TOTAL_MEMBER_PAGES} Pages`
    : `Page ${activePage} of ${TOTAL_MEMBER_PAGES}`;

  // Z-order keeps top-most left & right stack pages crisp, while lifting the active turning leaf.
  const getLeafZIndex = (leafIndex: number): number => {
    if (turningLeaf === leafIndex) return 25;
    if (leafIndex < activePage) return leafIndex + 2; // Flipped (left stack)
    return 10 - leafIndex; // Unflipped (right stack)
  };

  return (
    <section
      id="our-team"
      data-testid="section-our-team"
      className="relative scroll-mt-20 overflow-x-clip py-16 sm:py-20"
    >
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow="Our Team"
            title={teamBookMeta.title}
            description={teamBookMeta.visionSubtitle}
            align="center"
          />
        </Reveal>

        <div
          className="mt-8 sm:mt-10"
          tabIndex={0}
          onKeyDown={handleKeyDown}
          aria-label="Interactive book: The Minds Behind MAX"
        >
          {/* Desktop & Tablet Two-Page 3D Hardcover Book */}
          <div
            data-testid="team-book-desktop"
            className="max-book-stage hidden md:block"
          >
            <div
              className={cn(
                "max-book-spread mx-auto h-[480px] w-full max-w-[900px] lg:h-[520px]",
                isClosed ? "is-closed" : "is-open",
              )}
            >
              {/* Hardcover outer board backing */}
              <div
                aria-hidden="true"
                className={cn(
                  "max-book-hardcover-shell pointer-events-none absolute inset-0 transition-opacity duration-500",
                  isClosed ? "left-1/2 w-1/2" : "w-full",
                )}
              />

              {/* Inner paper stack block (inset slightly inside hardcover boards) */}
              <div
                className="pointer-events-none relative h-full w-full p-[10px] lg:p-[12px]"
                style={{ transformStyle: "preserve-3d" }}
              >
                <div
                  className="pointer-events-none relative h-full w-full"
                  style={{ transformStyle: "preserve-3d" }}
                >
                  {/* Static left-underlay shadow deck when open */}
                  {!isClosed && (
                    <div
                      aria-hidden="true"
                      className="max-book-deck-left pointer-events-none absolute inset-y-0 left-0 w-1/2 rounded-l-[10px] bg-[#131417]"
                    />
                  )}

                  {/* Static right base page = Page 4 (Yuvaraj), revealed when Leaves 0..3 flip left */}
                  <div
                    className={cn(
                      "max-book-deck-right absolute inset-y-0 right-0 w-1/2 overflow-hidden rounded-r-[10px] border border-white/[0.08] bg-[#131417]",
                      isClosed ? "pointer-events-none opacity-0" : "pointer-events-auto",
                    )}
                    style={{ zIndex: 1 }}
                  >
                    <MemberProfilePageFace
                      member={teamMemberPages[3]}
                      canTurnForward={false}
                    />
                  </div>

                  {/* Leaf 0: Front Hardcover (front) <-> Inside Cover Frontispiece (back) */}
                  <div
                    data-testid="team-book-leaf-0"
                    className={cn("max-book-leaf", activePage > 0 && "is-flipped")}
                    style={{ zIndex: getLeafZIndex(0) }}
                  >
                    <div className="max-book-face max-book-face-front border border-white/10">
                      <HardcoverFrontFace onOpen={() => goToPage(1)} />
                    </div>
                    <div className="max-book-face max-book-face-back border border-white/[0.08]">
                      <InsideCoverFrontispiece
                        activePage={activePage}
                        onSelectPage={goToPage}
                        onCloseCover={() => goToPage(0)}
                      />
                    </div>
                  </div>

                  {/* Leaf 1: Page 1 Shashikant (front) <-> Page 1 Retrospective (back) */}
                  <div
                    data-testid="team-book-leaf-1"
                    className={cn("max-book-leaf", activePage > 1 && "is-flipped")}
                    style={{ zIndex: getLeafZIndex(1) }}
                  >
                    <div className="max-book-face max-book-face-front border border-white/[0.08]">
                      <MemberProfilePageFace
                        member={teamMemberPages[0]}
                        canTurnForward
                        onTurnForward={() => goToPage(2)}
                      />
                    </div>
                    <div className="max-book-face max-book-face-back border border-white/[0.08]">
                      <LeftRetrospectiveFace
                        member={teamMemberPages[0]}
                        onTurnBack={() => goToPage(1)}
                      />
                    </div>
                  </div>

                  {/* Leaf 2: Page 2 Sudeep (front) <-> Page 2 Retrospective (back) */}
                  <div
                    data-testid="team-book-leaf-2"
                    className={cn("max-book-leaf", activePage > 2 && "is-flipped")}
                    style={{ zIndex: getLeafZIndex(2) }}
                  >
                    <div className="max-book-face max-book-face-front border border-white/[0.08]">
                      <MemberProfilePageFace
                        member={teamMemberPages[1]}
                        canTurnForward
                        onTurnForward={() => goToPage(3)}
                      />
                    </div>
                    <div className="max-book-face max-book-face-back border border-white/[0.08]">
                      <LeftRetrospectiveFace
                        member={teamMemberPages[1]}
                        onTurnBack={() => goToPage(2)}
                      />
                    </div>
                  </div>

                  {/* Leaf 3: Page 3 Srijan (front) <-> Page 3 Retrospective (back) */}
                  <div
                    data-testid="team-book-leaf-3"
                    className={cn("max-book-leaf", activePage > 3 && "is-flipped")}
                    style={{ zIndex: getLeafZIndex(3) }}
                  >
                    <div className="max-book-face max-book-face-front border border-white/[0.08]">
                      <MemberProfilePageFace
                        member={teamMemberPages[2]}
                        canTurnForward
                        onTurnForward={() => goToPage(4)}
                      />
                    </div>
                    <div className="max-book-face max-book-face-back border border-white/[0.08]">
                      <LeftRetrospectiveFace
                        member={teamMemberPages[2]}
                        onTurnBack={() => goToPage(3)}
                      />
                    </div>
                  </div>

                  {/* Center Spine Groove */}
                  {!isClosed && <div aria-hidden="true" className="max-book-spine" />}
                </div>
              </div>
            </div>
          </div>

          {/* Mobile Single-Page Hardcover Presentation (touch swipe + tap/controls, zero overflow) */}
          <div
            data-testid="team-book-mobile"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="mx-auto w-full max-w-[390px] overflow-x-clip md:hidden"
          >
            <div
              key={activePage}
              className={cn(
                "max-book-hardcover-shell relative overflow-hidden p-[7px]",
                !reducedMotion && mobileDirection === "next" && "max-book-mobile-next",
                !reducedMotion && mobileDirection === "prev" && "max-book-mobile-prev",
              )}
            >
              {/* Left crimson-accented spine strip & right layered page edge */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-2 left-1.5 z-20 w-[4px] rounded-full bg-gradient-to-b from-[#A31C1B]/80 via-black/40 to-[#A31C1B]/80"
              />
              <div className="max-book-deck-right overflow-hidden rounded-[10px] border border-white/10">
                {currentMember ? (
                  <MemberProfilePageFace
                    member={currentMember}
                    canTurnForward={activePage < TOTAL_MEMBER_PAGES}
                    onTurnForward={() => goToPage(activePage + 1)}
                    compact
                  />
                ) : (
                  <div className="min-h-[470px]">
                    <HardcoverFrontFace onOpen={() => goToPage(1)} />
                  </div>
                )}
              </div>
            </div>
            <p className="mt-2.5 text-center text-[11px] text-[#B8B8B8]/80">
              Swipe left/right or use controls below to turn pages
            </p>
          </div>

          {/* Navigation Controls & Current Page Indicator */}
          <div className="mt-7 flex flex-col items-center justify-between gap-4 sm:flex-row sm:justify-center sm:gap-6">
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="team-book-prev"
                onClick={() => goToPage(activePage - 1)}
                disabled={activePage === 0}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-[#171717]/85 px-4 text-xs font-medium text-[#F5F3EF] transition-colors hover:border-[#A31C1B]/60 hover:bg-[#1e1f23] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span aria-hidden="true">←</span>
                Previous
              </button>

              <div
                role="tablist"
                aria-label="Book pages"
                className="flex items-center gap-1 rounded-full border border-white/10 bg-[#121316]/90 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activePage === 0}
                  onClick={() => goToPage(0)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors",
                    activePage === 0
                      ? "bg-[#A31C1B] text-[#F5F3EF]"
                      : "text-[#B8B8B8] hover:text-[#F5F3EF]",
                  )}
                >
                  Cover
                </button>
                {teamMemberPages.map((member) => {
                  const selected = activePage === member.pageNumber;
                  return (
                    <button
                      key={member.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-label={`Page ${member.pageNumber}: ${member.name}`}
                      onClick={() => goToPage(member.pageNumber)}
                      className={cn(
                        "h-7 w-7 rounded-full font-mono text-[11px] font-medium transition-colors",
                        selected
                          ? "bg-[#A31C1B] text-[#F5F3EF]"
                          : "text-[#B8B8B8] hover:text-[#F5F3EF]",
                      )}
                    >
                      {member.pageNumber}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                data-testid="team-book-next"
                onClick={() => goToPage(activePage + 1)}
                disabled={activePage === TOTAL_MEMBER_PAGES}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-[#171717]/85 px-4 text-xs font-medium text-[#F5F3EF] transition-colors hover:border-[#A31C1B]/60 hover:bg-[#1e1f23] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isClosed ? "Open Book" : "Next"}
                <span aria-hidden="true">→</span>
              </button>
            </div>

            <div
              data-testid="team-book-indicator"
              aria-live="polite"
              className="font-mono text-xs tracking-wider text-[#B8B8B8]"
            >
              {pageStatusLabel}
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
