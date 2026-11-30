
  import { createRoot } from "react-dom/client";
  import App from "./app/App.tsx";
  import { ConsentAwareTracking, CookieConsentProvider } from "./app/CookieConsent";
  import "./styles/index.css";

  createRoot(document.getElementById("root")!).render(
    <CookieConsentProvider>
      <App />
      <ConsentAwareTracking />
    </CookieConsentProvider>
  );
  