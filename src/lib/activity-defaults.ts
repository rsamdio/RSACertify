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
