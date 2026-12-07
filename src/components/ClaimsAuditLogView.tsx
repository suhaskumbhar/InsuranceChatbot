import { useState } from 'react';
import { CheckCircle2, Clock, ExternalLink, Search, Trash2, XCircle } from 'lucide-react';
import type { ClaimVerificationRecord } from '../types/insurance';

interface ClaimsAuditLogViewProps {
  claims: ClaimVerificationRecord[];
  onUpdateSignOff: (
    id: string,
    signOff: ClaimVerificationRecord['associateSignOff'],
    note: string
  ) => Promise<void>;
  onDeleteClaim: (id: string) => Promise<void>;
  onGoToVerifier: () => void;
}

export function ClaimsAuditLogView({
  claims,
  onUpdateSignOff,
  onDeleteClaim,
  onGoToVerifier,
}: ClaimsAuditLogViewProps) {
  const [verdictFilter, setVerdictFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClaim, setSelectedClaim] = useState<ClaimVerificationRecord | null>(claims[0] ?? null);

  const filtered = claims.filter((c) => {
    const matchesVerdict = verdictFilter === 'all' || c.verdict === verdictFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      c.customerName.toLowerCase().includes(q) ||
      c.policyNumber.toLowerCase().includes(q) ||
      c.claimCategory.toLowerCase().includes(q) ||
      c.id.toLowerCase().includes(q);
    return matchesVerdict && matchesSearch;
  });

  if (claims.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
        <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
          <Clock className="w-5 h-5" />
        </div>
        <h2 className="text-base font-semibold text-slate-900">No Verified Claims Logged Yet</h2>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          Run a claim through the Claim Verifier to see automated underwriting verdicts, policy citations, and
          associate sign-off records here.
        </p>
        <button
          type="button"
          onClick={onGoToVerifier}
          className="mt-2 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-lg cursor-pointer"
        >
          Verify First Claim
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by claim ID, customer, policy number, or peril..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {['all', 'APPROVED', 'CONDITIONAL', 'NEEDS_INFO', 'DECLINED'].map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setVerdictFilter(v)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                verdictFilter === v ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {v === 'all' ? 'All Verdicts' : v}
            </button>
          ))}
        </div>
      </div>

      {/* Ledger + Detail Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Claim / Customer</th>
                  <th className="py-3 px-3">AI Verdict</th>
                  <th className="py-3 px-3 text-right">Amount</th>
                  <th className="py-3 px-3">Sign-Off</th>
                  <th className="py-3 px-4 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filtered.map((c) => {
                  const isSelected = selectedClaim?.id === c.id;
                  const verdictColor =
                    c.verdict === 'APPROVED'
                      ? 'text-emerald-700'
                      : c.verdict === 'DECLINED'
                      ? 'text-red-700'
                      : 'text-amber-700';

                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedClaim(c)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{c.customerName}</div>
                        <div className="text-slate-500 font-mono mt-0.5">
                          {c.id} · {c.claimCategory}
                        </div>
                      </td>
                      <td className={`py-3 px-3 font-semibold ${verdictColor}`}>{c.verdict}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {c.currency} {c.claimedAmount.toLocaleString('en-US')}
                      </td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">{c.associateSignOff}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onDeleteClaim(c.id);
                            if (selectedClaim?.id === c.id) setSelectedClaim(null);
                          }}
                          aria-label={`Delete claim ${c.id}`}
                          className="text-slate-400 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Selected Claim Detail */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          {selectedClaim ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-mono text-slate-500">
                    {selectedClaim.id} · {selectedClaim.policyNumber}
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 mt-0.5">
                    {selectedClaim.customerName} — {selectedClaim.claimCategory}
                  </h3>
                </div>
                {selectedClaim.verdict === 'APPROVED' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                ) : selectedClaim.verdict === 'DECLINED' ? (
                  <XCircle className="w-5 h-5 text-red-700 shrink-0" />
                ) : (
                  <Clock className="w-5 h-5 text-amber-700 shrink-0" />
                )}
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{selectedClaim.incidentDescription}</p>

              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="text-xs font-semibold text-slate-900">AI Reasoning</div>
                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                  {selectedClaim.associateReasoning}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="text-xs font-semibold text-slate-900">Top Cited Policies</div>
                <div className="space-y-1.5">
                  {selectedClaim.citations.slice(0, 3).map((cit) => (
                    <div
                      key={cit.chunkId}
                      className="flex items-center justify-between gap-2 text-xs text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200"
                    >
                      <span className="truncate">
                        [{cit.index}] {cit.policyTitle} (p. {cit.pageNumber})
                      </span>
                      <a
                        href={`/api/policies/${cit.policyId}/pdf#page=${cit.pageNumber}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-700 hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        <span>PDF</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onUpdateSignOff(selectedClaim.id, 'Approved', selectedClaim.associateNote)}
                  className="px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
                >
                  Mark Approved
                </button>
                <button
                  type="button"
                  onClick={() => void onUpdateSignOff(selectedClaim.id, 'Escalated', selectedClaim.associateNote)}
                  className="px-3 py-1.5 text-xs font-medium bg-amber-600 text-white rounded-lg hover:bg-amber-700 cursor-pointer"
                >
                  Escalate
                </button>
                <button
                  type="button"
                  onClick={() => void onUpdateSignOff(selectedClaim.id, 'Declined', selectedClaim.associateNote)}
                  className="px-3 py-1.5 text-xs font-medium bg-red-700 text-white rounded-lg hover:bg-red-800 cursor-pointer"
                >
                  Decline
                </button>
              </div>
            </>
          ) : (
            <div className="text-xs text-slate-500 text-center py-8">Select a claim row to inspect full details.</div>
          )}
        </div>
      </div>
    </div>
  );
}
