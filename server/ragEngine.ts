import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { getGeminiClient, hasGeminiKey } from './geminiClient.ts';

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

export interface RetrievedChunk extends PolicyChunk {
  bm25Score: number;
  semanticScore: number;
  combinedScore: number;
}

interface PersistedIndex {
  version: number;
  policies: PolicyMetadata[];
  chunks: PolicyChunk[];
}

const POLICIES_DIR = path.resolve(process.cwd(), 'data', 'policies');
const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
const INDEX_PATH = path.resolve(process.cwd(), 'data', 'rag-index.json');
const EMBEDDINGS_CACHE_PATH = path.resolve(process.cwd(), 'data', 'embeddings-cache.json');

const KNOWN_POLICY_CATALOG: Record<
  string,
  { title: string; category: string; region: string; summary: string }
> = {
  '01-axa-home-insurance-policy.pdf': {
    title: 'AXA Home Insurance Policy Wording',
    category: 'Home & Contents',
    region: 'UK',
    summary: 'Buildings, contents, escape of water, fire, theft, accidental damage, and personal liability coverage.',
  },
  '02-axa-home-extra-policy.pdf': {
    title: 'AXA Extra Home Insurance Booklet',
    category: 'Home & Contents',
    region: 'UK',
    summary: 'Enhanced tier home buildings and contents wording including high-risk valuables, garden cover, and home emergency.',
  },
  '03-axa-car-insurance-policy.pdf': {
    title: 'AXA Car Insurance Policy Booklet',
    category: 'Motor & Auto',
    region: 'UK',
    summary: 'Comprehensive & third-party motor cover, windscreen repair, courtesy car, theft, and uninsured driver promise.',
  },
  '04-axa-travel-insurance-policy.pdf': {
    title: 'AXA B2C Travel Insurance Wording',
    category: 'Travel & Medical',
    region: 'UK / Global',
    summary: 'Emergency medical expenses, trip cancellation, baggage delay, missed departure, winter sports, and repatriation.',
  },
  '05-axa-business-health-handbook.pdf': {
    title: 'AXA Business Health Select Handbook',
    category: 'Health & Medical',
    region: 'UK',
    summary: 'In-patient/out-patient treatment, diagnostics, cancer care, mental health, pre-existing conditions, and exclusions.',
  },
  '06-axa-offices-surgeries-commercial.pdf': {
    title: 'AXA Offices & Surgeries Commercial Policy',
    category: 'Commercial Property',
    region: 'UK',
    summary: 'Commercial premises, business interruption, employers liability, public liability, and clinical equipment cover.',
  },
  '07-axa-landlords-commercial-residential.pdf': {
    title: 'AXA Commercial & Residential Landlords Policy',
    category: 'Landlord & Property',
    region: 'UK',
    summary: 'Landlord buildings, loss of rent, malicious damage by tenants, property owners liability, and trace & access.',
  },
  '08-axa-property-investors-protection.pdf': {
    title: 'AXA Property Investors Protection Plan',
    category: 'Landlord & Property',
    region: 'UK',
    summary: 'Portfolio landlord buildings, unoccupied property clauses, legal expenses, and communal contents protection.',
  },
  '09-axa-contractors-choice-liability.pdf': {
    title: 'AXA Contractors Choice Liability Wording',
    category: 'Construction & Liability',
    region: 'UK',
    summary: 'Contractors all risks, public/products liability, hired-in plant, tools in transit, and defective workmanship rules.',
  },
  '10-axa-professional-indemnity-business.pdf': {
    title: 'AXA Professional Indemnity Policy Wording',
    category: 'Professional Liability',
    region: 'UK',
    summary: 'Negligence, breach of professional duty, loss of documents, defamation, cyber/media extensions, and claims-made triggers.',
  },
};

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were',
  'will', 'your', 'you', 'our', 'have', 'has', 'had', 'not', 'but', 'any',
  'all', 'can', 'may', 'such', 'under', 'into', 'which', 'what', 'when',
  'where', 'who', 'how', 'does', 'did', 'been', 'being', 'about', 'more',
  'than', 'then', 'them', 'they', 'their', 'there', 'here', 'also', 'only',
  'other', 'over', 'most', 'some', 'each', 'shall', 'must', 'should', 'could',
  'would', 'policy', 'insurance', 'axa', 'cover', 'claim', 'claims',
]);

