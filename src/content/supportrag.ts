import type { DiagramSpec } from "@/components/diagram/types";

/**
 * SupportRAG featured project (PHASES.md · Phase 3).
 * Rules: numbers only from PHASES.md §11; it's a DEV deployment on AKS —
 * never call it "production", never quote p50/p95.
 */
export const supportRag = {
  eyebrow: "Featured project",
  title: "SupportRAG",
  meta: "Personal project · Oct 2026 · Open code on GitHub",
  summary:
    "A citation-grounded troubleshooting copilot over ~540 pages of Kubernetes, PostgreSQL, Kafka and GitHub Actions docs and Stack Overflow answers. It refuses with “No documented fix found” when the docs don't have the answer.",
  /** Rendered as: lead + before + <link to the production RAG case study> + after. */
  why: {
    lead: "The next step after my production RAG.",
    before: "At Honeywell I built the ",
    link: "Field Engineer RAG Assistant",
    linkSlug: "production-rag",
    after: " that 150+ field engineers rely on. SupportRAG is where I push further on retrieval, guardrails and evals.",
  },
  evalNote:
    "108 questions: 70 for tuning, 38 held out and run once · LLM-as-judge from a different model family (29/30 agreement with AI-assisted reference labels) · Wilson CIs · failure taxonomy (retrieval miss, generation error, verifier false refusal, unsafe claim).",

  video: {
    mp4: "/videos/supportrag.mp4",
    webm: "/videos/supportrag.webm",
    poster: "/videos/supportrag-poster.webp",
    label: "supportrag · dev",
    title: "SupportRAG demo: a cited answer, access levels, and a refusal",
  },

  /** `value` is animated by CountUp; `from` is shown before it, static. */
  metrics: [
    {
      value: "78.9%",
      label: "accuracy on held-out questions",
      detail: "30/38, run once · 95% CI 63.7–88.9%",
    },
    {
      from: "45%",
      value: "82.5%",
      label: "accuracy while tuning",
      detail: "Same 40 dev questions · after swapping the NLI verifier for an LLM claim check",
    },
    {
      value: "12",
      suffix: "/ 12",
      label: "unanswerable questions refused",
      detail: "On the holdout: says “no documented fix” instead of guessing",
    },
    {
      value: "~79 ms",
      label: "median search time",
      detail: "Vector + keyword search · built on free tools and tiers",
    },
  ],

  stack: ["Python", "FastAPI", "Next.js", "Qdrant", "BM25 / RRF", "bge-small", "Groq (gpt-oss)", "Qwen2.5", "Docker", "AKS (dev)", "JWT"],

  links: {
    repo: "https://github.com/Gaurav12341/SupportRAG",
    evals: "https://github.com/Gaurav12341/SupportRAG#results",
  },

  /**
   * "What I tried and turned off": reasons from the repo's docs/DECISIONS.md,
   * `measured` from docs/RESULTS.md (tuning questions). `bar` values share one
   * scale per card; `verdict` is for the number shown, not the whole idea.
   */
  decisions: [
    {
      name: "Cross-encoder reranker",
      why: "Moved some questions up and others down with no clear win, and added seconds of CPU time to every search.",
      measured: { metric: "Search time on CPU", before: "125 ms", after: "3,197 ms", bar: [125, 3197], verdict: "worse" },
    },
    {
      name: "bge-m3 embeddings",
      why: "Better retrieval scores, but end-to-end answers didn't change, and it's a far heavier model to index and serve on CPU.",
      measured: { metric: "Evidence reaching the answer", before: "81.0%", after: "76.7%", bar: [81, 76.7], verdict: "worse" },
    },
    {
      name: "Heading-aware chunking",
      why: "Produced many more, smaller chunks; several from one page crowded the top-10 results and recall went down.",
      measured: { metric: "Right page in the top 5", before: "90.4%", after: "80.8%", bar: [90.4, 80.8], verdict: "worse" },
    },
    {
      name: "HyDE / query rewriting",
      why: "Slightly better recall, but the evidence gain was within noise. Not worth an extra LLM call per question.",
      measured: { metric: "Evidence reaching the answer", before: "63.5%", after: "65.4%", bar: [63.5, 65.4], verdict: "flat" },
    },
    {
      name: "Contextual chunk prefix",
      why: "Evidence in context stayed the same while ranking quality dipped. Mixed result, so it stayed off.",
      measured: { metric: "Ranking quality (MRR)", before: "0.890", after: "0.842", bar: [0.89, 0.842], verdict: "worse" },
    },
    {
      name: "Recursive chunking",
      why: "Also tried alongside the other chunking variants; recall fell, so plain fixed-size chunks stayed.",
      measured: { metric: "Right passage in the top 10", before: "75.0%", after: "71.2%", bar: [75, 71.2], verdict: "worse" },
    },
    {
      name: "Agentic retry loop",
      why: "Built and measured on the dev set: no gain, plus extra tokens for every retried question. Switched off.",
      measured: { metric: "Answer accuracy, 40 dev questions", before: "82.5%", after: "80.0%", bar: [82.5, 80], verdict: "worse" },
    },
  ],
  kept: "Kept: a stronger writer and a wider context window.",
} as const;

