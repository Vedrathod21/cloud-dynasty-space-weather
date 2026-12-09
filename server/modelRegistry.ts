/**
 * CLOUD DYNASTY — Open-Weight Model Registry
 *
 * Curated from the operator's model list. Design rule: the deterministic
 * scientific engine (NOAA scales, GOES classes, Kp) produces every number.
 * Models only (a) narrate those numbers and (b) retrieve glossary context.
 * A model can therefore reduce latency / quota dependence, but it cannot
 * make the underlying telemetry more accurate. No benchmark numbers are
 * stored here on purpose: measure on your own hardware (see /api/models).
 */

export type ModelTask = 'explain' | 'embed' | 'vision' | 'speech-to-text' | 'text-to-speech' | 'code';
export type ModelTier = 'edge' | 'small' | 'medium' | 'large';
export type Verification = 'LISTED_BY_OPERATOR' | 'UNVERIFIED_NAME';
/** Whether the Ollama tag was seen in a public Ollama library listing on 2026-12-09. */
export type TagEvidence = 'OLLAMA_LIBRARY_SEEN' | 'NOT_CONFIRMED';

export interface RegisteredModel {
  id: string;
  family: string;
  vendor: string;
  task: ModelTask;
  tier: ModelTier;
  /** Approximate parameter count in billions when well known; null otherwise. */
  paramsB: number | null;
  /** License must be checked by the operator before commercial use. */
  licenseNote: string;
  /** Typical Ollama tag, if one is commonly used. Operator must confirm locally. */
  ollamaTag: string | null;
  verification: Verification;
  tagEvidence: TagEvidence;
  rationale: string;
}

const LIC = 'Check upstream license before commercial use';

export const MODEL_REGISTRY: readonly RegisteredModel[] = [
  // ---- Explainer (short grounded JSON narration) -------------------------
  { id: 'qwen3-8b', family: 'Qwen3', vendor: 'Alibaba', task: 'explain', tier: 'small', paramsB: 8, licenseNote: LIC, ollamaTag: 'qwen3:8b', verification: 'LISTED_BY_OPERATOR', tagEvidence: 'OLLAMA_LIBRARY_SEEN', rationale: 'Laptop-class size. Emits <think> reasoning; client strips it. Quality on this task NOT measured.' },
  { id: 'llama-3.1-8b', family: 'Llama 3.1', vendor: 'Meta', task: 'explain', tier: 'small', paramsB: 8, licenseNote: 'Llama community license', ollamaTag: 'llama3.1:8b', verification: 'LISTED_BY_OPERATOR', tagEvidence: 'OLLAMA_LIBRARY_SEEN', rationale: 'Widely supported baseline. Quality on this task NOT measured.' },
  { id: 'phi-4-mini', family: 'Phi-4-mini', vendor: 'Microsoft', task: 'explain', tier: 'edge', paramsB: 3.8, licenseNote: LIC, ollamaTag: 'phi4-mini', verification: 'LISTED_BY_OPERATOR', tagEvidence: 'NOT_CONFIRMED', rationale: 'Small footprint for CPU-only hosts. Tag unconfirmed; quality NOT measured.' },
  { id: 'gemma-3-4b', family: 'Gemma 3', vendor: 'Google', task: 'explain', tier: 'edge', paramsB: 4, licenseNote: 'Gemma terms of use', ollamaTag: 'gemma3:4b', verification: 'LISTED_BY_OPERATOR', tagEvidence: 'OLLAMA_LIBRARY_SEEN', rationale: 'Low-memory option; multilingual claims untested here. Quality NOT measured.' },
  { id: 'gpt-oss-20b', family: 'gpt-oss', vendor: 'OpenAI', task: 'explain', tier: 'medium', paramsB: 20, licenseNote: 'Apache-2.0 (verify)', ollamaTag: 'gpt-oss:20b', verification: 'LISTED_BY_OPERATOR', tagEvidence: 'OLLAMA_LIBRARY_SEEN', rationale: 'Larger option when a GPU is present. Quality NOT measured.' },
  { id: 'llama-3.3-70b', family: 'Llama 3.3', vendor: 'Meta', task: 'explain', tier: 'large', paramsB: 70, licenseNote: 'Llama community license', ollamaTag: 'llama3.3:70b', verification: 'LISTED_BY_OPERATOR', tagEvidence: 'OLLAMA_LIBRARY_SEEN', rationale: 'Server-class only. Quality NOT measured.' },
  // ---- Embeddings / retrieval over glossary + docs -----------------------
  { id: 'bge-m3', family: 'BGE-M3', vendor: 'BAAI', task: 'embed', tier: 'small', paramsB: null, licenseNote: LIC, ollamaTag: 'bge-m3', verification: 'LISTED_BY_OPERATOR', tagEvidence: 'OLLAMA_LIBRARY_SEEN', rationale: 'Multilingual (English/Hindi) glossary retrieval.' },
  { id: 'nomic-embed-text', family: 'Nomic Embed Text', vendor: 'Nomic', task: 'embed', tier: 'edge', paramsB: null, licenseNote: LIC, ollamaTag: 'nomic-embed-text', verification: 'LISTED_BY_OPERATOR', tagEvidence: 'NOT_CONFIRMED', rationale: 'Very light English retrieval.' },
  { id: 'all-minilm-l6-v2', family: 'all-MiniLM-L6-v2', vendor: 'Sentence Transformers', task: 'embed', tier: 'edge', paramsB: null, licenseNote: LIC, ollamaTag: 'all-minilm', verification: 'LISTED_BY_OPERATOR', tagEvidence: 'NOT_CONFIRMED', rationale: 'Tiny fallback embedder.' },
  // ---- Vision (roadmap: SUVI / coronagraph imagery captioning) -----------
  { id: 'qwen2.5-vl', family: 'Qwen2.5-VL', vendor: 'Alibaba', task: 'vision', tier: 'medium', paramsB: null, licenseNote: LIC, ollamaTag: 'qwen2.5vl', verification: 'LISTED_BY_OPERATOR', tagEvidence: 'NOT_CONFIRMED', rationale: 'Roadmap: caption solar imagery; not wired in v2.1.' },
  { id: 'florence-2', family: 'Florence-2', vendor: 'Microsoft', task: 'vision', tier: 'edge', paramsB: null, licenseNote: LIC, ollamaTag: null, verification: 'LISTED_BY_OPERATOR', tagEvidence: 'NOT_CONFIRMED', rationale: 'Roadmap: lightweight image tagging.' },
  // ---- Speech (roadmap: spoken alerts / Hindi voice briefing) ------------
  { id: 'whisper-large-v3', family: 'Whisper', vendor: 'OpenAI', task: 'speech-to-text', tier: 'medium', paramsB: null, licenseNote: 'MIT (verify)', ollamaTag: null, verification: 'LISTED_BY_OPERATOR', tagEvidence: 'NOT_CONFIRMED', rationale: 'Roadmap: voice questions.' },
  { id: 'kokoro-tts', family: 'Kokoro', vendor: 'Kokoro', task: 'text-to-speech', tier: 'edge', paramsB: null, licenseNote: LIC, ollamaTag: null, verification: 'LISTED_BY_OPERATOR', tagEvidence: 'NOT_CONFIRMED', rationale: 'Roadmap: spoken storm alerts.' },
  // ---- Code (developer tooling only; never in the runtime path) ----------
  { id: 'qwen3-coder', family: 'Qwen3-Coder', vendor: 'Alibaba', task: 'code', tier: 'large', paramsB: null, licenseNote: LIC, ollamaTag: null, verification: 'LISTED_BY_OPERATOR', tagEvidence: 'NOT_CONFIRMED', rationale: 'Dev-time assistant only.' },
  // ---- Names that appear only in the Hindi chat answer: not verifiable ----
  { id: 'gemma-4', family: 'Gemma 4', vendor: 'Google', task: 'explain', tier: 'small', paramsB: null, licenseNote: 'Unknown', ollamaTag: 'gemma4', verification: 'LISTED_BY_OPERATOR', tagEvidence: 'OLLAMA_LIBRARY_SEEN', rationale: 'Gemma 4 appears in the Ollama library listing (2026-12-09); sizes and license still to confirm.' },
  { id: 'deepseek-v4', family: 'DeepSeek-V4', vendor: 'DeepSeek', task: 'explain', tier: 'large', paramsB: null, licenseNote: 'Unknown', ollamaTag: null, verification: 'UNVERIFIED_NAME', tagEvidence: 'NOT_CONFIRMED', rationale: 'Only a "v4-flash" variant was seen in a third-party benchmark; open-weight status unconfirmed.' },
  { id: 'qwen3.8-27b', family: 'Qwen3.8', vendor: 'Alibaba', task: 'explain', tier: 'medium', paramsB: 27, licenseNote: 'Unknown', ollamaTag: null, verification: 'UNVERIFIED_NAME', tagEvidence: 'NOT_CONFIRMED', rationale: 'No corroboration found (Qwen3.5 exists; Qwen3.8 not seen). Treat as non-existent until proven.' },
];

