import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Check,
  ExternalLink,
  FileCheck2,
  HelpCircle,
  Loader2,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  SAMPLE_CLAIM_SCENARIOS,
  type ClaimCitation,
  type ClaimVerificationRecord,
  type PolicyMetadata,
} from '../types/insurance';

interface ClaimVerifierViewProps {
  policies: PolicyMetadata[];
  onClaimVerified: (record: ClaimVerificationRecord) => void;
  onUpdateSignOff: (
    id: string,
    signOff: ClaimVerificationRecord['associateSignOff'],
    note: string
  ) => Promise<void>;
}

const VERDICT_META: Record<
  ClaimVerificationRecord['verdict'],
  { label: string; textClass: string; bgClass: string; borderClass: string }
> = {
  APPROVED: {
    label: 'Approved — Covered Peril',
    textClass: 'text-emerald-700',
    bgClass: 'bg-emerald-50',
    borderClass: 'border-emerald-200',
  },
  CONDITIONAL: {
    label: 'Conditional — Pending Verification',
    textClass: 'text-amber-700',
    bgClass: 'bg-amber-50',
    borderClass: 'border-amber-200',
  },
  NEEDS_INFO: {
    label: 'Information Required',
    textClass: 'text-amber-700',
    bgClass: 'bg-amber-50',
    borderClass: 'border-amber-200',
  },
  DECLINED: {
    label: 'Declined — Exclusion Applies',
    textClass: 'text-red-700',
    bgClass: 'bg-red-50',
    borderClass: 'border-red-200',
  },
};

