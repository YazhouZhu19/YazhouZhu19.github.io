import { verifiedJson } from "../lib/folio-client";
import type { Atlas } from "./model";

type Pointer = { atlasSha256?: string; folioEditionSha256: string };
type Edition = { asOf: string; generatedAt: string; counts: { papers: number } };
export type Publication = { data: Atlas; digest?: string };
export type Sync = { status: "Offline" | "Checking" | "Synced" | "Snapshot" | "Retry"; refresh: () => void };
const digest = /^[a-f0-9]{64}$/;
const strings = (a: string[]) => Array.isArray(a) && a.every((s) => typeof s === "string");
export function validate(data: Atlas) {
  if (
    data.schema !== "folio-atlas-v1" ||
    !digest.test(data.folioEditionSha256 ?? "") ||
    !Number.isFinite(Date.parse(data.generatedAt)) ||
    !Number.isFinite(Date.parse(data.asOf)) ||
    !Number.isInteger(data.total) ||
    !data.papers.length ||
    data.papers.length > data.total ||
    new Set(data.papers.map((p) => p.id)).size !== data.papers.length ||
    !data.cities.every(
      (c) =>
        c.name &&
        c.country &&
        Number.isFinite(c.lat) &&
        Number.isFinite(c.lon) &&
        Math.abs(c.lat) <= 90 &&
        Math.abs(c.lon) <= 180,
    ) ||
    !data.institutions.every((o) => o.name && Number.isInteger(o.city) && data.cities[o.city]) ||
    !data.papers.every(
      (p) =>
        p.id &&
        p.title &&
        p.date <= data.asOf &&
        Number.isFinite(Date.parse(p.date)) &&
        strings(p.directions) &&
        new URL(p.url).protocol === "https:" &&
        p.groups.length &&
        p.groups.every(
          (g) =>
            Number.isInteger(g.institution) &&
            data.institutions[g.institution] &&
            strings(g.authors) &&
            g.authors.length,
        ),
    )
  )
    throw new Error("Invalid Atlas publication");
  return data;
}
export async function latest(base: string, current?: Publication): Promise<Publication> {
  const pointer = await verifiedJson<Pointer>(base + "deployment.json?atlas=" + Date.now());
  const { atlasSha256: hash, folioEditionSha256: folio } = pointer;
  if (!hash || !digest.test(hash) || !digest.test(folio)) throw new Error("Atlas index unavailable");
  if (current?.digest === hash && current.data.folioEditionSha256 === folio) return current;
  const [data, edition] = await Promise.all([
    verifiedJson<Atlas>(base + "data/atlas-index.json", hash),
    verifiedJson<Edition>(base + "data/folio-edition.json", folio),
  ]);
  if (
    data.folioEditionSha256 !== folio ||
    data.asOf !== edition.asOf ||
    data.generatedAt !== edition.generatedAt ||
    data.total !== edition.counts.papers
  )
    throw new Error("Atlas does not match Folio");
  if (
    current &&
    (current.data.asOf > data.asOf || Date.parse(current.data.generatedAt) > Date.parse(data.generatedAt))
  )
    throw new Error("Older Atlas publication");
  return { data: validate(data), digest: hash };
}
