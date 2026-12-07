# ClaimLens — Insurance Claims Verification & Policy RAG Workbench

An end-to-end **Retrieval-Augmented Generation (RAG)** claims adjudication and customer support workbench built for insurance domain associates. It automates claim verification, coverage & exclusion checks, excess/limit lookups, and customer response drafting across **10 official AXA Insurance policy PDFs** (580 pages, 2,075 indexed clauses), with support for uploading additional custom company policy PDFs.

## Key Features

- **Automated Claim Verifier**: Submit claim details (peril, claimed amount, incident description, adjuster notes) to verify coverage against retrieved PDF clauses using structured JSON adjudication (`APPROVED`, `CONDITIONAL`, `NEEDS_INFO`, `DECLINED`), exclusion checks, applicable excess/limits, and a ready-to-send customer reply.
- **Policy & Customer RAG Chat**: Multi-turn conversational assistant grounded strictly in the 10 AXA PDFs with clickable inline citations (`[Source N] · Page X`) and a side-by-side **Retrieved Policy Clauses** inspector.
- **Hybrid Retrieval Pipeline**: Two-stage retrieval combining BM25 lexical scoring (for exact policy terms, monetary limits, and exclusion keywords) with dense semantic reranking via `gemini-embedding-2` and `gemini-4-hydrogen` synthesis.
- **Policy Library & Custom PDF Upload**: Browse all 10 preloaded AXA policy PDFs, search inside extracted page chunks, open original PDFs inline, or upload your own organization's policy PDFs directly from the UI.
- **Claims Audit Log**: Track all verified claims and record final human-in-the-loop associate sign-offs (`Approved`, `Escalated`, `Declined`).

## Included AXA Policy Corpus (`data/policies/`)

1. `01-axa-home-insurance-policy.pdf` — Home & Contents (58 pages)
2. `02-axa-home-extra-policy.pdf` — Home Extra Booklet (50 pages)
3. `03-axa-car-insurance-policy.pdf` — Car & Motor Policy (51 pages)
4. `04-axa-travel-insurance-policy.pdf` — B2C Travel Insurance (44 pages)
5. `05-axa-business-health-handbook.pdf` — Business Health Select Handbook (48 pages)
6. `06-axa-offices-surgeries-commercial.pdf` — Commercial Offices & Surgeries (84 pages)
7. `07-axa-landlords-commercial-residential.pdf` — Commercial & Residential Landlords (105 pages)
8. `08-axa-property-investors-protection.pdf` — Property Investors Protection Plan (68 pages)
9. `09-axa-contractors-choice-liability.pdf` — Contractors Choice Liability (40 pages)
10. `10-axa-professional-indemnity-business.pdf` — Professional Indemnity Business (32 pages)

## Local Development

```bash
npm install
cp .env.example .env
# Add your GEMINI_API_KEY in .env
npm run dev
```

Open `http://localhost:3000`.

## Deploying to GitHub & Render.com

1. Push this repository to GitHub (the 10 AXA PDFs in `data/policies/` and prebuilt `data/rag-index.json` are included so cold starts are instant).
2. On [Render.com](https://dashboard.render.com), choose **New + -> Blueprint** (using `render.yaml`) or **New + -> Web Service** connected to your GitHub repo:
   - **Runtime**: Node (22.18+)
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
3. Add the environment variable `GEMINI_API_KEY` in the Render dashboard and deploy.
