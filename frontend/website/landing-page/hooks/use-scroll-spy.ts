import { useEffect, useRef, useState } from "react";

/**
 * Returns the id of the section currently in view, for highlighting the active
 * navigation link. `ids` is read through a ref so callers can pass a freshly
 * derived array without retriggering the listeners.
 */
export function useScrollSpy(ids: string[], offset = 140): string | null {
  const idsRef = useRef(ids);
  idsRef.current = ids;

  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    const update = () => {
      let current: string | null = null;
      for (const id of idsRef.current) {
        const element = document.getElementById(id);
        if (element && element.getBoundingClientRect().top - offset <= 0) {
          current = id;
        }
      }
      setActive(current);
    };

    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [offset]);

  return active;
}
