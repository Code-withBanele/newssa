export const ADSENSE_SCRIPT_ID = "newssa-adsense-script";
export const ADSENSE_SCRIPT_URL = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1763033663267954";

export function syncAdSenseScript(allowed: boolean, documentRef: Document = document): void {
  const existingScript = documentRef.getElementById(ADSENSE_SCRIPT_ID);
  if (!allowed) {
    existingScript?.remove();
    return;
  }
  if (existingScript) return;

  const script = documentRef.createElement("script");
  script.id = ADSENSE_SCRIPT_ID;
  script.dataset.consentCategory = "advertising";
  script.src = ADSENSE_SCRIPT_URL;
  script.async = true;
  script.crossOrigin = "anonymous";
  documentRef.head.appendChild(script);
}
