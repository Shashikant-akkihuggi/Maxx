import { useEffect, useState } from "react";
import type { MouseEvent } from "react";

import { Button, ButtonLink, Logo, Navbar, NavbarLink } from "@max/ui";

import { useRouter } from "@/app/use-router";
import { getStartedHref, navLinks, signInHref, siteConfig } from "@/landing-page/data/content";
import { useScrollSpy } from "@/landing-page/hooks/use-scroll-spy";

import { IconClose, IconMenu } from "./icons";

/** Sticky dark translucent top navigation bar matching the MAX reference. */
export function SiteNavbar() {
  const [open, setOpen] = useState(false);
  const active = useScrollSpy(navLinks.map((link) => link.id));
  const { navigate } = useRouter();

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const close = () => setOpen(false);

  const handleRouteClick =
    (to: string, after?: () => void) => (event: MouseEvent<HTMLAnchorElement>) => {
      after?.();
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      navigate(to);
    };

  return (
    <>
      <Navbar
        className="border-b border-white/[0.08] bg-[#0a0e0c]/55 backdrop-blur-md"
        brand={
          <a
            href="#hero"
            aria-label={`${siteConfig.name} home`}
            className="inline-flex items-center text-[#F5F3EF]"
          >
            <Logo size={26} />
          </a>
        }
        actions={
          <>
            <a
              href={signInHref}
              onClick={handleRouteClick(signInHref)}
              className="hidden px-3 py-1.5 text-sm font-medium text-[#D0D0D0] transition-colors hover:text-[#F5F3EF] sm:inline-flex"
            >
              Sign in
            </a>
            <ButtonLink
              href={getStartedHref}
              onClick={handleRouteClick(getStartedHref)}
              size="sm"
              className="hidden rounded-full bg-[#A31C1B] px-4 text-[#F5F3EF] shadow-[0_6px_20px_-6px_rgba(163,28,27,0.75)] hover:bg-[#b82221] sm:inline-flex"
            >
              Get Started
            </ButtonLink>
            <Button
              variant="ghost"
              size="icon"
              className="text-[#F5F3EF] hover:bg-white/10 hover:text-[#F5F3EF] md:hidden"
              aria-expanded={open}
              aria-controls="mobile-menu"
              aria-label={open ? "Close menu" : "Open menu"}
              onClick={() => setOpen((value) => !value)}
            >
              {open ? <IconClose className="h-5 w-5" /> : <IconMenu className="h-5 w-5" />}
            </Button>
          </>
        }
      >
        {navLinks.map((link) => (
          <NavbarLink
            key={link.id}
            href={link.href}
            active={active === link.id}
            className={
              active === link.id
                ? "bg-transparent text-[#F5F3EF] hover:bg-white/[0.06] hover:text-[#F5F3EF]"
                : "text-[#D0D0D0] hover:bg-white/[0.06] hover:text-[#F5F3EF]"
            }
          >
            {link.label}
          </NavbarLink>
        ))}
      </Navbar>

      {open && (
        <div id="mobile-menu" className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 h-full w-full cursor-default bg-black/60 backdrop-blur-sm"
            onClick={close}
          />
          <div className="relative flex flex-col border-b border-[#2A8A5C]/25 bg-[#06110C]/95 px-4 pb-6 pt-3 shadow-popover backdrop-blur-xl">
            <div className="flex h-11 items-center justify-between">
              <a
                href="#hero"
                onClick={close}
                aria-label={`${siteConfig.name} home`}
                className="text-[#F5F3EF]"
              >
                <Logo size={26} />
              </a>
              <Button
                variant="ghost"
                size="icon"
                className="text-[#F5F3EF] hover:bg-white/10"
                aria-label="Close menu"
                onClick={close}
              >
                <IconClose className="h-5 w-5" />
              </Button>
            </div>
            <nav className="mt-2 flex flex-col gap-1">
              {navLinks.map((link) => (
                <a
                  key={link.id}
                  href={link.href}
                  onClick={close}
                  className="rounded-lg px-3 py-3 text-base font-medium text-[#D0D0D0] transition-colors hover:bg-white/[0.06] hover:text-[#F5F3EF]"
                >
                  {link.label}
                </a>
              ))}
            </nav>
            <div className="mt-4 flex flex-col gap-2">
              <ButtonLink
                href={getStartedHref}
                className="w-full rounded-full bg-[#A31C1B] text-[#F5F3EF] hover:bg-[#b82221]"
                onClick={handleRouteClick(getStartedHref, close)}
              >
                Get Started
              </ButtonLink>
              <ButtonLink
                href={signInHref}
                variant="outline"
                className="w-full rounded-full border-white/15 bg-white/[0.04] text-[#F5F3EF] hover:bg-white/[0.08]"
                onClick={handleRouteClick(signInHref, close)}
              >
                Sign in
              </ButtonLink>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
