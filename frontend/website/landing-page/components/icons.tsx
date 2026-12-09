import type { ReactNode, SVGProps } from "react";

/**
 * Minimal inline SVG icon set for the landing page.
 *
 * Kept in-tree (rather than pulling in an icon dependency) so the website
 * stays dependency-light and every glyph matches the light-first aesthetic.
 */

type IconProps = SVGProps<SVGSVGElement>;

function Glyph({ children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export const IconTasks = (props: IconProps) => (
  <Glyph {...props}>
    <path d="M4 5.5 5.5 7 8 4.5" />
    <path d="M4 12 5.5 13.5 8 11" />
    <path d="M4 18.5 5.5 20 8 17.5" />
    <path d="M11 6h9M11 12h9M11 18h9" />
  </Glyph>
);

export const IconGoals = (props: IconProps) => (
  <Glyph {...props}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="1.2" />
  </Glyph>
);

export const IconHabits = (props: IconProps) => (
  <Glyph {...props}>
    <path d="m17 2 4 4-4 4" />
    <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
    <path d="m7 22-4-4 4-4" />
    <path d="M21 13v1a4 4 0 0 1-4 4H3" />
  </Glyph>
);

export const IconFocus = (props: IconProps) => (
  <Glyph {...props}>
    <circle cx="12" cy="13" r="8" />
    <path d="M12 9v4l2.5 1.5" />
    <path d="M9 2h6" />
  </Glyph>
);

export const IconAnalytics = (props: IconProps) => (
  <Glyph {...props}>
    <path d="M3 3v18h18" />
    <path d="M7 16v-4M12 16V8M17 16v-6" />
  </Glyph>
);

export const IconSparkles = (props: IconProps) => (
  <Glyph {...props}>
    <path d="M12 3.5 13.6 9 19 10.6 13.6 12.2 12 17.6 10.4 12.2 5 10.6 10.4 9z" />
    <path d="M18.5 15.5 19.2 18l2.3.7-2.3.7-.7 2.1-.7-2.1-2.3-.7 2.3-.7z" />
  </Glyph>
);

export const IconShield = (props: IconProps) => (
  <Glyph {...props}>
    <path d="M12 3 19 6v5.5c0 4.6-3 7.9-7 9.5-4-1.6-7-4.9-7-9.5V6z" />
    <path d="m9.5 12 1.75 1.75L15 10" />
  </Glyph>
);

export const IconLock = (props: IconProps) => (
  <Glyph {...props}>
    <rect x="4.5" y="10" width="15" height="10" rx="2" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    <path d="M12 14v2.5" />
  </Glyph>
);

export const IconCpu = (props: IconProps) => (
  <Glyph {...props}>
    <rect x="7" y="7" width="10" height="10" rx="2" />
    <path d="M10 3v2M14 3v2M10 19v2M14 19v2M3 10h2M3 14h2M19 10h2M19 14h2" />
  </Glyph>
);

export const IconPattern = (props: IconProps) => (
  <Glyph {...props}>
    <path d="M4 17 9 11l4 3 7-8" />
    <path d="M16 6h4v4" />
  </Glyph>
);

export const IconApproval = (props: IconProps) => (
  <Glyph {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8.5 12 2.5 2.5 4.5-5" />
  </Glyph>
);

export const IconDevice = (props: IconProps) => (
  <Glyph {...props}>
    <rect x="6" y="3" width="12" height="18" rx="2.5" />
    <path d="M11 18h2" />
  </Glyph>
);

export const IconCloud = (props: IconProps) => (
  <Glyph {...props}>
    <path d="M7.5 18a4 4 0 0 1-.5-7.97 5.5 5.5 0 0 1 10.74 1.32A3.5 3.5 0 0 1 17 18z" />
    <path d="M12 11v5m0 0-2-2m2 2 2-2" />
  </Glyph>
);

export const IconArrowRight = (props: IconProps) => (
  <Glyph {...props}>
    <path d="M5 12h14" />
    <path d="m13 6 6 6-6 6" />
  </Glyph>
);

export const IconCheck = (props: IconProps) => (
  <Glyph {...props}>
    <path d="m5 12.5 4.5 4.5L19 7" />
  </Glyph>
);

export const IconMenu = (props: IconProps) => (
  <Glyph {...props}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Glyph>
);

export const IconClose = (props: IconProps) => (
  <Glyph {...props}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Glyph>
);

export const IconNotes = (props: IconProps) => (
  <Glyph {...props}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5M9 13h6M9 17h4" />
  </Glyph>
);

export const IconTaskBox = (props: IconProps) => (
  <Glyph {...props}>
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <path d="m8.5 12 2.2 2.2L15.5 9.5" />
  </Glyph>
);

export const IconSpreadsheet = (props: IconProps) => (
  <Glyph {...props}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <path d="M3.5 9.5h17M9.5 9.5v10" />
  </Glyph>
);

export const IconBell = (props: IconProps) => (
  <Glyph {...props}>
    <path d="M6 16.5h12l-1.5-2.2V10a4.5 4.5 0 0 0-9 0v4.3z" />
    <path d="M10.2 19a2 2 0 0 0 3.6 0" />
  </Glyph>
);

export const IconGithub = (props: IconProps) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
    <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.1-1.47-1.1-1.47-.9-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.89 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.94.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2z" />
  </svg>
);
