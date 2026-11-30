import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type KeyboardEvent, type ReactNode,
} from "react";
import { Analytics } from "@vercel/analytics/react";
import {
  createConsentPreferences, isAdvertisingAllowed, isAnalyticsAllowed,
  parseConsentCookie, serializeConsentCookie,
  type ConsentChoices, type ConsentPreferences,
} from "../services/consent";
import { syncAdSenseScript } from "../services/tracking";

interface ConsentContextValue {
  consent: ConsentPreferences | null;
  hasDecision: boolean;
  showBanner: boolean;
  preferencesOpen: boolean;
  analyticsAllowed: boolean;
  advertisingAllowed: boolean;
  acceptAll: () => void;
  rejectNonEssential: () => void;
  updatePreferences: (choices: ConsentChoices) => void;
  withdrawConsent: () => void;
  openPreferences: () => void;
  closePreferences: () => void;
}

const ConsentContext = createContext<ConsentContextValue | null>(null);

export function CookieConsentProvider({ children }: { children: ReactNode }) {
  const [consent, setConsent] = useState<ConsentPreferences | null>(() =>
    typeof document === "undefined" ? null : parseConsentCookie(document.cookie)
  );
  const [preferencesOpen, setPreferencesOpen] = useState(false);

  const updatePreferences = useCallback((choices: ConsentChoices) => {
    const nextConsent = createConsentPreferences(choices);
    const withdrawsAnalytics = isAnalyticsAllowed(consent) && !nextConsent.analytics;
    const withdrawsAdvertising = isAdvertisingAllowed(consent) && !nextConsent.advertising;

    document.cookie = serializeConsentCookie(nextConsent, window.location.protocol === "https:");
    setConsent(nextConsent);
    setPreferencesOpen(false);

    if (withdrawsAdvertising) syncAdSenseScript(false);
    if (withdrawsAnalytics || withdrawsAdvertising) window.location.reload();
  }, [consent]);

  const acceptAll = useCallback(() => {
    updatePreferences({ analytics: true, advertising: true });
  }, [updatePreferences]);

  const rejectNonEssential = useCallback(() => {
    updatePreferences({ analytics: false, advertising: false });
  }, [updatePreferences]);

  const withdrawConsent = useCallback(() => {
    rejectNonEssential();
  }, [rejectNonEssential]);

  const openPreferences = useCallback(() => setPreferencesOpen(true), []);
  const closePreferences = useCallback(() => setPreferencesOpen(false), []);

  const value = useMemo<ConsentContextValue>(() => ({
    consent,
    hasDecision: consent !== null,
    showBanner: consent === null && !preferencesOpen,
    preferencesOpen,
    analyticsAllowed: isAnalyticsAllowed(consent),
    advertisingAllowed: isAdvertisingAllowed(consent),
    acceptAll,
    rejectNonEssential,
    updatePreferences,
    withdrawConsent,
    openPreferences,
    closePreferences,
  }), [
    consent, preferencesOpen, acceptAll, rejectNonEssential, updatePreferences,
    withdrawConsent, openPreferences, closePreferences,
  ]);

  return <ConsentContext.Provider value={value}>{children}</ConsentContext.Provider>;
}

export function useCookieConsent(): ConsentContextValue {
  const context = useContext(ConsentContext);
  if (!context) throw new Error("useCookieConsent must be used within CookieConsentProvider.");
  return context;
}

export function ConsentAwareTracking() {
  const { analyticsAllowed, advertisingAllowed } = useCookieConsent();

  useEffect(() => {
    syncAdSenseScript(advertisingAllowed);
  }, [advertisingAllowed]);

  return analyticsAllowed ? <Analytics /> : null;
}

