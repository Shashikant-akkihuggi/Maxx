import type { SVGProps } from "react";

import type { WorkspaceModuleId } from "@/workspace/types/workspace.types";

type IconProps = SVGProps<SVGSVGElement>;

export function WorkspaceModuleIcon({
  moduleId,
  className = "h-4 w-4",
}: {
  moduleId: WorkspaceModuleId;
  className?: string;
}) {
  const props: IconProps = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
    className,
  };

  switch (moduleId) {
    case "dashboard":
      return (
        <svg {...props}>
          <rect x="3" y="3" width="8" height="8" rx="1.5" />
          <rect x="13" y="3" width="8" height="5" rx="1.5" />
          <rect x="13" y="10" width="8" height="11" rx="1.5" />
          <rect x="3" y="13" width="8" height="8" rx="1.5" />
        </svg>
      );
    case "tasks":
      return (
        <svg {...props}>
          <path d="M4 6 5.5 7.5 8 5" />
          <path d="M4 12 5.5 13.5 8 11" />
          <path d="M4 18 5.5 19.5 8 17" />
          <path d="M11 6h9M11 12h9M11 18h9" />
        </svg>
      );
    case "goals":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="5" />
          <circle cx="12" cy="12" r="1.2" />
        </svg>
      );
    case "habits":
      return (
        <svg {...props}>
          <path d="m17 2 4 4-4 4" />
          <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
          <path d="m7 22-4-4 4-4" />
          <path d="M21 13v1a4 4 0 0 1-4 4H3" />
        </svg>
      );
    case "focus":
      return (
        <svg {...props}>
          <circle cx="12" cy="13" r="8" />
          <path d="M12 9v4l2.5 1.5" />
          <path d="M9 2h6" />
        </svg>
      );
    case "calendar":
      return (
        <svg {...props}>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      );
    case "analytics":
      return (
        <svg {...props}>
          <path d="M3 3v18h18" />
          <path d="M7 16v-4M12 16V8M17 16v-6" />
        </svg>
      );
    case "ai-coach":
      return (
        <svg {...props}>
          <path d="M12 3.5 13.6 9 19 10.6 13.6 12.2 12 17.6 10.4 12.2 5 10.6 10.4 9z" />
          <path d="M18.5 15.5 19.2 18l2.3.7-2.3.7-.7 2.1-.7-2.1-2.3-.7 2.3-.7z" />
        </svg>
      );
    case "advanced-ai":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="2.2" />
          <circle cx="5" cy="6" r="1.5" />
          <circle cx="19" cy="6" r="1.5" />
          <circle cx="5" cy="18" r="1.5" />
          <circle cx="19" cy="18" r="1.5" />
          <path d="M6.3 7.2 10.3 10.6M17.7 7.2 13.7 10.6M6.3 16.8 10.3 13.4M17.7 16.8 13.7 13.4" />
        </svg>
      );
  }
}

