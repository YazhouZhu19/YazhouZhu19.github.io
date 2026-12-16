import { createHash } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";

// 514 compatibility files in research-monitor/data on web commit ac774e3.
// Hash every public path and body, including the preceding generation's shards.
const frozen = "8cd642f005364fdcfd987c45f4cd4e7849e3cf3a35aab473b739039702aedd49";

export async function verifyLegacyData(directory: string, required: boolean) {
  const folder = await lstat(directory).catch((error) => {
    if (!required && error.code === "ENOENT") return;
    throw error;
  });
  if (!folder) return false;
  if (!folder.isDirectory()) throw new Error("Invalid legacy data directory");
  const paths: string[] = [];
  for (const item of await readdir(directory, { recursive: true, withFileTypes: true })) {
    if (item.isDirectory()) continue;
    if (!item.isFile()) throw new Error("Invalid legacy file");
    paths.push(relative(directory, join(item.parentPath, item.name)).split(sep).join("/"));
  }
  const hash = createHash("sha256");
  for (const path of paths.sort()) {
    const digest = createHash("sha256")
      .update(await readFile(join(directory, path)))
      .digest();
    hash.update(path).update("\0").update(digest);
  }
  if (hash.digest("hex") !== frozen) throw new Error("Incomplete or modified legacy data snapshot");
  return true;
}
