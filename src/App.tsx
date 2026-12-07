import { useCallback, useEffect, useState } from 'react';
import {
  ClipboardList,
  FileCheck2,
  FolderOpen,
  Menu,
  MessageSquare,
  Upload,
  X,
} from 'lucide-react';
import { ClaimVerifierView } from './components/ClaimVerifierView';
import { PolicyChatView } from './components/PolicyChatView';
import { PolicyLibraryView } from './components/PolicyLibraryView';
import { ClaimsAuditLogView } from './components/ClaimsAuditLogView';
import type {
  ClaimVerificationRecord,
  HealthSummary,
  PolicyMetadata,
} from './types/insurance';

type ActiveTab = 'verifier' | 'chat' | 'library' | 'audit';

const TAB_LABELS: Record<ActiveTab, string> = {
  verifier: 'Claim Verifier',
  chat: 'Policy & Customer Chat',
  library: 'Policy Library',
  audit: 'Claims Audit Log',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('verifier');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [policies, setPolicies] = useState<PolicyMetadata[]>([]);
  const [claims, setClaims] = useState<ClaimVerificationRecord[]>([]);
  const [health, setHealth] = useState<HealthSummary | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [openUploadSignal, setOpenUploadSignal] = useState(0);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [healthRes, policiesRes, claimsRes] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/policies'),
        fetch('/api/claims'),
      ]);
      if (healthRes.ok) {
        setHealth(await healthRes.json());
      }
      if (policiesRes.ok) {
        const pData = await policiesRes.json();
        setPolicies(Array.isArray(pData.policies) ? pData.policies : []);
      }
      if (claimsRes.ok) {
        const cData = await claimsRes.json();
        setClaims(Array.isArray(cData.claims) ? cData.claims : []);
      }
    } catch {
      // keep existing state on transient network failure
    } finally {
      setLoadingInitial(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleClaimVerified = (record: ClaimVerificationRecord) => {
    setClaims((prev) => [record, ...prev.filter((c) => c.id !== record.id)]);
  };

  const handleUpdateSignOff = async (
    id: string,
    associateSignOff: ClaimVerificationRecord['associateSignOff'],
    associateNote: string
  ) => {
    const resp = await fetch(`/api/claims/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ associateSignOff, associateNote }),
    });
    if (resp.ok) {
      const data = await resp.json();
      setClaims((prev) => prev.map((c) => (c.id === id ? data.claim : c)));
    }
  };

  const handleDeleteClaim = async (id: string) => {
    const resp = await fetch(`/api/claims/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      setClaims((prev) => prev.filter((c) => c.id !== id));
    }
  };

  const handleOpenUpload = () => {
    setActiveTab('library');
    setOpenUploadSignal((n) => n + 1);
    setMobileMenuOpen(false);
  };

  const navItems: Array<{ id: ActiveTab; label: string; icon: typeof FileCheck2; count?: number }> = [
    { id: 'verifier', label: 'Claim Verifier', icon: FileCheck2 },
    { id: 'chat', label: 'Policy Chat', icon: MessageSquare },
    { id: 'library', label: 'Policy Library', icon: FolderOpen, count: policies.length },
    { id: 'audit', label: 'Claims Audit Log', icon: ClipboardList, count: claims.length },
  ];

  const totalPages = health?.totalPages ?? policies.reduce((s, p) => s + p.pageCount, 0);
  const totalChunks = health?.totalChunks ?? policies.reduce((s, p) => s + p.chunkCount, 0);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            ClaimLens
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1" aria-label="Workspace navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && (
                  <span className="text-xs font-mono tabular-nums text-slate-500">{item.count}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-5 border-t border-slate-200 space-y-2 text-xs text-slate-500">
          <div className="font-medium text-slate-700">AXA Policy Knowledge Base</div>
          <div className="font-mono tabular-nums leading-relaxed">
            {policies.length} PDFs · {totalPages.toLocaleString('en-US')} pages ·{' '}
            {totalChunks.toLocaleString('en-US')} clauses
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-64 max-w-full bg-white border-r border-slate-200 flex flex-col">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-lg font-bold tracking-tight text-slate-900">ClaimLens</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                      active ? 'bg-blue-50 text-blue-800' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && (
                      <span className="text-xs font-mono tabular-nums text-slate-500">{item.count}</span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">ClaimLens</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-900 truncate">{TAB_LABELS[activeTab]}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleOpenUpload}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Policy PDF</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-6 max-w-[1400px] w-full mx-auto">
          {loadingInitial ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4">
              <div className="h-5 w-48 bg-slate-100 rounded animate-pulse" />
              <div className="h-24 w-full bg-slate-100 rounded animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'verifier' && (
                <ClaimVerifierView
                  policies={policies}
                  onClaimVerified={handleClaimVerified}
                  onUpdateSignOff={handleUpdateSignOff}
                />
              )}
              {activeTab === 'chat' && <PolicyChatView policies={policies} />}
              {activeTab === 'library' && (
                <PolicyLibraryView
                  policies={policies}
                  onPoliciesChanged={loadWorkspaceData}
                  openUploadSignal={openUploadSignal}
                />
              )}
              {activeTab === 'audit' && (
                <ClaimsAuditLogView
                  claims={claims}
                  onUpdateSignOff={handleUpdateSignOff}
                  onDeleteClaim={handleDeleteClaim}
                  onGoToVerifier={() => setActiveTab('verifier')}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
