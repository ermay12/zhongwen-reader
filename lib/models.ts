/**
 * Which OpenRouter models the app uses by default, and the catalog behind the
 * model picker.
 */

const MODELS_URL = "https://openrouter.ai/api/v1/models";
const FETCH_TIMEOUT_MS = 20_000;

/**
 * The two kinds of work the app gives a model. Each has one setting.
 *
 * The defaults were picked in December 2026 by running the app's own prompts
 * through 14 models per role. Writing was compared blind by three judge models;
 * word splitting was scored on 82 characters whose pinyin depends on context,
 * plus blind judging of the meanings.
 */
export type ModelRole = "complex" | "basic";

export interface RecommendedModel {
  id: string;
  name: string;
  /** Why you would pick it, from benchmarking the app's own prompts. */
  note: string;
}

interface ModelRoleInfo {
  title: string;
  description: string;
  defaultModel: string;
  /** Shown above the full list. The default comes first. */
  recommended: RecommendedModel[];
}

export const MODEL_ROLES: Record<ModelRole, ModelRoleInfo> = {
  complex: {
    title: "Complex task model",
    description: "Writes stories, book outlines and chapters.",
    defaultModel: "openai/gpt-6.2-sol",
    recommended: [
      {
        id: "openai/gpt-6.2-sol",
        name: "GPT-6.2 Sol",
        note: "Top-rated writing for the price, and keeps to the length you ask for.",
      },
      {
        id: "anthropic/claude-opus-5.5",
        name: "Claude Opus 5.5",
        note: "Equally well written, at about three times the cost.",
      },
      {
        id: "qwen/qwen4-max",
        name: "Qwen4 Max",
        note: "Close behind, with shorter sentences. Slower to write.",
      },
      {
        id: "openai/gpt-6.1-terra",
        name: "GPT-6.1 Terra",
        note: "Less than half the default's cost. Quality varies more.",
      },
    ],
  },
  basic: {
    title: "Basic task model",
    description: "Splits each sentence into words with pinyin and meanings.",
    defaultModel: "anthropic/claude-haiku-5.5",
    recommended: [
      {
        id: "anthropic/claude-haiku-5.5",
        name: "Claude Haiku 5.5",
        note: "As good as models costing over ten times more.",
      },
      {
        id: "openai/gpt-6-luna",
        name: "GPT-6 Luna",
        note: "Similar pinyin, with slightly weaker word meanings.",
      },
      {
        id: "anthropic/claude-sonnet-5.5",
        name: "Claude Sonnet 5.5",
        note: "The most accurate pinyin, at about ten times the cost.",
      },
    ],
  },
};

export interface ModelInfo {
  id: string;
  name: string;
  /** US dollars per million tokens; null when it depends on the request. */
  inputPrice: number | null;
  outputPrice: number | null;
  /** Unix seconds. */
  created: number;
}

interface CatalogEntry {
  id: string;
  name?: string;
  created?: number;
  architecture?: { output_modalities?: string[] };
  pricing?: { prompt?: string; completion?: string };
  expiration_date?: string | null;
}

function pricePerMillion(perToken: string | undefined): number | null {
  const price = Number(perToken);
  // Routers such as openrouter/auto list -1: the price is the routed model's.
  return perToken != null && price >= 0 ? price * 1_000_000 : null;
}

/** Keep the models that can answer a plain text request, newest first. */
export function parseCatalog(
  entries: CatalogEntry[],
  now: number = Date.now(),
): ModelInfo[] {
  return entries
    .filter((m) => {
      const outputs = m.architecture?.output_modalities ?? [];
      if (outputs.length !== 1 || outputs[0] !== "text") return false;
      // Batch variants are rejected by the endpoint the app calls.
      if (m.id.endsWith(":batch")) return false;
      return !m.expiration_date || Date.parse(m.expiration_date) > now;
    })
    .map((m) => ({
      id: m.id,
      name: m.name ?? m.id,
      inputPrice: pricePerMillion(m.pricing?.prompt),
      outputPrice: pricePerMillion(m.pricing?.completion),
      created: m.created ?? 0,
    }))
    .sort((a, b) => b.created - a.created);
}

let catalog: Promise<ModelInfo[]> | null = null;

/**
 * The model list, fetched once per app run. Deliberately not persisted: it is
 * about 1 MB, and AsyncStorage on Android is capped at 6 MB shared with the
 * user's stories and progress.
 */
export function loadCatalog(): Promise<ModelInfo[]> {
  catalog ??= fetchCatalog().catch((e) => {
    catalog = null; // let the next attempt try again
    throw e;
  });
  return catalog;
}

async function fetchCatalog(): Promise<ModelInfo[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(MODELS_URL, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = (await response.json()) as { data?: CatalogEntry[] };
    return parseCatalog(body.data ?? []);
  } finally {
    clearTimeout(timeoutId);
  }
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9.]+/g, "");

/**
 * Models matching every word of the query, in any order, ignoring case and
 * punctuation: "haiku 5.5", "gpt6" and "deep seek flash" all find what they
 * look like. Matches at the start of a word rank above matches inside one;
 * ties keep the catalog's newest-first order.
 */
export function searchModels(models: ModelInfo[], query: string): ModelInfo[] {
  const terms = query.split(/\s+/).map(squash).filter(Boolean);
  if (terms.length === 0) return models;

  const scored: { model: ModelInfo; score: number }[] = [];
  for (const model of models) {
    const text = `${model.name} ${model.id}`;
    const words = text.toLowerCase().split(/[^a-z0-9.]+/);
    const squashed = squash(text);
    let score = 0;
    const matches = terms.every((term) => {
      if (words.some((w) => w.startsWith(term))) score += 2;
      else if (squashed.includes(term)) score += 1;
      else return false;
      return true;
    });
    if (matches) scored.push({ model, score });
  }
  // Array.prototype.sort is stable, which is what preserves newest-first.
  return scored.sort((a, b) => b.score - a.score).map((s) => s.model);
}

function formatPrice(price: number): string {
  // Two decimals, or more when that would round a real price down to zero.
  return `$${price > 0 && price < 0.01 ? price.toPrecision(1) : price.toFixed(2)}`;
}

export function priceLabel(model: ModelInfo): string {
  const { inputPrice, outputPrice } = model;
  if (inputPrice == null || outputPrice == null) return "Price varies";
  if (inputPrice === 0 && outputPrice === 0) return "Free";
  return `${formatPrice(inputPrice)} in · ${formatPrice(outputPrice)} out per 1M tokens`;
}