let policiesStore: PolicyMetadata[] = [];
let chunksStore: PolicyChunk[] = [];
let embeddingsCache: Record<string, number[]> = {};
let invertedDocFreq: Map<string, number> = new Map();
let avgChunkLen = 100;
let chunkTermFreqs: Array<Map<string, number>> = [];
let chunkLengths: number[] = [];
let initialized = false;
let initPromise: Promise<void> | null = null;

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9£$€%.\-/\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[.\-/]+|[.\-/]+$/g, ''))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function detectSectionHint(text: string): string {
  const lines = text
    .split(/(?:\n|\.\s{2,})/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const line of lines.slice(0, 3)) {
    if (line.length >= 4 && line.length <= 72 && !line.endsWith('.')) {
      return line;
    }
  }
  const match = text.match(
    /(Section\s+\d+[^.\n]{0,55}|What is covered|What is not covered|Exclusions|General conditions|Making a claim|Definitions)/i
  );
  return match ? match[1].trim() : 'Policy Terms';
}

function chunkPageText(text: string, maxChars = 950, overlapChars = 160): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const results: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + maxChars, clean.length);
    if (end < clean.length) {
      const lastPeriod = clean.lastIndexOf('. ', end);
      const lastSpace = clean.lastIndexOf(' ', end);
      if (lastPeriod > start + maxChars * 0.55) {
        end = lastPeriod + 1;
      } else if (lastSpace > start + maxChars * 0.65) {
        end = lastSpace;
      }
    }
    const slice = clean.slice(start, end).trim();
    if (slice.length >= 40) {
      results.push(slice);
    }
    if (end >= clean.length) break;
    start = Math.max(start + 1, end - overlapChars);
  }
  return results;
}

export async function extractPdfToChunks(
  filePath: string,
  metaInput: {
    id: string;
    filename: string;
    title: string;
    insurer: string;
    category: string;
    region: string;
    sourceType: 'preloaded' | 'uploaded';
    summary?: string;
  }
): Promise<{ metadata: PolicyMetadata; chunks: PolicyChunk[] }> {
  const fileBuffer = fs.readFileSync(filePath);
  const data = new Uint8Array(fileBuffer);
  const pdfDoc = await pdfjsLib.getDocument({ data, verbosity: 0 }).promise;
  const pageCount = pdfDoc.numPages;

  const extractedChunks: PolicyChunk[] = [];
  let chunkCounter = 0;
  let firstMeaningfulText = '';

  for (let p = 1; p <= pageCount; p++) {
    const page = await pdfDoc.getPage(p);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (pageText.length < 40) continue;
    if (!firstMeaningfulText && pageText.length > 80) {
      firstMeaningfulText = pageText.slice(0, 220);
    }

    const slices = chunkPageText(pageText);
    for (const slice of slices) {
      const sectionHint = detectSectionHint(slice);
      const tokens = tokenize(slice);
      extractedChunks.push({
        id: `${metaInput.id}_c${chunkCounter}`,
        policyId: metaInput.id,
        policyTitle: metaInput.title,
        category: metaInput.category,
        filename: metaInput.filename,
        pageNumber: p,
        chunkIndex: chunkCounter,
        sectionHint,
        text: slice,
        tokenCount: tokens.length,
      });
      chunkCounter++;
    }
  }

  const metadata: PolicyMetadata = {
    id: metaInput.id,
    filename: metaInput.filename,
    title: metaInput.title,
    insurer: metaInput.insurer,
    category: metaInput.category,
    region: metaInput.region,
    sourceType: metaInput.sourceType,
    fileSizeBytes: fileBuffer.byteLength,
    pageCount,
    chunkCount: extractedChunks.length,
    indexedAt: new Date().toISOString(),
    summary:
      metaInput.summary ||
      (firstMeaningfulText ? `${firstMeaningfulText}...` : 'Uploaded insurance policy PDF document.'),
  };

  return { metadata, chunks: extractedChunks };
}