/* ── Pipeline diagram ─────────────────────────────────────────────────── */

const ROW1 = 70;
const BM25_Y = 160;
const ROW2 = 250;
const ROW3 = 380;
const ROW4 = 465;

/**
 * SupportRAG pipeline. Every node has a `failure`: clicking it "breaks" that
 * stage, shows how far the failure spreads, and what fixes it. `status:
 * "built"` only where SupportRAG really does the fix. HyDE and the reranker
 * were tried and switched off (see `decisions` above), so they hang off the
 * pipeline as faded side branches rather than sitting in the flow.
 */
export const supportRagDiagram: DiagramSpec = {
  summary:
    "SupportRAG pipeline. Offline: documents are parsed, cleaned, masked for PII and secrets, chunked with access labels, embedded with bge-small into a Qdrant vector database, and indexed in BM25. Per question: hybrid search with an access filter, RRF fusion, parent-section expansion, a schema-constrained writer, a claim checker, output guardrails, and a FastAPI plus Next.js UI that shows citations. A local Qwen2.5 model is the failsafe writer. HyDE and a cross-encoder reranker were tried and switched off.",
  viewBox: "0 0 1200 500",
  nodeW: 160,
  nodeH: 56,
  nodes: [
    // offline ingestion (left → right)
    {
      id: "ingest", label: "Parse docs", sub: "~540 pages", kind: "source", x: 100, y: ROW1,
      note: "Kubernetes, PostgreSQL, Kafka and GitHub Actions docs plus Stack Overflow answers, parsed to text.",
      failure: { breaks: "Tables and code blocks come out mangled, so commands lose their flags.", sample: "kubectl rollout restart   ← which deployment?", fix: "A structure-aware parser, and spot-checked samples after every crawl.", status: "practice" },
    },
    {
      id: "clean", label: "Clean", sub: "+ exact dedup", kind: "service", x: 300, y: ROW1,
      note: "Cleans pages and drops exact duplicates before anything is indexed.",
      failure: { breaks: "The same passage fills all ten search results and crowds out the rest.", fix: "Remove duplicates before indexing.", status: "built" },
    },
    {
      id: "mask", label: "Mask", sub: "PII + secrets", kind: "guard", x: 500, y: ROW1,
      note: "Masks secrets and personal data at ingestion, so they can never be retrieved.",
      failure: { breaks: "API keys or personal data leak straight into answers.", sample: "Set GITHUB_TOKEN=ghp_8sK2…", fix: "Mask at ingestion, then check again on output.", status: "built" },
    },
    {
      id: "chunk", label: "Chunk", sub: "500 tok + access", kind: "service", x: 700, y: ROW1,
      note: "500-token chunks tagged with product, license and a 3-level access label.",
      failure: { breaks: "Procedures get split mid-step, so answers stop halfway.", sample: "1. Drain the node.  2. …", fix: "Chunk size tuned on the eval set, plus parent-section expansion.", status: "built" },
    },
    {
      id: "embed", label: "Embed", sub: "bge-small", kind: "model", x: 900, y: ROW1,
      note: "Small local embedding model. Free to run on CPU.",
      failure: { breaks: "Index and questions use different models, so search returns noise.", fix: "Store the model id with the index and check it on startup.", status: "built" },
    },
    {
      id: "vdb", label: "Vector DB", sub: "Qdrant", kind: "db", x: 1100, y: ROW1,
      note: "bge-small vectors in Qdrant, for meaning-based search.",
      failure: { breaks: "A missing or stale index: every question gets nothing back.", sample: "No documented fix found.", fix: "Check the collection on startup, and make rebuilds safe to re-run.", status: "practice" },
    },
    {
      id: "bm25", label: "BM25", sub: "keyword index", kind: "db", x: 980, y: BM25_Y,
      note: "Keyword index, for exact terms the vectors blur.",
      failure: { breaks: "Exact error codes like CrashLoopBackOff get missed.", fix: "Hybrid search: keyword and vector results together.", status: "built" },
    },
    // per question (right → left)
    {
      id: "q", label: "Question", sub: "JWT user", kind: "human", x: 1100, y: ROW3, w: 150,
      note: "JWT login. A prompt-injection guard and a follow-up rewriter run first; role and license decide what the user can read.",
      failure: { breaks: "Prompt injection: “ignore previous instructions and…”", fix: "An input guard, and access is never decided by the prompt.", status: "built" },
    },
    {
      id: "hyde", label: "HyDE", sub: "tried · off", kind: "llm", x: 1100, y: ROW4, w: 150, off: true,
      note: "Writes a hypothetical answer first, then searches with it.",
      failure: { breaks: "Slightly better recall, but no more evidence reached the answer, for an extra LLM call per question.", fix: "Measured on the dev set and switched off.", status: "off" },
    },
    {
      id: "fuse", label: "RRF fuse", sub: "+ access filter", kind: "service", x: 1100, y: ROW2,
      note: "Both searches run with the access filter; reciprocal rank fusion merges them. A poisoned-chunk scanner drops injected text.",
      failure: { breaks: "Filtering after ranking leaks restricted docs, or returns nothing.", fix: "Apply the access filter to both searches before ranking.", status: "built" },
    },
    {
      id: "rerank", label: "Reranker", sub: "tried · off", kind: "model", x: 900, y: ROW3, w: 150, off: true,
      note: "A cross-encoder that reorders search results.",
      failure: { breaks: "Moved some questions up and others down with no clear win, and added seconds of CPU per search.", fix: "Measured and switched off.", status: "off" },
    },
    {
      id: "expand", label: "Expand", sub: "parent section", kind: "service", x: 900, y: ROW2,
      note: "Hits are widened to their parent section so the writer sees full context.",
      failure: { breaks: "The writer sees half a procedure and guesses the rest.", fix: "Parent-section expansion with a token cap.", status: "built" },
    },
    {
      id: "writer", label: "Writer", sub: "gpt-oss-120b", kind: "llm", x: 700, y: ROW2,
      note: "Groq gpt-oss-120b, JSON-schema constrained: returns kind, coverage and per-point citations.",
      failure: { breaks: "Made-up steps, missing citations, or broken JSON.", sample: "3. Run fix-cluster.sh   [no source]", fix: "Schema-constrained output: cite it or refuse.", status: "built" },
    },
    {
      id: "failsafe", label: "Qwen2.5", sub: "local failsafe", kind: "llm", x: 700, y: ROW3, w: 150,
      note: "Local model on the failsafe path.",
      failure: { breaks: "Groq is down or rate-limited, so there's no answer at all.", fix: "Fall back to a local model.", status: "built" },
    },
    {
      id: "check", label: "Claim check", sub: "gpt-oss-20b", kind: "llm", x: 500, y: ROW2,
      note: "gpt-oss-20b labels every claim supported, partial or unsupported against the cited passages.",
      failure: { breaks: "An unsupported claim is shown as fact.", fix: "Check each claim against its passage and drop the unsupported ones.", status: "built" },
    },
    {
      id: "guard", label: "Guardrails", sub: "output safety", kind: "guard", x: 300, y: ROW2,
      note: "Secret masking and destructive-command warnings before anything is shown.",
      failure: { breaks: "A destructive command is shown with no warning.", sample: "DROP TABLE users;", fix: "Pattern-based warnings on destructive commands.", status: "built" },
    },
    {
      id: "ui", label: "API + UI", sub: "FastAPI · Next.js", kind: "client", x: 100, y: ROW2,
      note: "Answer with clickable citations, or “No documented fix found.”",
      failure: { breaks: "A refusal looks like a crash, so users retry or give up.", fix: "A clear “no documented fix” state.", status: "built" },
    },
  ],
  edges: [
    { from: "ingest", to: "clean" },
    { from: "clean", to: "mask" },
    { from: "mask", to: "chunk" },
    { from: "chunk", to: "embed" },
    { from: "embed", to: "vdb" },
    { from: "chunk", to: "bm25" },
    { from: "vdb", to: "fuse" },
    { from: "bm25", to: "fuse" },
    { from: "q", to: "fuse" },
    { from: "q", to: "hyde", muted: true },
    { from: "fuse", to: "rerank", muted: true },
    { from: "fuse", to: "expand" },
    { from: "expand", to: "writer" },
    { from: "writer", to: "check" },
    { from: "expand", to: "failsafe", style: "dashed" },
    { from: "failsafe", to: "check", style: "dashed" },
    { from: "check", to: "guard" },
    { from: "guard", to: "ui" },
  ],
  steps: [
    {
      title: "Ingest",
      body: "~540 public pages are parsed, cleaned and deduplicated, with PII and secrets masked before anything is stored.",
      highlight: ["ingest", "clean", "mask", "ingest->clean", "clean->mask"],
    },
    {
      title: "Index",
      body: "500-token chunks get an access label, are embedded with bge-small into Qdrant, and go into a BM25 keyword index too.",
      highlight: ["mask", "chunk", "embed", "vdb", "bm25", "mask->chunk", "chunk->embed", "embed->vdb", "chunk->bm25"],
    },
    {
      title: "Retrieve",
      body: "Dense and BM25 search both run with the user's access filter; RRF merges them and hits expand to their parent section. Median search: ~79 ms.",
      highlight: ["q", "vdb", "bm25", "fuse", "expand", "q->fuse", "vdb->fuse", "bm25->fuse", "fuse->expand"],
    },
    {
      title: "Write + verify",
      body: "A schema-constrained writer drafts cited steps; a smaller model checks every claim against the passages. Local Qwen2.5 is the failsafe.",
      highlight: ["expand", "writer", "check", "failsafe", "expand->writer", "writer->check", "expand->failsafe", "failsafe->check"],
    },
    {
      title: "Guard + serve",
      body: "Output guardrails run last, then the UI shows the answer with citations, or refuses if the docs have no fix.",
      highlight: ["check", "guard", "ui", "check->guard", "guard->ui"],
    },
  ],
};
