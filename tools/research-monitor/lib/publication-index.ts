import { loadEdition, verifiedJson } from "./folio-client";
import { validPublicationIndex, type PublicationIndex } from "./integrity";

type Report = {
  schemaVersion: number;
  checked: string;
  collectedAt: string;
  threshold: number;
  screeningFindings: NonNullable<PublicationIndex["screening"]>["findings"];
};
type Result = PublicationIndex & { supplementUnavailable?: boolean };

// Keep the dated notice index usable even if the deeper evidence cannot be
// loaded in time. Fetch the larger report only on an explicit comparison.
export async function loadPublicationIndex(asOf?: string): Promise<Result | undefined> {
  let timer: number | undefined;
  const timeout = new Promise<undefined>((resolve) => {
    timer = window.setTimeout(resolve, 4000);
  });
  let fallback: Result | undefined;
  try {
    const client = await Promise.race([loadEdition(), timeout]);
    if (!client) return;
    const { publicationIndex: index, integrityReportSha256: digest, archive } = client.edition;
    if (!validPublicationIndex(index)) return;
    const audit = index.screening;
    if (!audit || digest === undefined || (asOf && (index.checked > asOf || audit.checked > asOf)))
      return index;
    fallback = { ...index, supplementUnavailable: true };
    if (!digest) return fallback;
    const report = await Promise.race([verifiedJson<Report>(client.reportUrl, digest), timeout]);
    if (
      report?.schemaVersion !== 1 ||
      report.checked !== audit.checked ||
      report.collectedAt !== archive.collectedAt ||
      report.threshold !== audit.threshold
    )
      return fallback;
    // Replace the short preview. Report records also contain abstract cues
    // recomputed locally by the worker and must never be appended as findings.
    const complete = { ...index, screening: { ...audit, findings: report.screeningFindings } };
    return validPublicationIndex(complete) ? complete : fallback;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
