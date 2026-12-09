import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

let registered = false;

/**
 * Registers the GSAP ScrollTrigger plugin exactly once for the whole landing
 * page. Every animation module imports `gsap`/`ScrollTrigger` from this file,
 * so the plugin can never be registered (or its listeners attached) twice.
 */
export function registerScrollTrigger(): void {
    if (registered) return;
    gsap.registerPlugin(ScrollTrigger);
    gsap.defaults({ ease: "power3.out" });
    registered = true;
}

registerScrollTrigger();

export { gsap, ScrollTrigger };
