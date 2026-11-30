import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  CONSENT_COOKIE_NAME, CONSENT_MAX_AGE_SECONDS, CONSENT_POLICY_VERSION,
  createConsentPreferences, isAdvertisingAllowed, isAnalyticsAllowed,
  parseConsentCookie, serializeConsentCookie,
  resolveConsentJurisdiction,
} from "../src/services/consent";
import { ADSENSE_SCRIPT_ID, ADSENSE_SCRIPT_URL, syncAdSenseScript } from "../src/services/tracking";

const fixedNow = new Date("2026-11-27T07:00:00.000Z");
const fixedNowMs = fixedNow.getTime();

test("tracking entry points are guarded and AdSense is absent from static HTML", async () => {
  const [indexHtml, mainEntry, consentComponent, appSource] = await Promise.all([
    readFile("index.html", "utf8"),
    readFile("src/main.tsx", "utf8"),
    readFile("src/app/CookieConsent.tsx", "utf8"),
    readFile("src/app/App.tsx", "utf8"),
  ]);

  assert.doesNotMatch(indexHtml, /googlesyndication|adsbygoogle/i);
  assert.match(mainEntry, /<CookieConsentProvider>[\s\S]*<ConsentAwareTracking \/>[\s\S]*<\/CookieConsentProvider>/);
  assert.match(consentComponent, /return analyticsAllowed \? <Analytics \/> : null;/);
  assert.doesNotMatch(appSource, /newssa_cookie_consent/);
});

function cookieFor(value: unknown): string {
  return `${CONSENT_COOKIE_NAME}=${encodeURIComponent(JSON.stringify(value))}`;
}

test("missing and malformed consent cookies never grant optional tracking", () => {
  assert.equal(parseConsentCookie("", fixedNowMs), null);
  assert.equal(parseConsentCookie("newssa_consent=%E0%A4%A", fixedNowMs), null);
  assert.equal(parseConsentCookie(cookieFor({ analytics: true, advertising: true }), fixedNowMs), null);
  assert.equal(isAnalyticsAllowed(null), false);
  assert.equal(isAdvertisingAllowed(null), false);
});

test("valid consent is versioned, persists across reloads, and validates every category", () => {
  const consent = createConsentPreferences({ analytics: true, advertising: false }, fixedNow);
  const cookie = serializeConsentCookie(consent, true);
  const firstRead = parseConsentCookie(cookie, fixedNowMs);
  const reloadRead = parseConsentCookie(cookie, fixedNowMs);

  assert.deepEqual(firstRead, consent);
  assert.deepEqual(reloadRead, consent);
  assert.equal(consent.necessary, true);
  assert.equal(consent.consentVersion, CONSENT_POLICY_VERSION);
  assert.equal(isAnalyticsAllowed(firstRead), true);
  assert.equal(isAdvertisingAllowed(firstRead), false);
  assert.match(cookie, /; Max-Age=15552000; Path=\/; SameSite=Lax; Secure$/);
  assert.doesNotMatch(serializeConsentCookie(consent, false), /; Secure(?:;|$)/);
});

test("expired, future-dated, and changed-version consent requires a new decision", () => {
  const expired = createConsentPreferences(
    { analytics: true, advertising: true },
    new Date(fixedNowMs - CONSENT_MAX_AGE_SECONDS * 1000),
  );
  const future = createConsentPreferences(
    { analytics: true, advertising: true },
    new Date(fixedNowMs + 10 * 60 * 1000),
  );
  const changedVersion = {
    ...createConsentPreferences({ analytics: true, advertising: true }, fixedNow),
    consentVersion: "0.9",
  };

  assert.equal(parseConsentCookie(cookieFor(expired), fixedNowMs), null);
  assert.equal(parseConsentCookie(cookieFor(future), fixedNowMs), null);
  assert.equal(parseConsentCookie(cookieFor(changedVersion), fixedNowMs), null);
});

test("accept, reject, and custom preferences persist only explicit optional choices", () => {
  const accepted = createConsentPreferences({ analytics: true, advertising: true }, fixedNow);
  const rejected = createConsentPreferences({ analytics: false, advertising: false }, fixedNow);
  const analyticsOnly = createConsentPreferences({ analytics: true, advertising: false }, fixedNow);
  const advertisingOnly = createConsentPreferences({ analytics: false, advertising: true }, fixedNow);

  assert.deepEqual([accepted.necessary, accepted.analytics, accepted.advertising], [true, true, true]);
  assert.deepEqual([rejected.necessary, rejected.analytics, rejected.advertising], [true, false, false]);
  assert.deepEqual([analyticsOnly.necessary, analyticsOnly.analytics, analyticsOnly.advertising], [true, true, false]);
  assert.deepEqual([advertisingOnly.necessary, advertisingOnly.analytics, advertisingOnly.advertising], [true, false, true]);
  assert.equal(isAnalyticsAllowed(rejected), false);
  assert.equal(isAdvertisingAllowed(rejected), false);
});

test("regional profiles apply EU and South African rules with conservative unknown fallback", () => {
  const eu = resolveConsentJurisdiction("DE");
  const southAfrica = resolveConsentJurisdiction("ZA");
  const unknown = resolveConsentJurisdiction();

  assert.equal(eu.jurisdiction, "EU");
  assert.equal(eu.requirePriorConsent, true);
  assert.equal(southAfrica.jurisdiction, "ZA");
  assert.equal(southAfrica.requirePriorConsent, true);
  assert.equal(unknown.jurisdiction, "UNKNOWN");
  assert.equal(unknown.requirePriorConsent, true);
});

test("AdSense is not injected before consent, is deduplicated, and is removed on withdrawal", () => {
  interface MockScript {
    id: string;
    src: string;
    async: boolean;
    crossOrigin: string | null;
    dataset: Record<string, string>;
    remove: () => void;
  }

  const scripts: MockScript[] = [];
  const documentRef = {
    getElementById(id: string) {
      return scripts.find(script => script.id === id) ?? null;
    },
    createElement(tagName: string) {
      assert.equal(tagName, "script");
      const script: MockScript = {
        id: "",
        src: "",
        async: false,
        crossOrigin: null,
        dataset: {},
        remove() {
          const index = scripts.indexOf(script);
          if (index >= 0) scripts.splice(index, 1);
        },
      };
      return script;
    },
    head: {
      appendChild(script: MockScript) {
        scripts.push(script);
        return script;
      },
    },
  } as unknown as Document;

  syncAdSenseScript(false, documentRef);
  assert.equal(scripts.length, 0);

  syncAdSenseScript(true, documentRef);
  syncAdSenseScript(true, documentRef);
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].id, ADSENSE_SCRIPT_ID);
  assert.equal(scripts[0].src, ADSENSE_SCRIPT_URL);
  assert.equal(scripts[0].dataset.consentCategory, "advertising");

  syncAdSenseScript(false, documentRef);
  assert.equal(scripts.length, 0);
});
