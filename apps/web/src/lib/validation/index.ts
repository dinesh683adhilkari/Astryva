import { z } from "zod";

import { ServiceError } from "@/lib/errors";

/**
 * Input schemas. They mirror (and are stricter than) the database CHECK constraints in
 * supabase/migrations, so invalid input is rejected with a clear message before any query.
 */

export const Id = z.uuid({ message: "Invalid id" });

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const TimeZone = z.string().min(1).max(64).refine(isValidTimeZone, "Unknown IANA timezone");
const IsoDate = z.iso.date();
const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);

/** Engine-supported range (DE440s), and not in the future. */
const BirthDate = IsoDate.refine((d) => d >= "1850-01-01" && d <= "2149-12-31", "Birth date must be between 1850 and 2149").refine(
  (d) => d <= new Date().toISOString().slice(0, 10),
  "Birth date cannot be in the future",
);
const BirthTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, "Time must be HH:MM or HH:MM:SS (24-hour)");

const BirthProfileFields = z.object({
  profileName: trimmed(1, 60),
  fullName: trimmed(1, 120).nullish(),
  relationship: z.enum(["self", "partner", "family", "friend", "other"]),
  birthDate: BirthDate,
  birthTime: BirthTime.nullable(),
  birthTimeAccuracy: z.enum(["exact", "approximate", "unknown"]),
  birthTimeFold: z.union([z.literal(0), z.literal(1)]).nullish(),
  birthTimezone: TimeZone,
  birthPlace: trimmed(1, 200),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  placeId: trimmed(1, 200).nullish(),
});

const timeMatchesAccuracy = (v: { birthTime?: string | null; birthTimeAccuracy?: string }) =>
  v.birthTime === undefined ||
  v.birthTimeAccuracy === undefined ||
  (v.birthTime === null) === (v.birthTimeAccuracy === "unknown");
const timeAccuracyMessage = {
  message: "Provide a birth time unless accuracy is 'unknown' (and omit it when unknown)",
  path: ["birthTime"],
};

// Defaults belong to creation only: in Zod 4, .partial() keeps defaults, which would make a
// patch silently reset omitted fields. Patches therefore derive from the default-free fields.
export const BirthProfileInput = BirthProfileFields.extend({
  relationship: BirthProfileFields.shape.relationship.default("self"),
}).refine(timeMatchesAccuracy, timeAccuracyMessage);
export type BirthProfileInput = z.infer<typeof BirthProfileInput>;

/** Partial update; time and accuracy must be changed together. */
export const BirthProfilePatch = BirthProfileFields.partial()
  .refine((v) => (v.birthTime === undefined) === (v.birthTimeAccuracy === undefined), {
    message: "Update birthTime and birthTimeAccuracy together",
    path: ["birthTimeAccuracy"],
  })
  .refine(timeMatchesAccuracy, timeAccuracyMessage)
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type BirthProfilePatch = z.infer<typeof BirthProfilePatch>;

export const UserProfilePatch = z
  .object({
    fullName: trimmed(1, 120).nullable(),
    username: z.string().regex(/^[a-z0-9_]{3,30}$/, "3–30 lowercase letters, digits or underscores").nullable(),
    avatarUrl: z.url({ protocol: /^https$/ }).max(2048).nullable(),
    dateOfBirth: IsoDate.refine((d) => d >= "1900-01-01" && d <= new Date().toISOString().slice(0, 10)).nullable(),
    gender: z.enum(["female", "male", "non_binary", "other", "prefer_not_to_say"]).nullable(),
    country: z.string().regex(/^[A-Z]{2}$/, "ISO 3166-1 alpha-2 country code").nullable(),
    timezone: TimeZone.nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type UserProfilePatch = z.infer<typeof UserProfilePatch>;

export const UserPreferencesPatch = z
  .object({
    preferredLanguage: z.enum(["en", "ne", "hi"]),
    preferredAstrologySystem: z.enum(["vedic"]),
    preferredChartStyle: z.enum(["north_indian", "south_indian", "east_indian"]),
    notificationPreferences: z.record(z.string().max(50), z.boolean()).refine((o) => Object.keys(o).length <= 50),
    themePreference: z.enum(["dark", "light", "system"]),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type UserPreferencesPatch = z.infer<typeof UserPreferencesPatch>;

export const ConversationType = z.enum([
  "general", "birth_chart", "career", "relationship", "dasha", "transit", "compatibility", "horoscope",
]);

export const ConversationTitle = trimmed(1, 200);

export const NewConversationInput = z.object({
  title: ConversationTitle.default("New conversation"),
  conversationType: ConversationType.default("general"),
  birthProfileId: Id.nullish(),
});
export type NewConversationInput = z.input<typeof NewConversationInput>;

export const MessageContent = z.string().trim().min(1, "Message is empty").max(32000, "Message is too long");

export const ChartSettingsInput = z
  .object({
    ayanamsa: z.enum(["lahiri"]).default("lahiri"),
    node_type: z.enum(["mean", "true"]).default("mean"),
    house_system: z.enum(["whole_sign", "equal"]).default("whole_sign"),
  })
  .default({ ayanamsa: "lahiri", node_type: "mean", house_system: "whole_sign" });
export type ChartSettings = z.infer<typeof ChartSettingsInput>;

/** Parse or throw a ServiceError('validation') carrying field-level issues. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ServiceError(
      "validation",
      "Invalid input",
      result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    );
  }
  return result.data;
}
