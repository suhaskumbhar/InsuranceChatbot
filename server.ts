import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { Type, ThinkingLevel } from '@google/genai';
import { getGeminiClient, hasGeminiKey, withGeminiRetry } from './server/geminiClient.ts';
import {
  addUploadedPolicyPdf,
  deleteUploadedPolicy,
  ensureRagInitialized,
  getPolicyChunks,
  getPolicyFilePath,
  listPolicies,
  retrieveRelevantChunks,
} from './server/ragEngine.ts';
import {
  addClaimRecord,
  deleteClaimRecord,
  listClaimRecords,
  updateClaimSignOff,
  type ClaimCitation,
} from './server/claimsStore.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

app.use(express.json({ limit: '2mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

function extractApiErrorMessage(err: unknown): { status: number; message: string } {
  if (err instanceof Error) {
    let msg = err.message || 'Unexpected server error';
    try {
      const parsed = JSON.parse(msg) as { error?: { code?: number; message?: string } };
      if (parsed?.error?.message) {
        msg = parsed.error.message;
      }
    } catch {
      // plain string error
    }
    if (msg.includes('GEMINI_API_KEY')) {
      return { status: 503, message: msg };
    }
    if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand')) {
      return {
        status: 503,
        message: 'The AI model is temporarily experiencing high demand. Please retry in a few seconds.',
      };
    }
    if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
      return {
        status: 429,
        message: 'Gemini API rate or quota limit reached. Please retry shortly or verify your API key tier.',
      };
    }
    if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
      return {
        status: 403,
        message: 'Gemini API key was rejected. Please verify GEMINI_API_KEY in environment settings.',
      };
    }
    return { status: 500, message: msg };
  }
  return { status: 500, message: 'Unexpected server error' };
}

