import { ContextMenuProvider } from "./components/ui/contextmenu";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { LicenseGate, LicenseReminder } from "./components/shell/LicenseGate";
import { CrashGuard } from "./components/shell/CrashGuard";
import { I18nProvider } from "./lib/i18n";
import { ThemeProvider } from "./lib/theme";
import { applyPerf } from "./lib/perf";
import { armSound } from "./lib/sound";

// Lite mode on weak machines, before the first paint (splash included).
applyPerf();
// Unlock interface sounds on the first click or keypress.
armSound();

// Apply the saved accent before the first paint (no colour flash).
try {
  const a = localStorage.getItem("uniomr.accent");
  if (a && a !== "green") document.documentElement.setAttribute("data-accent", a);
} catch {
  /* storage unavailable */
}
import { ToastProvider } from "./components/ui/toast";
import { ConfirmProvider } from "./components/ui/confirm";
import { JobProvider } from "./lib/job";
import { CelebrateProvider } from "./components/ui/celebrate";

// Splash: covers the moment before the first screen has rendered and the fonts
// are in, then goes. It never holds back a screen that is ready: the short
// minimum only avoids a flash.
const splashStart = performance.now();
function hideSplash() {
  const el = document.getElementById("splash");
  if (!el) return;
  const wait = Math.max(0, 300 - (performance.now() - splashStart));
  const go = () => { el.classList.add("gone"); setTimeout(() => el.remove(), 200); };
  setTimeout(() => (document.fonts?.ready ?? Promise.resolve()).then(go, go), wait);
}
requestAnimationFrame(() => requestAnimationFrame(hideSplash));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CrashGuard>
    <ThemeProvider>
      <I18nProvider>
        <ToastProvider>
          <ConfirmProvider>
            <CelebrateProvider>
              <JobProvider>
                <ContextMenuProvider>
                  <LicenseGate>
                    <App />
                    <LicenseReminder />
                  </LicenseGate>
                </ContextMenuProvider>
              </JobProvider>
            </CelebrateProvider>
          </ConfirmProvider>
        </ToastProvider>
      </I18nProvider>
    </ThemeProvider>
    </CrashGuard>
  </StrictMode>,
);