function rebuildBm25Index(): void {
  const docCount = chunksStore.length;
  const df = new Map<string, number>();
  chunkTermFreqs = [];
  chunkLengths = [];
  let totalLen = 0;

  for (const chunk of chunksStore) {
    const tokens = tokenize(`${chunk.policyTitle} ${chunk.category} ${chunk.sectionHint} ${chunk.text}`);
    const tf = new Map<string, number>();
    for (const tok of tokens) {
      tf.set(tok, (tf.get(tok) ?? 0) + 1);
    }
    for (const uniqueTok of tf.keys()) {
      df.set(uniqueTok, (df.get(uniqueTok) ?? 0) + 1);
    }
    chunkTermFreqs.push(tf);
    chunkLengths.push(tokens.length);
    totalLen += tokens.length;
  }

  avgChunkLen = docCount > 0 ? totalLen / docCount : 100;
  invertedDocFreq = new Map();
  for (const [term, count] of df.entries()) {
    const idf = Math.log(1 + (docCount - count + 0.5) / (count + 0.5));
    invertedDocFreq.set(term, idf);
  }
}

function persistIndex(): void {
  fs.mkdirSync(path.dirname(INDEX_PATH), { recursive: true });
  const payload: PersistedIndex = {
    version: 1,
    policies: policiesStore,
    chunks: chunksStore,
  };
  fs.writeFileSync(INDEX_PATH, JSON.stringify(payload));
}

function loadEmbeddingsCache(): void {
  try {
    if (fs.existsSync(EMBEDDINGS_CACHE_PATH)) {
      const raw = fs.readFileSync(EMBEDDINGS_CACHE_PATH, 'utf-8');
      embeddingsCache = JSON.parse(raw) as Record<string, number[]>;
    }
  } catch {
    embeddingsCache = {};
  }
}

function saveEmbeddingsCache(): void {
  try {
    fs.mkdirSync(path.dirname(EMBEDDINGS_CACHE_PATH), { recursive: true });
    fs.writeFileSync(EMBEDDINGS_CACHE_PATH, JSON.stringify(embeddingsCache));
  } catch {
    // non-fatal cache write failure
  }
}

export async function ensureRagInitialized(): Promise<void> {
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    fs.mkdirSync(POLICIES_DIR, { recursive: true });
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    loadEmbeddingsCache();

    const preloadedFiles = fs.existsSync(POLICIES_DIR)
      ? fs.readdirSync(POLICIES_DIR).filter((f) => f.toLowerCase().endsWith('.pdf')).sort()
      : [];
    const uploadedFiles = fs.existsSync(UPLOADS_DIR)
      ? fs.readdirSync(UPLOADS_DIR).filter((f) => f.toLowerCase().endsWith('.pdf')).sort()
      : [];

    if (fs.existsSync(INDEX_PATH)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf-8')) as PersistedIndex;
        const indexedFilenames = new Set(parsed.policies.map((p) => p.filename));
        const allDiskMatch =
          preloadedFiles.every((f) => indexedFilenames.has(f)) &&
          uploadedFiles.every((f) => indexedFilenames.has(f));

        if (parsed.version === 1 && parsed.chunks.length > 0 && allDiskMatch) {
          policiesStore = parsed.policies;
          chunksStore = parsed.chunks;
          rebuildBm25Index();
          initialized = true;
          return;
        }
      } catch {
        // rebuild index from PDFs
      }
    }

    const nextPolicies: PolicyMetadata[] = [];
    const nextChunks: PolicyChunk[] = [];

    for (const filename of preloadedFiles) {
      const id = filename.replace(/\.pdf$/i, '');
      const info = KNOWN_POLICY_CATALOG[filename] ?? {
        title: filename.replace(/[-_]/g, ' ').replace(/\.pdf$/i, ''),
        category: 'General Insurance',
        region: 'Global',
        summary: 'Official insurance policy wording PDF.',
      };
      const { metadata, chunks } = await extractPdfToChunks(path.join(POLICIES_DIR, filename), {
        id,
        filename,
        title: info.title,
        insurer: 'AXA Insurance',
        category: info.category,
        region: info.region,
        sourceType: 'preloaded',
        summary: info.summary,
      });
      nextPolicies.push(metadata);
      nextChunks.push(...chunks);
    }

    for (const filename of uploadedFiles) {
      const id = filename.replace(/\.pdf$/i, '');
      const { metadata, chunks } = await extractPdfToChunks(path.join(UPLOADS_DIR, filename), {
        id,
        filename,
        title: filename.replace(/[-_]/g, ' ').replace(/\.pdf$/i, ''),
        insurer: 'Custom Policy',
        category: 'Uploaded Policy',
        region: 'Custom',
        sourceType: 'uploaded',
      });
      nextPolicies.push(metadata);
      nextChunks.push(...chunks);
    }

    policiesStore = nextPolicies;
    chunksStore = nextChunks;
    rebuildBm25Index();
    persistIndex();
    initialized = true;
  })();

  return initPromise;
}

