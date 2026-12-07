export interface PolicyMetadata {
  id: string;
  filename: string;
  title: string;
  insurer: string;
  category: string;
  region: string;
  sourceType: 'preloaded' | 'uploaded';
  fileSizeBytes: number;
  pageCount: number;
  chunkCount: number;
  indexedAt: string;
  summary: string;
}

export interface PolicyChunk {
  id: string;
  policyId: string;
  policyTitle: string;
  category: string;
  filename: string;
  pageNumber: number;
  chunkIndex: number;
  sectionHint: string;
  text: string;
  tokenCount: number;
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

export interface ExclusionCheck {
  clauseTitle: string;
  status: 'Clear' | 'Triggered' | 'Verify';
  explanation: string;
  citationIndex: number;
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

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations?: ClaimCitation[];
  retrievalMode?: string;
  timestamp: string;
}

export interface HealthSummary {
  status: string;
  aiConfigured: boolean;
  policyCount: number;
  totalPages: number;
  totalChunks: number;
}

export interface SampleClaimScenario {
  label: string;
  customerName: string;
  policyNumber: string;
  policyId: string;
  claimCategory: string;
  incidentDate: string;
  claimedAmount: number;
  currency: string;
  incidentDescription: string;
  customerNotes: string;
}

export const SAMPLE_CLAIM_SCENARIOS: SampleClaimScenario[] = [
  {
    label: 'Home: Burst Pipe Water Damage',
    customerName: 'Claire Bennett',
    policyNumber: 'AXA-HM-884120',
    policyId: '01-axa-home-insurance-policy',
    claimCategory: 'Escape of Water',
    incidentDate: '2026-11-28',
    claimedAmount: 4250,
    currency: 'GBP',
    incidentDescription:
      'A copper hot water pipe behind the upstairs bathroom wall split overnight, causing water leakage into the kitchen ceiling and ruining oak flooring. Home was occupied at the time and emergency plumber isolated the valve within 2 hours.',
    customerNotes: 'Plumber invoice and damage photos attached. Customer asks if excess applies and whether trace & access is covered.',
  },
  {
    label: 'Travel: Emergency Hospitalization',
    customerName: 'Daniel Mercer',
    policyNumber: 'AXA-TRV-519044',
    policyId: '04-axa-travel-insurance-policy',
    claimCategory: 'Emergency Medical Expenses',
    incidentDate: '2026-11-19',
    claimedAmount: 3180,
    currency: 'GBP',
    incidentDescription:
      'While on a 10-day trip in Spain, insured suffered acute appendicitis requiring emergency hospital admission and laparoscopic surgery. Policyholder contacted 24-hour medical assistance line prior to discharge.',
    customerNotes: 'No pre-existing abdominal conditions declared. Hospital itemized invoice provided.',
  },
  {
    label: 'Motor: Unattended Car Theft (Keys Left)',
    customerName: 'Marcus Vance',
    policyNumber: 'AXA-CAR-302918',
    policyId: '03-axa-car-insurance-policy',
    claimCategory: 'Vehicle Theft',
    incidentDate: '2026-11-24',
    claimedAmount: 18500,
    currency: 'GBP',
    incidentDescription:
      'Vehicle was stolen from a supermarket car park while the driver left the engine idling and key fob inside the unlocked cabin for 3 minutes to return a shopping trolley.',
    customerNotes: 'Crime reference number provided. CCTV confirms vehicle was left unlocked with keys in ignition.',
  },
  {
    label: 'Landlord: Tenant Malicious Damage',
    customerName: 'Priya Nair',
    policyNumber: 'AXA-LL-772104',
    policyId: '07-axa-landlords-commercial-residential',
    claimCategory: 'Malicious Damage & Loss of Rent',
    incidentDate: '2026-11-12',
    claimedAmount: 6800,
    currency: 'GBP',
    incidentDescription:
      'Outgoing residential tenants caused intentional damage to internal doors, kitchen cabinets, and plasterboard walls upon eviction. Property requires 4 weeks of repairs before re-letting.',
    customerNotes: 'Tenancy agreement, check-in inventory, and police report submitted.',
  },
];