export interface HostProfile {
  hasGpu: boolean;
  /** Free RAM/VRAM available for the model, in GB. */
  memoryGb: number;
}

const TIER_ORDER: ModelTier[] = ['edge', 'small', 'medium', 'large'];
/** Rough 4-bit-quantised footprint heuristic: ~0.6 GB per B params + 1.5 GB overhead. */
export function estimateMemoryGb(paramsB: number | null): number | null {
  return paramsB == null ? null : Math.round((paramsB * 0.6 + 1.5) * 10) / 10;
}

export function listModels(filter: { task?: ModelTask; includeUnverified?: boolean } = {}): RegisteredModel[] {
  return MODEL_REGISTRY.filter(
    (m) => (!filter.task || m.task === filter.task) && (filter.includeUnverified || m.verification !== 'UNVERIFIED_NAME')
  );
}

/**
 * Pick the best explainer model that fits the host. Prefers the largest tier
 * that fits memory; CPU-only hosts are capped at 'small'.
 */
export function recommendModel(task: ModelTask, host: HostProfile): RegisteredModel | null {
  const maxTier: ModelTier = host.hasGpu ? 'large' : 'small';
  const candidates = listModels({ task }).filter((m) => {
    if (TIER_ORDER.indexOf(m.tier) > TIER_ORDER.indexOf(maxTier)) return false;
    const need = estimateMemoryGb(m.paramsB);
    // Unknown size: cannot prove it fits, so require a comfortable 8 GB.
    return need == null ? host.memoryGb >= 8 : need <= host.memoryGb;
  });
  candidates.sort((a, b) => TIER_ORDER.indexOf(b.tier) - TIER_ORDER.indexOf(a.tier) || (b.paramsB ?? 0) - (a.paramsB ?? 0));
  return candidates[0] ?? null;
}
