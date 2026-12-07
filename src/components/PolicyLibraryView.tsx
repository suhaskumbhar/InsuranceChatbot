import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ExternalLink,
  FileText,
  Loader2,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { PolicyChunk, PolicyMetadata } from '../types/insurance';

interface PolicyLibraryViewProps {
  policies: PolicyMetadata[];
  onPoliciesChanged: () => Promise<void>;
  openUploadSignal: number;
}

export function PolicyLibraryView({
  policies,
  onPoliciesChanged,
  openUploadSignal,
}: PolicyLibraryViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedPolicy, setSelectedPolicy] = useState<PolicyMetadata | null>(policies[0] ?? null);
  const [chunks, setChunks] = useState<PolicyChunk[]>([]);
  const [chunkSearch, setChunkSearch] = useState('');
  const [loadingChunks, setLoadingChunks] = useState(false);

  // Upload form state
  const [showUploadPanel, setShowUploadPanel] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadCategory, setUploadCategory] = useState('Custom Policy');
  const [uploadInsurer, setUploadInsurer] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    if (openUploadSignal > 0) {
      setShowUploadPanel(true);
    }
  }, [openUploadSignal]);

  useEffect(() => {
    if (!selectedPolicy && policies.length > 0) {
      setSelectedPolicy(policies[0]);
    }
  }, [policies, selectedPolicy]);

  useEffect(() => {
    if (!selectedPolicy) return;
    let cancelled = false;
    setLoadingChunks(true);

    const params = new URLSearchParams();
    if (chunkSearch.trim()) params.set('q', chunkSearch.trim());

    fetch(`/api/policies/${selectedPolicy.id}/chunks?${params.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) {
          setChunks(Array.isArray(data.chunks) ? data.chunks : []);
        }
      })
      .catch(() => {
        if (!cancelled) setChunks([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingChunks(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedPolicy, chunkSearch]);

  const categories = ['all', ...Array.from(new Set(policies.map((p) => p.category)))];

  const filteredPolicies = policies.filter((p) => {
    const matchesCategory = categoryFilter === 'all' || p.category === categoryFilter;
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.title.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.summary.toLowerCase().includes(q) ||
      p.filename.toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setUploadFile(file);
    if (file && !uploadTitle) {
      setUploadTitle(file.name.replace(/\.pdf$/i, '').replace(/[-_]/g, ' '));
    }
    setUploadError(null);
  };

  const handleUploadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      setUploadError('Please select a PDF file to upload.');
      return;
    }
    setIsUploading(true);
    setUploadError(null);
    try {
      const formData = new FormData();
      formData.append('file', uploadFile);
      formData.append('title', uploadTitle);
      formData.append('category', uploadCategory);
      formData.append('insurer', uploadInsurer || 'Company Policy');

      const resp = await fetch('/api/policies/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to index uploaded PDF.');
      }
      await onPoliciesChanged();
      setSelectedPolicy(data.policy);
      setShowUploadPanel(false);
      setUploadFile(null);
      setUploadTitle('');
      setUploadInsurer('');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteUploaded = async (policyId: string) => {
    const resp = await fetch(`/api/policies/${policyId}`, { method: 'DELETE' });
    if (resp.ok) {
      await onPoliciesChanged();
      if (selectedPolicy?.id === policyId) {
        setSelectedPolicy(policies.find((p) => p.id !== policyId) ?? null);
      }
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.round(bytes / 1024)} KB`;
  };

  return (
    <div className="space-y-6">
      {/* Upload Custom Company Policy Drawer/Panel */}
      {showUploadPanel && (
        <form
          onSubmit={handleUploadSubmit}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Upload Company Policy PDF</h2>
              <p className="text-xs text-slate-500">
                Add your organization&apos;s own policy wordings (up to 15 MB PDF) directly into the RAG index.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowUploadPanel(false)}
              className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="pdfUploadInput">
                PDF Policy File
              </label>
              <input
                id="pdfUploadInput"
                type="file"
                accept=".pdf,application/pdf"
                onChange={handleFileChange}
                className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-slate-200 file:text-xs file:font-medium file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="uploadTitle">
                Policy Title
              </label>
              <input
                id="uploadTitle"
                type="text"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="e.g., Commercial Motor Wording"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="uploadCategory">
                Line of Business
              </label>
              <input
                id="uploadCategory"
                type="text"
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value)}
                placeholder="e.g., Health, Motor, Property"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {uploadError && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
              {uploadError}
            </div>
          )}

          <div className="flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={isUploading || !uploadFile}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-xs font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer"
            >
              {isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>{isUploading ? 'Parsing & Indexing PDF...' : 'Index Policy PDF'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter policy documents by name, peril, or filename..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat === 'all' ? 'All Lines' : cat}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split: Policy Table + Chunk Explorer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Policy Document</th>
                  <th className="py-3 px-3 text-right">Pages</th>
                  <th className="py-3 px-3 text-right">Chunks</th>
                  <th className="py-3 px-3 text-right">Size</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredPolicies.map((p) => {
                  const isSelected = selectedPolicy?.id === p.id;
                  return (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedPolicy(p)}
                      className={`transition-colors cursor-pointer ${
                        isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 text-sm">{p.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {p.insurer} · {p.category} · <span className="font-mono">{p.filename}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-700">
                        {p.pageCount}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-700">
                        {p.chunkCount}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                        {formatBytes(p.fileSizeBytes)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <a
                            href={`/api/policies/${p.id}/pdf`}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs text-blue-700 hover:underline inline-flex items-center gap-1"
                          >
                            <span>PDF</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          {p.sourceType === 'uploaded' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteUploaded(p.id);
                              }}
                              aria-label={`Delete ${p.title}`}
                              className="text-slate-400 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Selected Policy Chunk Explorer */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl flex flex-col max-h-[72vh]">
          {selectedPolicy ? (
            <>
              <div className="p-4 border-b border-slate-200 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{selectedPolicy.title}</h3>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{selectedPolicy.summary}</p>
                  </div>
                  <FileText className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={chunkSearch}
                    onChange={(e) => setChunkSearch(e.target.value)}
                    placeholder="Search clauses inside this PDF..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
                {loadingChunks ? (
                  <div className="p-6 text-center text-xs text-slate-500">Loading parsed policy chunks...</div>
                ) : chunks.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">No matching clauses found.</div>
                ) : (
                  chunks.map((c) => (
                    <div key={c.id} className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-slate-500 font-mono">
                        <span>
                          Page {c.pageNumber} · {c.sectionHint}
                        </span>
                        <span>{c.tokenCount} tokens</span>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">{c.text}</p>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <div className="p-8 text-center text-xs text-slate-500">Select a policy document to inspect chunks.</div>
          )}
        </div>
      </div>
    </div>
  );
}
