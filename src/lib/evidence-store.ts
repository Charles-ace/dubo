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
  storageMode: "data-evidence" | "repo-fixture" | "ephemeral-tmp";
  persistenceNote?: string;
}

const memoryStore = new Map<string, EvidenceRecord>();

function getDataEvidenceDir(): string {
  return path.join(process.cwd(), "data", "evidence");
}

function getFixturesEvidenceDir(): string {
  return path.join(process.cwd(), "fixtures", "evidence");
}

function getTmpEvidenceDir(): string {
  return path.join(os.tmpdir(), "evidence");
}

export const INTERACTIVE_PERSISTENCE_NOTE =
  "Scheduled/seeded runs persist permanently in data/evidence/; interactive Vercel live runs are written best-effort to /tmp/evidence and are ephemeral across cold starts.";

export function saveLiveEvidence(record: EvidenceRecord): EvidenceRecord {
  const withNote: EvidenceRecord = {
    ...record,
    persistenceNote: record.persistenceNote ?? INTERACTIVE_PERSISTENCE_NOTE,
  };
  memoryStore.set(withNote.id, withNote);
  memoryStore.set(withNote.sha256, withNote);
  try {
    const dir = getTmpEvidenceDir();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${withNote.id}.json`), JSON.stringify(withNote, null, 2), "utf8");
  } catch {
    // Vercel serverless filesystem outside /tmp is read-only (EROFS); never crash.
  }
  return withNote;
}

export function loadEvidence(idOrHash: string): EvidenceRecord | null {
  if (!/^[a-zA-Z0-9_-]{4,128}$/.test(idOrHash)) return null;

  for (const dir of [getDataEvidenceDir(), getFixturesEvidenceDir(), getTmpEvidenceDir()]) {
    const p = path.join(dir, `${idOrHash}.json`);
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, "utf8")) as EvidenceRecord;
    }
  }

  return memoryStore.get(idOrHash) ?? null;
}