export async function addUploadedPolicyPdf(
  originalName: string,
  buffer: Buffer,
  customMeta?: { title?: string; category?: string; insurer?: string }
): Promise<PolicyMetadata> {
  await ensureRagInitialized();

  const header = buffer.subarray(0, 5).toString('ascii');
  if (!header.startsWith('%PDF-')) {
    throw new Error('Invalid file format. Only valid PDF documents are supported.');
  }

  const safeBase = originalName
    .replace(/\.pdf$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'custom-policy';
  const shortHash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 6);
  const filename = `${safeBase}-${shortHash}.pdf`;
  const id = `${safeBase}-${shortHash}`;
  const destPath = path.resolve(UPLOADS_DIR, filename);
  if (!destPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid filename path.');
  }

  fs.writeFileSync(destPath, buffer);

  const { metadata, chunks } = await extractPdfToChunks(destPath, {
    id,
    filename,
    title: customMeta?.title?.trim() || originalName.replace(/\.pdf$/i, ''),
    insurer: customMeta?.insurer?.trim() || 'Custom Upload',
    category: customMeta?.category?.trim() || 'Uploaded Policy',
    region: 'Custom',
    sourceType: 'uploaded',
  });

  if (chunks.length === 0) {
    fs.unlinkSync(destPath);
    throw new Error('Could not extract searchable text from this PDF (it may be scanned images without OCR text).');
  }

  policiesStore = policiesStore.filter((p) => p.id !== id);
  chunksStore = chunksStore.filter((c) => c.policyId !== id);
  policiesStore.push(metadata);
  chunksStore.push(...chunks);

  rebuildBm25Index();
  persistIndex();
  return metadata;
}

export async function deleteUploadedPolicy(policyId: string): Promise<boolean> {
  await ensureRagInitialized();
  const target = policiesStore.find((p) => p.id === policyId);
  if (!target || target.sourceType !== 'uploaded') {
    return false;
  }
  const targetPath = path.resolve(UPLOADS_DIR, target.filename);
  if (targetPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(targetPath)) {
    fs.unlinkSync(targetPath);
  }
  policiesStore = policiesStore.filter((p) => p.id !== policyId);
  chunksStore = chunksStore.filter((c) => c.policyId !== policyId);
  rebuildBm25Index();
  persistIndex();
  return true;
}

export async function listPolicies(): Promise<PolicyMetadata[]> {
  await ensureRagInitialized();
  return policiesStore;
}

export async function getPolicyFilePath(policyId: string): Promise<{ path: string; filename: string } | null> {
  await ensureRagInitialized();
  const target = policiesStore.find((p) => p.id === policyId);
  if (!target) return null;
  const baseDir = target.sourceType === 'preloaded' ? POLICIES_DIR : UPLOADS_DIR;
  const resolved = path.resolve(baseDir, target.filename);
  if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
    return null;
  }
  return { path: resolved, filename: target.filename };
}

export async function getPolicyChunks(policyId: string, search?: string, limit = 60): Promise<PolicyChunk[]> {
  await ensureRagInitialized();
  let filtered = chunksStore.filter((c) => c.policyId === policyId);
  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    filtered = filtered.filter(
      (c) => c.text.toLowerCase().includes(q) || c.sectionHint.toLowerCase().includes(q)
    );
  }
  return filtered.slice(0, limit);
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

async function embedTexts(texts: string[]): Promise<number[][]> {
  const ai = getGeminiClient();
  const results = await Promise.all(
    texts.map(async (text) => {
      const resp = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: text,
      });
      return resp.embeddings?.[0]?.values ?? [];
    })
  );
  return results;
}

