import { createRoot } from "react-dom/client";
import MonitorWorkspace from "./monitor-workspace";
import { LocaleProvider } from "./locale-provider";
import { AppErrorBoundary } from "./app-error-boundary";
import "../styles/globals.css";
import "../styles/typography.css";
import "../styles/accessibility.css";
import "../styles/editorial.css";

// The public workspace has one language. Keep both translations covered by the isolated test build.
const locale = import.meta.env.MODE === "fixtures" && !location.pathname.endsWith("/en/") ? "zh" : "en";
document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
document.title = "Imaging Folio — Advanced workspace";
createRoot(document.getElementById("root")!).render(
  <LocaleProvider locale={locale}>
    <AppErrorBoundary>
      <MonitorWorkspace />
    </AppErrorBoundary>
  </LocaleProvider>,
);
