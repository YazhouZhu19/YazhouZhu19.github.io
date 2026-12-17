type PaperCredit = {
  id: string;
  groups: readonly { institution: number; authors: readonly string[] }[];
};
type Author = { name: string; papers: string[] };
export type Team = { institution: number; authors: string[]; papers: string[] };

function namedAuthor(name: string) {
  if (
    /@|\b(?:collaborators?|consortium|group|team|committee|investigators?|study|anonymous|et al)\b/i.test(
      name,
    )
  )
    return false;
  if (/^[a-z]{2,}(?: [a-z]{2,})+$/i.test(name) && !/\b[A-Z]{2,3}\b/.test(name)) return true;
  if (/^[\p{Script=Han}\p{Script=Hangul}]{2,8}$/u.test(name)) return true;
  const words = name.match(/\p{L}{2,}/gu) ?? [];
  // A surname and initials alone are too ambiguous to identify a recurring collaborator.
  return (
    words.length >= 2 &&
    (words.every((word) => word === word.toUpperCase()) ||
      words.filter((word) => !/^\p{Lu}{2,3}$/u.test(word)).length >= 2)
  );
}

/**
 * Infer overlapping coauthor groups, not verified labs or identities. Identical
 * names at one institution can still collide, and spelling variants can split.
 * Each seed is the full intersection of two bylines at the same institution.
 * Include only papers signed by every member, never transitive collaborators.
 */
export function inferTeams(papers: readonly PaperCredit[]): Team[] {
  const institutions = new Map<number, { id: string; authors: readonly string[] }[]>();
  for (const { id, groups } of papers) {
    if (!id.trim()) continue;
    for (const { institution, authors } of groups) {
      const bylines = institutions.get(institution);
      if (bylines) bylines.push({ id, authors });
      else institutions.set(institution, [{ id, authors }]);
    }
  }

  const teams: Team[] = [];
  for (const [institution, bylines] of institutions) {
    // Most institutions appear only once. Only construct rosters for those
    // that could possibly have a recurring group, one institution at a time.
    if (bylines.length < 2) continue;
    const roster = new Map<string, Author>();
    for (const { id, authors } of bylines) {
      for (const raw of authors) {
        const name = /^[a-z]+(?: [a-z]+)*$/i.test(raw)
          ? raw
          : raw.normalize("NFC").trim().replace(/\s+/g, " ");
        if (!namedAuthor(name)) continue;
        const key = name.toLowerCase();
        const author = roster.get(key);
        if (!author) roster.set(key, { name, papers: [id] });
        else if (!author.papers.includes(id)) author.papers.push(id);
      }
    }
    // Index pairs of papers per returning author. Large bylines on a single
    // paper contribute nothing, and a repeated byline yields just one group.
    const returning = [...roster.values()].filter((a) => a.papers.length >= 2);
    if (returning.length < 2) continue;
    const pairs = new Map<string, Author[]>();
    for (const author of returning) {
      const ids = [...author.papers].sort();
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const key = JSON.stringify([ids[i], ids[j]]);
          const members = pairs.get(key) ?? [];
          members.push(author);
          pairs.set(key, members);
        }
      }
    }
    const seen = new Set<string>();
    for (const members of pairs.values()) {
      if (members.length < 2) continue;
      const shared = members[0].papers.filter((id) => members.every((a) => a.papers.includes(id)));
      const key = JSON.stringify([...shared].sort());
      if (seen.has(key)) continue;
      seen.add(key);
      teams.push({ institution, authors: members.map((a) => a.name), papers: shared });
    }
  }
  return teams.sort(
    (a, b) =>
      b.papers.length - a.papers.length ||
      b.authors.length - a.authors.length ||
      a.institution - b.institution,
  );
}
