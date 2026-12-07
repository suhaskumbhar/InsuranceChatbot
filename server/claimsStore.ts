import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export interface ExclusionCheck {
  clauseTitle: string;
  status: 'Clear' | 'Triggered' | 'Verify';
  explanation: string;
  citationIndex: number;
}

export interface ClaimCitation {
  index: number;
  chunkId: string;
  policyId: string;
  policyTitle: string;
  filename: string;
  pageNumber: number;
  sectionHint: string;
  text: string;
  combinedScore: number;
}

export interface ClaimVerificationRecord {
  id: string;
  createdAt: string;
  customerName: string;
  policyNumber: string;
  policyId: string;
  policyTitle: string;
  claimCategory: string;
  incidentDate: string;
  claimedAmount: number;
  currency: string;
  incidentDescription: string;
  verdict: 'APPROVED' | 'CONDITIONAL' | 'DECLINED' | 'NEEDS_INFO';
  confidence: 'High' | 'Medium' | 'Low';
  coverageStatus: string;
  applicableExcess: string;
  coverageLimit: string;
  exclusionChecks: ExclusionCheck[];
  requiredDocuments: string[];
  associateReasoning: string;
  customerDraftReply: string;
  citations: ClaimCitation[];
  retrievalMode: string;
  associateSignOff: 'Pending Review' | 'Approved' | 'Declined' | 'Escalated';
  associateNote: string;
}

const CLAIMS_LOG_PATH = path.resolve(process.cwd(), 'data', 'claims-log.json');

function readClaimsFile(): ClaimVerificationRecord[] {
  try {
    if (fs.existsSync(CLAIMS_LOG_PATH)) {
      const raw = fs.readFileSync(CLAIMS_LOG_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed as ClaimVerificationRecord[];
      }
    }
  } catch {
    // fallback to empty
  }
  return [];
}

function writeClaimsFile(records: ClaimVerificationRecord[]): void {
  fs.mkdirSync(path.dirname(CLAIMS_LOG_PATH), { recursive: true });
  fs.writeFileSync(CLAIMS_LOG_PATH, JSON.stringify(records, null, 2));
}

export function listClaimRecords(): ClaimVerificationRecord[] {
  return readClaimsFile().sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function addClaimRecord(
  input: Omit<ClaimVerificationRecord, 'id' | 'createdAt' | 'associateSignOff' | 'associateNote'>
): ClaimVerificationRecord {
  const records = readClaimsFile();
  const record: ClaimVerificationRecord = {
    ...input,
    id: `CLM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    createdAt: new Date().toISOString(),
    associateSignOff: 'Pending Review',
    associateNote: '',
  };
  records.unshift(record);
  writeClaimsFile(records.slice(0, 100));
  return record;
}

export function updateClaimSignOff(
  id: string,
  associateSignOff: ClaimVerificationRecord['associateSignOff'],
  associateNote: string
): ClaimVerificationRecord | null {
  const records = readClaimsFile();
  const idx = records.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  records[idx] = {
    ...records[idx],
    associateSignOff,
    associateNote,
  };
  writeClaimsFile(records);
  return records[idx];
}

export function deleteClaimRecord(id: string): boolean {
  const records = readClaimsFile();
  const next = records.filter((r) => r.id !== id);
  if (next.length === records.length) return false;
  writeClaimsFile(next);
  return true;
}
