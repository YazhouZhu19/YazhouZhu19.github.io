export function webDataUrl(value = process.env.VITE_MONITOR_DATA_BASE_URL) {
  const base = new URL(value || "https://yazhouzhu19.github.io/imaging-folio-data/");
  const local = base.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname);
  if ((!local && base.protocol !== "https:") || base.username || base.password || base.search || base.hash)
    throw new Error("Expected a public HTTPS data directory or local preview URL");
  if (!base.pathname.endsWith("/")) base.pathname += "/";
  return base.href;
}
