// Preserve old shared links whenever the simpler Folio view cannot restore their state.
const folioRoute =
  /^#\/(?:overview|papers(?:\/(?:overview|library))?|open|github|news|analysis(?:\/(?:main|review|time|prior)(?:\/\d+)?)?|outlook|authors|saved)?$/;

export function isAdvancedWorkspace(url: URL) {
  if (url.searchParams.get("workspace") === "advanced") return true;
  const { hash } = url;
  if (!hash || hash === "#main") return false;
  return !folioRoute.test(hash.replace(/\?$/, ""));
}
