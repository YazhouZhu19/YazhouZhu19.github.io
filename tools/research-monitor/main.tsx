import { isAdvancedWorkspace } from "./lib/workspace-entry";

const url = new URL(window.location.href);
const advanced = isAdvancedWorkspace(url);
const root = document.getElementById("root")!;
// Keep the two imports in separate branches. Vite otherwise merges a ternary's
// preload calls and can load Folio's styles for the React workspace.
if (advanced) {
  // Keep the selected workspace on refresh after the legacy router changes filters.
  if (url.searchParams.get("workspace") !== "advanced") {
    url.searchParams.set("workspace", "advanced");
    history.replaceState(history.state, "", url);
  }
  root.replaceChildren();
  void import("./components/advanced").catch(showStartupError);
} else {
  // A skip link should move focus without replacing the active research route.
  if (url.hash === "#main" || url.hash.endsWith("?")) {
    url.hash = url.hash === "#main" ? "#/" : url.hash.slice(0, -1);
    history.replaceState(history.state, "", url);
  }
  root.querySelector(".skip")?.addEventListener("click", (event) => {
    event.preventDefault();
    document.getElementById("main")?.focus();
  });
  // Pasting an old shared link into an open Folio tab can change only the hash.
  window.addEventListener("hashchange", () => {
    const next = new URL(location.href);
    if (!isAdvancedWorkspace(next)) return;
    next.searchParams.set("workspace", "advanced");
    location.replace(next);
  });
  void import("./components/folio.js").catch(showStartupError);
}

function showStartupError(error: unknown) {
  console.error("Imaging Folio failed to start", error);
  const message = document.createElement("p");
  message.setAttribute("role", "alert");
  message.textContent = "Imaging Folio could not load. Check your connection and ";
  const retry = document.createElement("button");
  retry.addEventListener("click", () => location.reload());
  retry.textContent = "try again";
  message.append(retry, ".");
  root.replaceChildren(message);
}