// Health & Knowledge Base Summary
app.get('/api/health', async (_req, res) => {
  try {
    await ensureRagInitialized();
    const policies = await listPolicies();
    const totalPages = policies.reduce((acc, p) => acc + p.pageCount, 0);
    const totalChunks = policies.reduce((acc, p) => acc + p.chunkCount, 0);
    res.json({
      status: 'ok',
      aiConfigured: hasGeminiKey(),
      policyCount: policies.length,
      totalPages,
      totalChunks,
    });
  } catch (err) {
    const { status, message } = extractApiErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// List all indexed PDF policy documents
app.get('/api/policies', async (_req, res) => {
  try {
    const policies = await listPolicies();
    res.json({ policies });
  } catch (err) {
    const { status, message } = extractApiErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// Stream raw PDF file securely by policy ID
app.get('/api/policies/:id/pdf', async (req, res) => {
  try {
    const fileInfo = await getPolicyFilePath(req.params.id);
    if (!fileInfo) {
      res.status(404).json({ error: 'Policy document not found.' });
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${fileInfo.filename}"`);
    fs.createReadStream(fileInfo.path).pipe(res);
  } catch (err) {
    const { status, message } = extractApiErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// Inspect / search extracted chunks for a given policy
app.get('/api/policies/:id/chunks', async (req, res) => {
  try {
    const search = typeof req.query.q === 'string' ? req.query.q : undefined;
    const chunks = await getPolicyChunks(req.params.id, search, 80);
    res.json({ chunks });
  } catch (err) {
    const { status, message } = extractApiErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// Upload & index a custom PDF policy document
app.post('/api/policies/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No PDF file provided.' });
      return;
    }
    const title = typeof req.body?.title === 'string' ? req.body.title : undefined;
    const category = typeof req.body?.category === 'string' ? req.body.category : undefined;
    const insurer = typeof req.body?.insurer === 'string' ? req.body.insurer : undefined;

    const metadata = await addUploadedPolicyPdf(req.file.originalname, req.file.buffer, {
      title,
      category,
      insurer,
    });
    res.status(201).json({ policy: metadata });
  } catch (err) {
    const { status, message } = extractApiErrorMessage(err);
    res.status(status === 500 ? 400 : status).json({ error: message });
  }
});

// Delete a user-uploaded PDF policy
app.delete('/api/policies/:id', async (req, res) => {
  try {
    const deleted = await deleteUploadedPolicy(req.params.id);
    if (!deleted) {
      res.status(400).json({ error: 'Only custom uploaded policies can be removed, or policy was not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    const { status, message } = extractApiErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// Multi-turn RAG Policy & Customer Support Chat
app.post('/api/chat', async (req, res) => {
  try {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const policyId = typeof req.body?.policyId === 'string' ? req.body.policyId.trim() : 'all';
    const history = Array.isArray(req.body?.history) ? req.body.history : [];

    if (!message || message.length > 4000) {
      res.status(400).json({ error: 'Please provide a valid question (max 4,000 characters).' });
      return;
    }

    const { chunks, retrievalMode } = await retrieveRelevantChunks(message, {
      policyId,
      topK: 7,
      useEmbeddings: true,
    });

    const citations: ClaimCitation[] = chunks.map((c, idx) => ({
      index: idx + 1,
      chunkId: c.id,
      policyId: c.policyId,
      policyTitle: c.policyTitle,
      filename: c.filename,
      pageNumber: c.pageNumber,
      sectionHint: c.sectionHint,
      text: c.text,
      combinedScore: c.combinedScore,
    }));

    const contextBlock = citations
      .map(
        (c) =>
          `[Source ${c.index}] Policy: "${c.policyTitle}" | File: ${c.filename} | Page: ${c.pageNumber} | Section: ${c.sectionHint}\nExcerpt: ${c.text}`
      )
      .join('\n\n---\n\n');

    const recentHistoryText = history
      .slice(-6)
      .filter(
        (h: unknown): h is { role: string; text: string } =>
          typeof h === 'object' &&
          h !== null &&
          typeof (h as { role?: unknown }).role === 'string' &&
          typeof (h as { text?: unknown }).text === 'string'
      )
      .map((h: { role: string; text: string }) => `${h.role === 'user' ? 'User' : 'Associate AI'}: ${h.text}`)
      .join('\n');

    const ai = getGeminiClient();
    const prompt = `Conversation History:
${recentHistoryText || '(New conversation)'}

Retrieved Policy Clauses:
${contextBlock}

Current Question:
${message}`;

    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are an experienced Senior Insurance Claims & Policy Associate AI grounded strictly in the provided AXA policy wording excerpts. ' +
            'Answer accurately, clearly, and concisely for either an internal claims associate or a customer inquiry. ' +
            'Always cite exact policy documents using inline tags like [Source 1], [Source 2] whenever stating coverage limits, exclusions, excesses, waiting periods, or claim procedures. ' +
            'If the retrieved excerpts do not explicitly contain an answer, state clearly what is missing and avoid inventing policy limits or terms. ' +
            'Format cleanly with short paragraphs and bullet points where helpful.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );

    const answer = response.text?.trim();
    if (!answer) {
      throw new Error('Model returned an empty response.');
    }

    res.json({
      answer,
      citations,
      retrievalMode,
    });
  } catch (err) {
    const { status, message } = extractApiErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// Automated Claim Verification against Policy PDFs
app.post('/api/claims/verify', async (req, res) => {
  try {
    const customerName = typeof req.body?.customerName === 'string' ? req.body.customerName.trim() : 'Policyholder';
    const policyNumber = typeof req.body?.policyNumber === 'string' ? req.body.policyNumber.trim() : 'AXA-POL-000';
    const policyId = typeof req.body?.policyId === 'string' ? req.body.policyId.trim() : 'all';
    const claimCategory = typeof req.body?.claimCategory === 'string' ? req.body.claimCategory.trim() : 'General Claim';
    const incidentDate = typeof req.body?.incidentDate === 'string' ? req.body.incidentDate.trim() : '';
    const claimedAmount = Number(req.body?.claimedAmount ?? 0);
    const currency = typeof req.body?.currency === 'string' ? req.body.currency.trim() : 'GBP';
    const incidentDescription =
      typeof req.body?.incidentDescription === 'string' ? req.body.incidentDescription.trim() : '';
    const customerNotes = typeof req.body?.customerNotes === 'string' ? req.body.customerNotes.trim() : '';

    if (!incidentDescription || incidentDescription.length < 15) {
      res.status(400).json({ error: 'Please provide an incident description of at least 15 characters.' });
      return;
    }
    if (!Number.isFinite(claimedAmount) || claimedAmount < 0) {
      res.status(400).json({ error: 'Please enter a valid non-negative claimed amount.' });
      return;
    }

    const policies = await listPolicies();
    const selectedPolicy = policies.find((p) => p.id === policyId);
    const policyTitle = selectedPolicy ? selectedPolicy.title : 'All Indexed AXA Policies';

    const ragQuery = `${claimCategory} ${incidentDescription} ${customerNotes} covered perils exclusions excess limits conditions claims`;
    const { chunks, retrievalMode } = await retrieveRelevantChunks(ragQuery, {
      policyId,
      topK: 9,
      useEmbeddings: true,
    });

    const citations: ClaimCitation[] = chunks.map((c, idx) => ({
      index: idx + 1,
      chunkId: c.id,
      policyId: c.policyId,
      policyTitle: c.policyTitle,
      filename: c.filename,
      pageNumber: c.pageNumber,
      sectionHint: c.sectionHint,
      text: c.text,
      combinedScore: c.combinedScore,
    }));

    const contextBlock = citations
      .map(
        (c) =>
          `[Source ${c.index}] Policy: "${c.policyTitle}" | Page: ${c.pageNumber} | Section: ${c.sectionHint}\n${c.text}`
      )
      .join('\n\n---\n\n');

    const ai = getGeminiClient();
    const prompt = `Evaluate this insurance claim strictly against the retrieved policy wording excerpts below.

CLAIM SUBMISSION DETAILS:
- Customer Name: ${customerName}
- Policy Number: ${policyNumber}
- Target Policy Scope: ${policyTitle}
- Claim Category: ${claimCategory}
- Incident Date: ${incidentDate || 'Not provided'}
- Claimed Amount: ${currency} ${claimedAmount.toLocaleString('en-US')}
- Incident Description: ${incidentDescription}
- Supporting Notes / Context: ${customerNotes || 'None provided'}

RETRIEVED POLICY WORDING EXCERPTS:
${contextBlock}`;

    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are an automated Insurance Claims Adjudication & Verification Engine assisting a licensed claims associate. ' +
            'Verify whether the submitted claim is covered, conditionally covered (pending documents/excess), or excluded based ONLY on the retrieved policy excerpts. ' +
            'Cite sources accurately as [Source N] in your reasoning. Never fabricate limits or exclusions not present in the excerpts; if a limit depends on the policy schedule, explicitly state "Subject to Policy Schedule" and quote any standard sub-limit found in the wording. ' +
            'Draft a polite, clear, empathetic customer communication ready for the associate to send.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              verdict: {
                type: Type.STRING,
                description: 'Must be one of: APPROVED, CONDITIONAL, DECLINED, NEEDS_INFO',
              },
              confidence: {
                type: Type.STRING,
                description: 'Must be one of: High, Medium, Low',
              },
              coverageStatus: {
                type: Type.STRING,
                description: 'One concise sentence summarizing insured peril coverage status.',
              },
              applicableExcess: {
                type: Type.STRING,
                description: 'Policy excess/deductible details found in the wording, or Subject to Policy Schedule.',
              },
              coverageLimit: {
                type: Type.STRING,
                description: 'Maximum payout/sub-limit stated in the retrieved clauses, or Subject to Policy Schedule.',
              },
              exclusionChecks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    clauseTitle: { type: Type.STRING },
                    status: { type: Type.STRING, description: 'Clear, Triggered, or Verify' },
                    explanation: { type: Type.STRING },
                    citationIndex: { type: Type.INTEGER },
                  },
                  required: ['clauseTitle', 'status', 'explanation', 'citationIndex'],
                },
              },
              requiredDocuments: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              associateReasoning: {
                type: Type.STRING,
                description: 'Detailed internal claims associate audit notes citing [Source N].',
              },
              customerDraftReply: {
                type: Type.STRING,
                description: 'Professional, empathetic email/chat reply addressed to the customer.',
              },
            },
            required: [
              'verdict',
              'confidence',
              'coverageStatus',
              'applicableExcess',
              'coverageLimit',
              'exclusionChecks',
              'requiredDocuments',
              'associateReasoning',
              'customerDraftReply',
            ],
          },
        },
      })
    );

    const rawJson = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawJson) as {
      verdict: 'APPROVED' | 'CONDITIONAL' | 'DECLINED' | 'NEEDS_INFO';
      confidence: 'High' | 'Medium' | 'Low';
      coverageStatus: string;
      applicableExcess: string;
      coverageLimit: string;
      exclusionChecks: Array<{
        clauseTitle: string;
        status: 'Clear' | 'Triggered' | 'Verify';
        explanation: string;
        citationIndex: number;
      }>;
      requiredDocuments: string[];
      associateReasoning: string;
      customerDraftReply: string;
    };

    const allowedVerdicts = new Set(['APPROVED', 'CONDITIONAL', 'DECLINED', 'NEEDS_INFO']);
    const normalizedVerdict = allowedVerdicts.has(parsed.verdict) ? parsed.verdict : 'NEEDS_INFO';

    const claimRecord = addClaimRecord({
      customerName,
      policyNumber,
      policyId,
      policyTitle,
      claimCategory,
      incidentDate: incidentDate || new Date().toISOString().slice(0, 10),
      claimedAmount,
      currency,
      incidentDescription,
      verdict: normalizedVerdict,
      confidence: parsed.confidence || 'Medium',
      coverageStatus: parsed.coverageStatus,
      applicableExcess: parsed.applicableExcess,
      coverageLimit: parsed.coverageLimit,
      exclusionChecks: Array.isArray(parsed.exclusionChecks) ? parsed.exclusionChecks : [],
      requiredDocuments: Array.isArray(parsed.requiredDocuments) ? parsed.requiredDocuments : [],
      associateReasoning: parsed.associateReasoning,
      customerDraftReply: parsed.customerDraftReply,
      citations,
      retrievalMode,
    });

    res.json({ claimRecord });
  } catch (err) {
    const { status, message } = extractApiErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// Claims Audit Log endpoints
app.get('/api/claims', (_req, res) => {
  res.json({ claims: listClaimRecords() });
});

app.patch('/api/claims/:id', (req, res) => {
  const allowedSignOff = new Set(['Pending Review', 'Approved', 'Declined', 'Escalated']);
  const signOff = req.body?.associateSignOff;
  const note = typeof req.body?.associateNote === 'string' ? req.body.associateNote.trim() : '';

  if (!allowedSignOff.has(signOff)) {
    res.status(400).json({ error: 'Invalid associate sign-off status.' });
    return;
  }
  const updated = updateClaimSignOff(req.params.id, signOff, note);
  if (!updated) {
    res.status(404).json({ error: 'Claim record not found.' });
    return;
  }
  res.json({ claim: updated });
});

app.delete('/api/claims/:id', (req, res) => {
  const ok = deleteClaimRecord(req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Claim record not found.' });
    return;
  }
  res.json({ deleted: true });
});

async function startServer() {
  // Pre-warm RAG PDF index on boot
  await ensureRagInitialized();

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ClaimLens server listening on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ClaimLens server:', err);
  process.exit(1);
});