export function CookieConsent({ onViewPolicy }: { onViewPolicy: () => void }) {
  const {
    showBanner, preferencesOpen, consent, acceptAll, rejectNonEssential,
    updatePreferences, openPreferences, closePreferences,
  } = useCookieConsent();

  return (
    <>
      {showBanner && (
        <aside
          aria-labelledby="cookie-consent-title"
          className="fixed bottom-4 left-4 right-4 z-[200] max-h-[calc(100vh-2rem)] overflow-y-auto border border-border bg-background p-5 shadow-xl md:left-auto md:max-w-2xl"
          role="region"
        >
          <h2 id="cookie-consent-title" className="font-['IBM_Plex_Serif',serif] text-xl font-bold">
            Your privacy choices
          </h2>
          <p className="mt-2 font-['Inter',sans-serif] text-sm leading-relaxed text-muted-foreground">
            Necessary cookies keep the site working. With your permission, NewsSA also uses analytics and advertising technologies. Optional tracking stays off until you choose. Read our{" "}
            <button type="button" onClick={onViewPolicy} className="text-accent underline underline-offset-2">
              Cookie Policy
            </button>.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <button
              type="button"
              onClick={acceptAll}
              className="min-h-11 border border-primary bg-primary px-4 py-2 font-mono text-[10px] font-bold tracking-widest uppercase text-primary-foreground hover:bg-accent hover:border-accent"
            >
              Accept All
            </button>
            <button
              type="button"
              onClick={rejectNonEssential}
              className="min-h-11 border border-border bg-background px-4 py-2 font-mono text-[10px] font-bold tracking-widest uppercase text-foreground hover:bg-secondary"
            >
              Reject Non-Essential
            </button>
            <button
              type="button"
              onClick={openPreferences}
              className="min-h-11 border border-border px-4 py-2 font-mono text-[10px] font-bold tracking-widest uppercase text-foreground hover:bg-secondary"
            >
              Manage Preferences
            </button>
          </div>
        </aside>
      )}
      <CookiePreferencesDialog
        open={preferencesOpen}
        consent={consent}
        onCancel={closePreferences}
        onSave={updatePreferences}
      />
    </>
  );
}

function CookiePreferencesDialog({
  open,
  consent,
  onCancel,
  onSave,
}: {
  open: boolean;
  consent: ConsentPreferences | null;
  onCancel: () => void;
  onSave: (choices: ConsentChoices) => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [analytics, setAnalytics] = useState(false);
  const [advertising, setAdvertising] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAnalytics(consent?.analytics ?? false);
    setAdvertising(consent?.advertising ?? false);

    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    dialogRef.current?.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    return () => previouslyFocused?.focus();
  }, [open, consent]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
      return;
    }
    if (event.key !== "Tab") return;

    const focusable = [...(dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    ) ?? [])];
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[210] flex items-end justify-center overflow-y-auto bg-black/55 p-3 sm:items-center sm:p-6">
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cookie-preferences-title"
        aria-describedby="cookie-preferences-description"
        onKeyDown={handleKeyDown}
        className="my-auto max-h-[calc(100vh-1.5rem)] w-full max-w-xl overflow-y-auto border border-border bg-background p-5 shadow-2xl sm:p-7"
      >
        <h2 id="cookie-preferences-title" className="font-['IBM_Plex_Serif',serif] text-2xl font-bold">
          Cookie preferences
        </h2>
        <p id="cookie-preferences-description" className="mt-2 font-['Inter',sans-serif] text-sm leading-relaxed text-muted-foreground">
          Choose which optional technologies NewsSA may use. Necessary cookies are always active. You can change or withdraw these choices at any time using Cookie Settings in the footer.
        </p>

        <div className="mt-5 space-y-3">
          <label className="flex items-start gap-3 border border-border p-4">
            <input type="checkbox" checked disabled className="mt-1 h-4 w-4 accent-primary" />
            <span>
              <span className="block font-semibold text-foreground">Necessary — always active</span>
              <span className="mt-1 block font-['Inter',sans-serif] text-sm leading-relaxed text-muted-foreground">
                Required for core site functions, security and keeping your consent choice. This includes account session functionality.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 border border-border p-4">
            <input
              type="checkbox"
              checked={analytics}
              onChange={event => setAnalytics(event.target.checked)}
              aria-describedby="analytics-description"
              data-initial-focus
              className="mt-1 h-4 w-4 accent-primary"
            />
            <span>
              <span className="block font-semibold text-foreground">Analytics</span>
              <span id="analytics-description" className="mt-1 block font-['Inter',sans-serif] text-sm leading-relaxed text-muted-foreground">
                Allows Vercel Web Analytics to measure website usage. It is not loaded until you enable this category.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 border border-border p-4">
            <input
              type="checkbox"
              checked={advertising}
              onChange={event => setAdvertising(event.target.checked)}
              aria-describedby="advertising-description"
              className="mt-1 h-4 w-4 accent-primary"
            />
            <span>
              <span className="block font-semibold text-foreground">Advertising</span>
              <span id="advertising-description" className="mt-1 block font-['Inter',sans-serif] text-sm leading-relaxed text-muted-foreground">
                Allows Google AdSense and related advertising technologies. They are not loaded until you enable this category.
              </span>
            </span>
          </label>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 border border-border px-4 py-2 font-mono text-[10px] font-bold tracking-widest uppercase text-foreground hover:bg-secondary"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave({ analytics, advertising })}
            className="min-h-11 border border-primary bg-primary px-4 py-2 font-mono text-[10px] font-bold tracking-widest uppercase text-primary-foreground hover:bg-accent hover:border-accent"
          >
            Save Preferences
          </button>
        </div>
      </section>
    </div>
  );
}
