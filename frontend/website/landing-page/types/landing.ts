/** Shared types for the public landing page. */

export interface NavLink {
  /** Section id (without the leading '#'). */
  id: string;
  label: string;
  href: string;
}

export interface FooterColumn {
  title: string;
  links: NavLink[];
}

export type FeatureKind = "tasks" | "goals" | "habits" | "focus" | "analytics";

export interface FeatureItem {
  kind: FeatureKind;
  eyebrow: string;
  title: string;
  description: string;
  points: string[];
}

export interface SiteConfig {
  name: string;
  /** Repository URL — the footer link renders only when this is set. */
  githubUrl?: string;
  /** Documentation URL — links render only when this is set. */
  docsUrl?: string;
}

export interface TeamMemberPage {
  pageNumber: number;
  id: string;
  name: string;
  role: string;
  photoSrc: string;
  photoAlt: string;
  /** Fine-tuned CSS object-position so each original portrait stays centered cleanly. */
  objectPosition: string;
  chapterTitle: string;
  folioNote: string;
  contributions: readonly string[];
}