export async function retrieveRelevantChunks(
  query: string,
  options?: { policyId?: string; topK?: number; useEmbeddings?: boolean }
): Promise<{ chunks: RetrievedChunk[]; retrievalMode: 'hybrid-vector-bm25' | 'bm25-lexical' }> {
  await ensureRagInitialized();
  const topK = options?.topK ?? 8;
  const policyId = options?.policyId && options.policyId !== 'all' ? options.policyId : undefined;

  const queryTokens = tokenize(query);
  const k1 = 1.4;
  const b = 0.75;

  const bm25Candidates: Array<{ idx: number; score: number }> = [];

  for (let i = 0; i < chunksStore.length; i++) {
    const chunk = chunksStore[i];
    if (policyId && chunk.policyId !== policyId) continue;

    const tfMap = chunkTermFreqs[i];
    const docLen = chunkLengths[i];
    let score = 0;

    for (const qTok of queryTokens) {
      const tf = tfMap.get(qTok) ?? 0;
      if (tf === 0) continue;
      const idf = invertedDocFreq.get(qTok) ?? 0;
      const denom = tf + k1 * (1 - b + b * (docLen / avgChunkLen));
      score += idf * ((tf * (k1 + 1)) / denom);
    }

    // Small phrase & exclusion boost for exact policy terminology
    const lowerText = chunk.text.toLowerCase();
    const lowerQuery = query.toLowerCase();
    if (lowerQuery.length >= 6 && lowerText.includes(lowerQuery)) {
      score += 4.5;
    }
    if (/\b(exclusion|not covered|excess|limit|maximum|waiting period)\b/i.test(chunk.text)) {
      score *= 1.12;
    }

    if (score > 0 || policyId) {
      bm25Candidates.push({ idx: i, score });
    }
  }

  bm25Candidates.sort((a, bItem) => bItem.score - a.score);
  const shortlisted = bm25Candidates.slice(0, 24);

  if (shortlisted.length === 0 && chunksStore.length > 0) {
    // Fallback to leading chunks of filtered or general corpus
    for (let i = 0; i < chunksStore.length && shortlisted.length < topK; i++) {
      if (!policyId || chunksStore[i].policyId === policyId) {
        shortlisted.push({ idx: i, score: 0.1 });
      }
    }
  }

  const maxBm25 = shortlisted[0]?.score > 0 ? shortlisted[0].score : 1;

  // Stage 2: Dense semantic reranking via gemini-embedding-2 (with persistent cache)
  const shouldUseEmbeddings = (options?.useEmbeddings ?? true) && hasGeminiKey() && shortlisted.length > 0;
  if (shouldUseEmbeddings) {
    try {
      const [queryVec] = await embedTexts([query]);
      const uncachedChunks: PolicyChunk[] = [];
      for (const item of shortlisted) {
        const ch = chunksStore[item.idx];
        if (!embeddingsCache[ch.id]) {
          uncachedChunks.push(ch);
        }
      }

      if (uncachedChunks.length > 0) {
        const batchVectors = await embedTexts(
          uncachedChunks.map((c) => `${c.policyTitle} (${c.sectionHint}): ${c.text}`)
        );
        for (let i = 0; i < uncachedChunks.length; i++) {
          if (batchVectors[i] && batchVectors[i].length > 0) {
            embeddingsCache[uncachedChunks[i].id] = batchVectors[i];
          }
        }
        saveEmbeddingsCache();
      }

      const scored: RetrievedChunk[] = shortlisted.map((item) => {
        const ch = chunksStore[item.idx];
        const vec = embeddingsCache[ch.id];
        const semanticScore = vec && queryVec.length > 0 ? Math.max(0, cosineSimilarity(queryVec, vec)) : 0;
        const normBm25 = item.score / maxBm25;
        const combinedScore = 0.58 * semanticScore + 0.42 * normBm25;
        return {
          ...ch,
          bm25Score: Number(normBm25.toFixed(4)),
          semanticScore: Number(semanticScore.toFixed(4)),
          combinedScore: Number(combinedScore.toFixed(4)),
        };
      });

      scored.sort((a, bItem) => bItem.combinedScore - a.combinedScore);
      return {
        chunks: scored.slice(0, topK),
        retrievalMode: 'hybrid-vector-bm25',
      };
    } catch (err) {
      console.warn('Embedding rerank fallback to BM25:', err instanceof Error ? err.message : err);
    }
  }

  const fallbackScored: RetrievedChunk[] = shortlisted.slice(0, topK).map((item) => {
    const ch = chunksStore[item.idx];
    const normBm25 = item.score / maxBm25;
    return {
      ...ch,
      bm25Score: Number(normBm25.toFixed(4)),
      semanticScore: 0,
      combinedScore: Number(normBm25.toFixed(4)),
    };
  });

  return {
    chunks: fallbackScored,
    retrievalMode: 'bm25-lexical',
  };
}
