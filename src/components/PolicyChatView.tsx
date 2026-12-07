import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BookOpen,
  ExternalLink,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldAlert,
} from 'lucide-react';
import type { ChatMessage, ClaimCitation, PolicyMetadata } from '../types/insurance';

interface PolicyChatViewProps {
  policies: PolicyMetadata[];
}

const SUGGESTED_QUESTIONS = [
  'What does AXA Home Insurance cover for escape of water and what exclusions apply to unoccupied homes?',
  'Under AXA Car Insurance, is a vehicle covered if stolen while left unlocked with the keys inside?',
  'What emergency medical and repatriation limits are included in the AXA Travel Insurance wording?',
  'Are pre-existing conditions or chronic illnesses covered under AXA Business Health Select?',
  'Does AXA Commercial & Residential Landlords Insurance cover malicious damage caused by tenants?',
];

export function PolicyChatView({ policies }: PolicyChatViewProps) {
  const [selectedPolicyId, setSelectedPolicyId] = useState<string>('all');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeCitations, setActiveCitations] = useState<ClaimCitation[]>([]);
  const [activeRetrievalMode, setActiveRetrievalMode] = useState<string>('');
  const [highlightedCitationIndex, setHighlightedCitationIndex] = useState<number | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const sendQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || isLoading) return;

    setErrorMsg(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');
    setIsLoading(true);

    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          policyId: selectedPolicyId,
          history: nextMessages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to get policy answer.');
      }

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: data.answer,
        citations: data.citations || [],
        retrievalMode: data.retrievalMode,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setActiveCitations(data.citations || []);
      setActiveRetrievalMode(data.retrievalMode || '');
      setHighlightedCitationIndex(data.citations?.[0]?.index ?? null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach RAG assistant.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  const handleReset = () => {
    setMessages([]);
    setActiveCitations([]);
    setActiveRetrievalMode('');
    setHighlightedCitationIndex(null);
    setErrorMsg(null);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Left: Chat Thread & Composer */}
      <div className="lg:col-span-7 xl:col-span-8 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[640px] max-h-[78vh]">
        {/* Chat Toolbar */}
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-[220px]">
            <label htmlFor="chatPolicyFilter" className="text-xs font-medium text-slate-600 whitespace-nowrap">
              Policy Scope
            </label>
            <select
              id="chatPolicyFilter"
              value={selectedPolicyId}
              onChange={(e) => setSelectedPolicyId(e.target.value)}
              className="flex-1 max-w-sm px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="all">All {policies.length} AXA Policy PDFs</option>
              {policies.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>New Thread</span>
          </button>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {messages.length === 0 ? (
            <div className="py-6 space-y-6">
              <div className="space-y-2 max-w-xl">
                <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <h2 className="text-base font-semibold text-slate-900">
                  Policy Wording &amp; Customer Support Assistant
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Ask coverage, exclusion, excess, or claims-handling questions across the indexed AXA policy PDFs.
                  Every answer includes clickable page-level source citations on the right.
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-500">Sample Associate &amp; Customer Queries</div>
                <div className="grid grid-cols-1 gap-2">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void sendQuestion(q)}
                      className="text-left px-3.5 py-2.5 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
                  <span className="font-medium text-slate-600">
                    {msg.role === 'user' ? 'Associate / Customer' : 'ClaimLens Policy AI'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{msg.timestamp}</span>
                </div>
                <div
                  className={`max-w-2xl rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                    msg.role === 'user'
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-50 border border-slate-200 text-slate-800'
                  }`}
                >
                  {msg.text}
                </div>
                {msg.role === 'assistant' && msg.citations && msg.citations.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    {msg.citations.slice(0, 5).map((c) => (
                      <button
                        key={c.chunkId}
                        type="button"
                        onClick={() => {
                          setActiveCitations(msg.citations || []);
                          setActiveRetrievalMode(msg.retrievalMode || '');
                          setHighlightedCitationIndex(c.index);
                        }}
                        className="px-2 py-1 text-xs font-mono text-blue-700 bg-blue-50 hover:bg-blue-100 rounded border border-blue-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        [Source {c.index}] p.{c.pageNumber}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
              <span>Searching policy chunks &amp; generating grounded answer...</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Composer */}
        <form onSubmit={handleSubmit} className="p-4 border-t border-slate-200 bg-slate-50/50 rounded-b-xl">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about policy coverage, exclusions, excess, or customer claim scenarios..."
              className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>Ask</span>
            </button>
          </div>
        </form>
      </div>

      {/* Right: Retrieved Evidence Inspector */}
      <div className="lg:col-span-5 xl:col-span-4 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[420px] max-h-[78vh]">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Retrieved Policy Clauses</h3>
            <p className="text-xs text-slate-500">
              {activeRetrievalMode ? `Method: ${activeRetrievalMode}` : 'Citations appear here after each query'}
            </p>
          </div>
          <BookOpen className="w-4 h-4 text-slate-400 shrink-0" />
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {activeCitations.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 leading-relaxed">
              Submit a question to inspect the exact PDF chunks, page numbers, and hybrid relevance scores used to
              ground the response.
            </div>
          ) : (
            activeCitations.map((c) => {
              const isHighlighted = highlightedCitationIndex === c.index;
              return (
                <div
                  key={c.chunkId}
                  onClick={() => setHighlightedCitationIndex(c.index)}
                  className={`p-4 space-y-2 transition-colors cursor-pointer ${
                    isHighlighted ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-slate-900">
                        [Source {c.index}] {c.policyTitle}
                      </div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums">
                        Page {c.pageNumber} · {c.sectionHint} · Score {(c.combinedScore * 100).toFixed(0)}%
                      </div>
                    </div>
                    <a
                      href={`/api/policies/${c.policyId}/pdf#page=${c.pageNumber}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-xs text-blue-700 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <span>PDF</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{c.text}</p>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
