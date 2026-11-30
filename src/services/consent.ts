export const CONSENT_COOKIE_NAME = "newssa_consent";
export const CONSENT_POLICY_VERSION = "1.0";
export const CONSENT_MAX_AGE_SECONDS = 60 * 60 * 24 * 180;
const CONSENT_MAX_AGE_MS = CONSENT_MAX_AGE_SECONDS * 1000;
const FUTURE_TIMESTAMP_TOLERANCE_MS = 5 * 60 * 1000;

export interface ConsentPreferences {
  necessary: true;
  analytics: boolean;
  advertising: boolean;
  consentVersion: string;
  updatedAt: string;
}

export interface ConsentChoices {
  analytics: boolean;
  advertising: boolean;
}

export type ConsentJurisdiction = "ZA" | "EU" | "UNKNOWN";
export type ConsentRegionProfile = {
  jurisdiction: ConsentJurisdiction;
  requirePriorConsent: boolean;
  description: string;
};

const EU_COUNTRY_CODES = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR",
  "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK",
  "SI", "ES", "SE",
]);

export function resolveConsentJurisdiction(countryCode?: string): ConsentRegionProfile {
  const code = countryCode?.trim().toUpperCase();
  if (code === "ZA") {
    return {
      jurisdiction: "ZA",
      requirePriorConsent: true,
      description: "South African transparency and lawful-processing controls; optional tracking remains off until consent.",
    };
  }
  if (code && EU_COUNTRY_CODES.has(code)) {
    return {
      jurisdiction: "EU",
      requirePriorConsent: true,
      description: "EU prior-consent treatment for analytics and advertising.",
    };
  }
  return {
    jurisdiction: "UNKNOWN",
    requirePriorConsent: true,
    description: "Unknown jurisdiction uses the conservative prior-consent fallback.",
  };
}

export function createConsentPreferences(
  choices: ConsentChoices,
  updatedAt = new Date(),
): ConsentPreferences {
  return {
    necessary: true,
    analytics: choices.analytics,
    advertising: choices.advertising,
    consentVersion: CONSENT_POLICY_VERSION,
    updatedAt: updatedAt.toISOString(),
  };
}

export function parseConsentCookie(cookieHeader: string, now = Date.now()): ConsentPreferences | null {
  const cookie = cookieHeader
    .split(";")
    .map(part => part.trim())
    .find(part => part.startsWith(`${CONSENT_COOKIE_NAME}=`));
  if (!cookie) return null;

  const encodedValue = cookie.slice(CONSENT_COOKIE_NAME.length + 1);
  let value: unknown;
  try {
    value = JSON.parse(decodeURIComponent(encodedValue));
  } catch {
    return null;
  }

  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (
    candidate.necessary !== true
    || typeof candidate.analytics !== "boolean"
    || typeof candidate.advertising !== "boolean"
    || candidate.consentVersion !== CONSENT_POLICY_VERSION
    || typeof candidate.updatedAt !== "string"
  ) return null;

  const timestamp = Date.parse(candidate.updatedAt);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== candidate.updatedAt) return null;
  if (timestamp > now + FUTURE_TIMESTAMP_TOLERANCE_MS || now - timestamp >= CONSENT_MAX_AGE_MS) return null;

  return {
    necessary: true,
    analytics: candidate.analytics,
    advertising: candidate.advertising,
    consentVersion: CONSENT_POLICY_VERSION,
    updatedAt: candidate.updatedAt,
  };
}

export function serializeConsentCookie(consent: ConsentPreferences, secure: boolean): string {
  return `${CONSENT_COOKIE_NAME}=${encodeURIComponent(JSON.stringify(consent))}; Max-Age=${CONSENT_MAX_AGE_SECONDS}; Path=/; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function isAnalyticsAllowed(consent: ConsentPreferences | null): boolean {
  return consent?.analytics === true;
}

export function isAdvertisingAllowed(consent: ConsentPreferences | null): boolean {
  return consent?.advertising === true;
}
