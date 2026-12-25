import type { Activity, ParticipantField } from "@/types/domain";
import { DEFAULT_FIELD_PLACEMENT } from "@/lib/field-placement";

/** Schema-only defaults; placement is seeded when the first design is uploaded. */
export const DEFAULT_PARTICIPANT_FIELDS: ParticipantField[] = [
  {
    key: "name",
    label: "Name",
    required: true,
    onCertificate: true
  }
];

export const RESERVED_SLUGS = new Set([
  "admin",
  "api",
  "playbook",
  "privacy",
  "terms",
  "assets",
  "public",
  "llms.txt",
  "robots.txt",
  "sitemap.xml",
  "favicon.ico",
  "manifest.json"
]);

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug.trim().toLowerCase());
}

/** Matches `slugify()` output: lowercase letters, digits, single hyphens, max 64. */
export const ACTIVITY_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Probe names that look like activity slugs, so the format check alone
 * would still send them through the activity page.
 */
export const SCANNER_SLUGS = new Set([
  "env",
  "git-credentials",
  "wp-admin",
  "wp-login",
  "phpmyadmin",
  "xmlrpc",
  "administrator",
  "cgi-bin"
]);

/** Root files that are real routes, not activity slugs. */
export const PUBLIC_ROOT_FILES = new Set([
  "llms.txt",
  "robots.txt",
  "sitemap.xml",
  "favicon.ico",
  "favicon.webp",
  "manifest.json"
]);

export function isActivitySlugFormat(slug: string): boolean {
  const value = slug.trim();
  return value.length > 0 && value.length <= 64 && ACTIVITY_SLUG_PATTERN.test(value);
}

export function isScannerSlug(slug: string): boolean {
  return SCANNER_SLUGS.has(slug.trim().toLowerCase());
}

/** True when `/[slug]` may look up RTDB for this name. */
export function shouldLookupActivitySlug(slug: string): boolean {
  const value = slug.trim();
  return isActivitySlugFormat(value) && !isReservedSlug(value) && !isScannerSlug(value);
}

function decodePathSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/**
 * Probe URLs that should 404 in middleware, before the Next server render.
 * Multi-segment app routes such as `/admin/...` and `/api/...` stay allowed.
 */
export function shouldRejectPublicPath(pathname: string): boolean {
  const trimmed = pathname.replace(/\/+$/, "") || "/";
  if (trimmed === "/") return false;

  const segments = trimmed.split("/").filter(Boolean);
  if (segments.length === 0) return false;

  const first = decodePathSegment(segments[0]);
  if (first === null) return true;

  const firstLower = first.toLowerCase();
  if (PUBLIC_ROOT_FILES.has(firstLower) || PUBLIC_ROOT_FILES.has(first)) {
    return segments.length > 1;
  }
  if (firstLower === "admin" || firstLower === "api" || firstLower === "assets" || firstLower === "_next") {
    return false;
  }
  if (isReservedSlug(firstLower) && segments.length === 1) {
    return false;
  }

  if (segments.length === 1) {
    return !shouldLookupActivitySlug(first);
  }

  // Nested paths under a probe or file-like first segment, e.g. `/.env/foo`.
  return !shouldLookupActivitySlug(first);
}

export function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function createActivityDefaults(input: {
  slug: string;
  title: string;
  description: string;
  date?: string;
  host?: string;
  showHost?: boolean;
  showRecipientsCount?: boolean;
}): Activity {
  const activity: Activity = {
    slug: input.slug,
    title: input.title,
    description: input.description,
    status: "draft",
    showHost: Boolean(input.showHost),
    showRecipientsCount: Boolean(input.showRecipientsCount),
    templates: {},
    defaultTemplateKey: "",
    participantFields: DEFAULT_PARTICIPANT_FIELDS,
    participantsCount: 0,
    certificatesCount: 0
  };

  if (input.host?.trim()) {
    activity.host = input.host.trim();
  }
  
  if (input.date) {
    activity.date = input.date;
  }
  
  return activity;
}

export { DEFAULT_FIELD_PLACEMENT };