export function ClaimVerifierView({
  policies,
  onClaimVerified,
  onUpdateSignOff,
}: ClaimVerifierViewProps) {
  const [customerName, setCustomerName] = useState(SAMPLE_CLAIM_SCENARIOS[0].customerName);
  const [policyNumber, setPolicyNumber] = useState(SAMPLE_CLAIM_SCENARIOS[0].policyNumber);
  const [policyId, setPolicyId] = useState(SAMPLE_CLAIM_SCENARIOS[0].policyId);
  const [claimCategory, setClaimCategory] = useState(SAMPLE_CLAIM_SCENARIOS[0].claimCategory);
  const [incidentDate, setIncidentDate] = useState(SAMPLE_CLAIM_SCENARIOS[0].incidentDate);
  const [claimedAmount, setClaimedAmount] = useState(String(SAMPLE_CLAIM_SCENARIOS[0].claimedAmount));
  const [currency, setCurrency] = useState(SAMPLE_CLAIM_SCENARIOS[0].currency);
  const [incidentDescription, setIncidentDescription] = useState(
    SAMPLE_CLAIM_SCENARIOS[0].incidentDescription
  );
  const [customerNotes, setCustomerNotes] = useState(SAMPLE_CLAIM_SCENARIOS[0].customerNotes);

  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ClaimVerificationRecord | null>(null);
  const [selectedCitation, setSelectedCitation] = useState<ClaimCitation | null>(null);
  const [copiedReply, setCopiedReply] = useState(false);
  const [signOffNote, setSignOffNote] = useState('');
  const [savingSignOff, setSavingSignOff] = useState(false);

  const loadScenario = (index: number) => {
    const s = SAMPLE_CLAIM_SCENARIOS[index];
    setCustomerName(s.customerName);
    setPolicyNumber(s.policyNumber);
    setPolicyId(s.policyId);
    setClaimCategory(s.claimCategory);
    setIncidentDate(s.incidentDate);
    setClaimedAmount(String(s.claimedAmount));
    setCurrency(s.currency);
    setIncidentDescription(s.incidentDescription);
    setCustomerNotes(s.customerNotes);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsVerifying(true);
    setSelectedCitation(null);

    try {
      const resp = await fetch('/api/claims/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName,
          policyNumber,
          policyId,
          claimCategory,
          incidentDate,
          claimedAmount: Number(claimedAmount || 0),
          currency,
          incidentDescription,
          customerNotes,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Claim verification failed.');
      }
      setResult(data.claimRecord);
      setSignOffNote(data.claimRecord.associateNote || '');
      if (data.claimRecord.citations?.length > 0) {
        setSelectedCitation(data.claimRecord.citations[0]);
      }
      onClaimVerified(data.claimRecord);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify claim.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleCopyReply = async () => {
    if (!result?.customerDraftReply) return;
    await navigator.clipboard.writeText(result.customerDraftReply);
    setCopiedReply(true);
    setTimeout(() => setCopiedReply(false), 1800);
  };

  const handleSignOff = async (status: ClaimVerificationRecord['associateSignOff']) => {
    if (!result) return;
    setSavingSignOff(true);
    try {
      await onUpdateSignOff(result.id, status, signOffNote);
      setResult({ ...result, associateSignOff: status, associateNote: signOffNote });
    } finally {
      setSavingSignOff(false);
    }
  };

  const renderVerdictIcon = (verdict: ClaimVerificationRecord['verdict']) => {
    if (verdict === 'APPROVED') return <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />;
    if (verdict === 'DECLINED') return <XCircle className="w-5 h-5 text-red-700 shrink-0" />;
    if (verdict === 'CONDITIONAL') return <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />;
    return <HelpCircle className="w-5 h-5 text-amber-700 shrink-0" />;
  };

  return (
    <div className="space-y-6">
      {/* Sample Claim Scenarios Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Quick-Load Claim Scenarios</h2>
            <p className="text-xs text-slate-500">
              Test automated policy verification against real AXA wordings using typical associate cases.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {SAMPLE_CLAIM_SCENARIOS.map((s, idx) => (
              <button
                key={s.label}
                type="button"
                onClick={() => loadScenario(idx)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main 2-Column Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Claim Intake Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200"
        >
          <div className="p-5">
            <h2 className="text-base font-semibold text-slate-900">Claim Verification Intake</h2>
            <p className="text-xs text-slate-500 mt-1">
              Submit claim facts to audit coverage, exclusions, excess, and draft a customer reply.
            </p>
          </div>

          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="customerName">
                  Policyholder Name
                </label>
                <input
                  id="customerName"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="policyNumber">
                  Policy Number
                </label>
                <input
                  id="policyNumber"
                  type="text"
                  required
                  value={policyNumber}
                  onChange={(e) => setPolicyNumber(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="policyScope">
                Target Policy Document
              </label>
              <select
                id="policyScope"
                value={policyId}
                onChange={(e) => setPolicyId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="all">Search Across All {policies.length} Indexed Policies</option>
                {policies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.pageCount} pp)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="claimCategory">
                  Claim Peril / Category
                </label>
                <input
                  id="claimCategory"
                  type="text"
                  required
                  value={claimCategory}
                  onChange={(e) => setClaimCategory(e.target.value)}
                  placeholder="e.g., Escape of Water, Theft"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="incidentDate">
                  Incident Date
                </label>
                <input
                  id="incidentDate"
                  type="date"
                  value={incidentDate}
                  onChange={(e) => setIncidentDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="claimedAmount">
                  Claimed Amount
                </label>
                <input
                  id="claimedAmount"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={claimedAmount}
                  onChange={(e) => setClaimedAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="currency">
                  Currency
                </label>
                <select
                  id="currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  <option value="GBP">GBP</option>
                  <option value="EUR">EUR</option>
                  <option value="USD">USD</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="incidentDesc">
                Incident Description &amp; Loss Details
              </label>
              <textarea
                id="incidentDesc"
                rows={4}
                required
                value={incidentDescription}
                onChange={(e) => setIncidentDescription(e.target.value)}
                placeholder="Describe what happened, cause of loss, occupancy/circumstances..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="customerNotes">
                Supporting Documents / Adjuster Notes
              </label>
              <textarea
                id="customerNotes"
                rows={2}
                value={customerNotes}
                onChange={(e) => setCustomerNotes(e.target.value)}
                placeholder="Invoices submitted, police reference, pre-existing disclosures..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 leading-relaxed"
              />
            </div>

            {errorMsg && (
              <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isVerifying}
              className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {isVerifying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Retrieving Policy Clauses &amp; Verifying...</span>
                </>
              ) : (
                <>
                  <FileCheck2 className="w-4 h-4" />
                  <span>Verify Claim Against Policy PDFs</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Right Column: Adjudication Report & Customer Draft */}
        <div className="lg:col-span-7 space-y-6">
          {!result && !isVerifying && (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <div className="w-11 h-11 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-4">
                <ClipboardCheck className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-slate-900">Ready for Policy Verification</h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto mt-2 leading-relaxed">
                Select a quick-load scenario or enter a customer claim on the left. ClaimLens will retrieve matching
                sections from the AXA PDF wordings, audit exclusions and excess terms, and draft a customer-ready
                response.
              </p>
            </div>
          )}

          {isVerifying && (
            <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4">
              <div className="h-6 w-56 bg-slate-100 rounded animate-pulse" />
              <div className="h-4 w-full bg-slate-100 rounded animate-pulse" />
              <div className="grid grid-cols-3 gap-4 pt-2">
                <div className="h-16 bg-slate-100 rounded animate-pulse" />
                <div className="h-16 bg-slate-100 rounded animate-pulse" />
                <div className="h-16 bg-slate-100 rounded animate-pulse" />
              </div>
              <div className="h-28 bg-slate-100 rounded animate-pulse" />
            </div>
          )}

          {result && !isVerifying && (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {/* Verdict Header */}
              <div className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                      <span>{result.id}</span>
                      <span aria-hidden="true">·</span>
                      <span>{result.policyNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span>{result.retrievalMode}</span>
                    </div>
                    <div
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-semibold ${VERDICT_META[result.verdict].bgClass} ${VERDICT_META[result.verdict].borderClass} ${VERDICT_META[result.verdict].textClass}`}
                    >
                      {renderVerdictIcon(result.verdict)}
                      <span>{VERDICT_META[result.verdict].label}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-500">Claimed Amount</div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                      {result.currency} {result.claimedAmount.toLocaleString('en-US')}
                    </div>
                    <div className="text-xs text-slate-500">Confidence: {result.confidence}</div>
                  </div>
                </div>

                <p className="text-sm text-slate-700 mt-4 leading-relaxed">{result.coverageStatus}</p>

                {/* Key Financial Terms Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 pt-4 border-t border-slate-100">
                  <div>
                    <div className="text-xs font-medium text-slate-500">Applicable Excess / Deductible</div>
                    <div className="text-sm font-medium text-slate-900 mt-1">{result.applicableExcess}</div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500">Coverage Limit / Sub-Limit</div>
                    <div className="text-sm font-medium text-slate-900 mt-1">{result.coverageLimit}</div>
                  </div>
                </div>
              </div>

              {/* Exclusion & Condition Checks */}
              <div className="p-5">
                <h3 className="text-sm font-semibold text-slate-900 mb-3">Policy Clause &amp; Exclusion Audit</h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {result.exclusionChecks.map((check, i) => {
                    const statusStyle =
                      check.status === 'Clear'
                        ? 'text-emerald-700'
                        : check.status === 'Triggered'
                        ? 'text-red-700'
                        : 'text-amber-700';
                    const matchedCitation = result.citations.find((c) => c.index === check.citationIndex);
                    return (
                      <div key={`${check.clauseTitle}-${i}`} className="p-3.5 flex items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                            <span>{check.clauseTitle}</span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className={`text-xs font-semibold ${statusStyle}`}>{check.status}</span>
                          </div>
                          <p className="text-xs text-slate-600 leading-relaxed">{check.explanation}</p>
                        </div>
                        {matchedCitation && (
                          <button
                            type="button"
                            onClick={() => setSelectedCitation(matchedCitation)}
                            className="text-xs font-mono text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Source {matchedCitation.index} (p. {matchedCitation.pageNumber})
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Associate Reasoning & Required Documents */}
              <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5">
                <div className="md:col-span-7 space-y-2">
                  <h3 className="text-sm font-semibold text-slate-900">Underwriting &amp; Associate Rationale</h3>
                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {result.associateReasoning}
                  </p>
                </div>
                <div className="md:col-span-5 space-y-2">
                  <h3 className="text-sm font-semibold text-slate-900">Required Supporting Documents</h3>
                  {result.requiredDocuments.length === 0 ? (
                    <p className="text-xs text-slate-500">No additional documents flagged.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                      {result.requiredDocuments.map((doc, i) => (
                        <li key={i} className="leading-relaxed">
                          {doc}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Drafted Customer Reply */}
              <div className="p-5 bg-slate-50/70">
                <div className="flex items-center justify-between gap-4 mb-2.5">
                  <h3 className="text-sm font-semibold text-slate-900">Drafted Customer Response</h3>
                  <button
                    type="button"
                    onClick={handleCopyReply}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedReply ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedReply ? 'Copied' : 'Copy Reply'}</span>
                  </button>
                </div>
                <div className="p-3.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {result.customerDraftReply}
                </div>
              </div>

              {/* Human-in-the-Loop Associate Sign-Off */}
              <div className="p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Associate Final Sign-Off</h3>
                    <p className="text-xs text-slate-500">
                      Current Audit Status: <span className="font-medium text-slate-800">{result.associateSignOff}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={savingSignOff}
                      onClick={() => handleSignOff('Approved')}
                      className="px-3 py-1.5 text-xs font-medium bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Approve Payout
                    </button>
                    <button
                      type="button"
                      disabled={savingSignOff}
                      onClick={() => handleSignOff('Escalated')}
                      className="px-3 py-1.5 text-xs font-medium bg-amber-600 hover:bg-amber-700 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Escalate Senior
                    </button>
                    <button
                      type="button"
                      disabled={savingSignOff}
                      onClick={() => handleSignOff('Declined')}
                      className="px-3 py-1.5 text-xs font-medium bg-red-700 hover:bg-red-800 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Decline Claim
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={signOffNote}
                  onChange={(e) => setSignOffNote(e.target.value)}
                  placeholder="Optional adjuster sign-off note for audit log..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              {/* Grounded Policy Citations Drawer */}
              <div className="p-5">
                <h3 className="text-sm font-semibold text-slate-900 mb-3">
                  Retrieved Policy Evidence ({result.citations.length} Sources)
                </h3>
                <div className="flex flex-wrap gap-2 mb-3">
                  {result.citations.map((c) => {
                    const active = selectedCitation?.index === c.index;
                    return (
                      <button
                        key={c.chunkId}
                        type="button"
                        onClick={() => setSelectedCitation(c)}
                        className={`px-3 py-1.5 text-xs font-mono rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-blue-700 text-white border-blue-700'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        [{c.index}] p.{c.pageNumber} · {(c.combinedScore * 100).toFixed(0)}%
                      </button>
                    );
                  })}
                </div>
                {selectedCitation && (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="font-semibold text-slate-900">
                        Source {selectedCitation.index}: {selectedCitation.policyTitle}
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono">
                          Page {selectedCitation.pageNumber} · {selectedCitation.sectionHint}
                        </span>
                        <a
                          href={`/api/policies/${selectedCitation.policyId}/pdf#page=${selectedCitation.pageNumber}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium"
                        >
                          <span>Open PDF</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">{selectedCitation.text}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
