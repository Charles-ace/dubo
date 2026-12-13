import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface EvidenceRecord {
  id: string;
  sha256: string;
  canonicalJson: string;
  payload: unknown;
  txSignature?: string;
  explorerUrl?: string;
  createdAtUtc: string;
  storageMode: "repo-fixture" | "ephemeral-tmp";
}

const memoryStore = new Map<string, EvidenceRecord>();

function getRepoEvidenceDir(): string {
  return path.join(process.cwd(), "fixtures", "evidence");
}

function getTmpEvidenceDir(): string {
  return path.join(os.tmpdir(), "flitch-evidence");
}

export function saveLiveEvidence(record: EvidenceRecord): EvidenceRecord {
  memoryStore.set(record.id, record);
  memoryStore.set(record.sha256, record);
  try {
    const dir = getTmpEvidenceDir();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${record.id}.json`), JSON.stringify(record, null, 2), "utf8");
  } catch {
    // Graceful no-op on read-only serverless filesystems; caller still receives canonicalJson + sha256 directly.
  }
  return record;
}

export function loadEvidence(idOrHash: string): EvidenceRecord | null {
  if (!/^[a-zA-Z0-9_-]{4,128}$/.test(idOrHash)) return null;

  const repoPath = path.join(getRepoEvidenceDir(), `${idOrHash}.json`);
  if (fs.existsSync(repoPath)) {
    return JSON.parse(fs.readFileSync(repoPath, "utf8")) as EvidenceRecord;
  }

  const tmpPath = path.join(getTmpEvidenceDir(), `${idOrHash}.json`);
  if (fs.existsSync(tmpPath)) {
    return JSON.parse(fs.readFileSync(tmpPath, "utf8")) as EvidenceRecord;
  }

  return memoryStore.get(idOrHash) ?? null;
}
