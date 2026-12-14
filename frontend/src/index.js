import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App";

// Capture PWA install prompt early so Settings -> About can trigger it anytime
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  window.__auroraInstallPrompt = event;
});

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Register Service Worker only in production; in dev, clear stale SW caches so Webpack HMR never hits ChunkLoadError
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    if (process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch((err) => {
        console.warn("Aurora Service Worker registration skipped:", err);
      });
    } else {
      navigator.serviceWorker.getRegistrations().then((registrations) => {
        registrations.forEach((reg) => reg.unregister());
      });
      if ("caches" in window) {
        caches.keys().then((keys) => {
          keys
            .filter((k) => k.startsWith("aurora-messenger"))
            .forEach((k) => caches.delete(k));
        });
      }
    }
  });
}
