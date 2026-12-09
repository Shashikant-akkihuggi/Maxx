import { useCallback, useEffect, useMemo, useState } from "react";
import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from "react";

import { RouterContext } from "./router-context";
import { useRouter } from "./use-router";

function normalizePath(path: string): string {
  const [pathname] = path.split(/[?#]/);
  if (!pathname || pathname === "/") return "/";
  return pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

export function RouterProvider({ children }: { children: ReactNode }) {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window === "undefined" ? "/" : normalizePath(window.location.pathname),
  );

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    if (typeof window === "undefined") return;
    const nextPath = normalizePath(to);
    if (options?.replace) {
      window.history.replaceState(null, "", to);
    } else if (window.location.pathname + window.location.hash !== to) {
      window.history.pushState(null, "", to);
    }
    setPathname(nextPath);

    const hashIndex = to.indexOf("#");
    if (hashIndex >= 0) {
      const targetId = to.slice(hashIndex + 1);
      requestAnimationFrame(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth" });
      });
    } else {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPathname(normalizePath(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const value = useMemo(() => ({ pathname, navigate }), [pathname, navigate]);

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export interface RouteLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  to: string;
}

/** Client-side link that falls back cleanly for modified clicks (Ctrl/Cmd/middle). */
export function RouteLink({ to, onClick, ...props }: RouteLinkProps) {
  const { navigate } = useRouter();

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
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

  return <a href={to} onClick={handleClick} {...props} />;
}
