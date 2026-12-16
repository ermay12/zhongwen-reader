/**
 * The one place the app talks to OpenRouter. Story text goes through
 * `callChat`; narration (lib/generateAudio.ts) uses `openRouterFetch` directly.
 */

const OPENROUTER_URL = "https://openrouter.ai/api/v1";
const REQUEST_TIMEOUT_MS = 120_000;

/** Attempts per request when the failure looks temporary (see `isTransient`). */
const MAX_ATTEMPTS = 4;
const RETRY_BASE_MS = 1_500;
const RETRY_MAX_MS = 20_000;

/** Which models to use, and the key that pays for them. */
export interface LlmConfig {
  apiKey: string;
  /** Writes stories, book outlines and chapters. */
  complexModel: string;
  /** Splits each sentence into words with pinyin and a gloss. */
  basicModel: string;
}

export type Effort = "low" | "medium" | "high";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export class OpenRouterError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "OpenRouterError";
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Rate limits and upstream hiccups. One chapter is hundreds of small calls, so
 * without a retry a single busy provider throws away the whole chapter. Only
 * 4xx codes that retrying can fix are listed; a bad key or an empty balance
 * fails immediately.
 */
function isTransient(e: unknown): boolean {
  if (!(e instanceof OpenRouterError) || e.status == null) return false;
  return e.status === 408 || e.status === 429 || e.status >= 500;
}

interface ErrorBody {
  message?: string;
  code?: number | string;
  metadata?: { raw?: unknown; provider_name?: string };
}

/** Turn an OpenRouter error payload into something a reader can act on. */
export function describeError(
  status: number,
  error: ErrorBody | undefined,
  model: string,
): string {
  const raw = error?.metadata?.raw;
  const detail =
    (typeof raw === "string" && raw.slice(0, 200)) ||
    error?.message ||
    `HTTP ${status}`;
  if (status === 404 || /not a valid model/i.test(detail)) {
    return `${model} is not available on OpenRouter. Pick another model in Settings. (${detail})`;
  }
  switch (status) {
    case 401:
      return "OpenRouter rejected the API key. Check it in Settings.";
    case 402:
      return `Your OpenRouter balance or key limit is too low for this request. Add credits at openrouter.ai/credits. (${detail})`;
    case 429:
      return `${model} is rate-limited right now. Wait a minute, or pick another model in Settings. (${detail})`;
    default:
      return `OpenRouter error for ${model} (${status}): ${detail}`;
  }
}

/**
 * POST JSON and return the whole body as text. The timeout covers reading the
 * body too, since that is where a long generation actually spends its time.
 */
export async function openRouterFetch(params: {
  apiKey: string;
  path: string;
  body: { model: string; [key: string]: unknown };
  timeoutMs: number;
}): Promise<string> {
  const { apiKey, path, body, timeoutMs } = params;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  let text: string;
  try {
    response = await fetch(`${OPENROUTER_URL}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    text = await response.text();
  } catch (e: any) {
    if (controller.signal.aborted || e?.name === "AbortError") {
      throw new OpenRouterError(
        `${body.model} did not finish within ${Math.round(timeoutMs / 1000)}s. Check your network, or pick a faster model in Settings.`,
      );
    }
    throw new OpenRouterError(
      `Network error calling OpenRouter: ${e?.message ?? e}`,
    );
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    let error: ErrorBody | undefined;
    try {
      error = JSON.parse(text).error;
    } catch {
      error = { message: text.trim().slice(0, 200) };
    }
    const retryAfter = Number(response.headers.get("retry-after"));
    throw new OpenRouterError(
      describeError(response.status, error, body.model),
      response.status,
      retryAfter > 0 ? retryAfter * 1000 : undefined,
    );
  }
  return text;
}

/** Run `attempt`, retrying temporary failures with exponential backoff. */
export async function withRetry<T>(attempt: () => Promise<T>): Promise<T> {
  for (let n = 1; ; n++) {
    try {
      return await attempt();
    } catch (e) {
      if (n >= MAX_ATTEMPTS || !isTransient(e)) throw e;
      const backoff = RETRY_BASE_MS * 2 ** (n - 1) * (1 + Math.random() * 0.5);
      const wait = Math.max(backoff, (e as OpenRouterError).retryAfterMs ?? 0);
      await sleep(Math.min(wait, RETRY_MAX_MS));
    }
  }
}

interface ChatResponse {
  choices?: {
    finish_reason?: string | null;
    message?: { content?: string | null; refusal?: string | null };
    error?: ErrorBody;
  }[];
  error?: ErrorBody;
}

/** Send one chat request and return the reply text. */
export async function callChat(params: {
  apiKey: string;
  model: string;
  system: string;
  messages: ChatMessage[];
  maxTokens: number;
  timeoutMs?: number;
  effort: Effort;
}): Promise<string> {
  const { apiKey, model, system, messages, maxTokens, effort } = params;
  return withRetry(async () => {
    const bodyText = await openRouterFetch({
      apiKey,
      path: "/chat/completions",
      timeoutMs: params.timeoutMs ?? REQUEST_TIMEOUT_MS,
      body: {
        model,
        // Clamped by OpenRouter when the model's own output cap is lower.
        max_tokens: maxTokens,
        // Ignored by models that don't reason. Reasoning counts against
        // max_tokens, so the effort is always explicit.
        reasoning: { effort },
        messages: [
          {
            role: "system",
            // Claude only caches prompts that are marked; other providers
            // either cache on their own or ignore the marker.
            content: [
              {
                type: "text",
                text: system,
                cache_control: { type: "ephemeral" },
              },
            ],
          },
          ...messages,
        ],
      },
    });

    let parsed: ChatResponse;
    try {
      // Long calls are padded with keep-alive whitespace; JSON.parse skips it.
      parsed = JSON.parse(bodyText) as ChatResponse;
    } catch {
      throw new OpenRouterError(
        `OpenRouter returned a malformed response for ${model}: ${bodyText.trim().slice(0, 200)}`,
        502,
      );
    }

    // A provider that fails mid-generation is reported inside a 200 response.
    const choice = parsed.choices?.[0];
    const error = parsed.error ?? choice?.error;
    if (error || choice?.finish_reason === "error") {
      const status = Number(error?.code) || 502;
      throw new OpenRouterError(describeError(status, error, model), status);
    }
    if (choice?.finish_reason === "length") {
      throw new OpenRouterError(
        `${model} ran out of output room and the response was cut off. Try fewer sentences, or pick another model in Settings.`,
      );
    }
    const text = choice?.message?.content;
    if (!text) {
      if (choice?.message?.refusal || choice?.finish_reason === "content_filter") {
        throw new OpenRouterError(
          `${model} declined to write this. Try rewording the description.`,
        );
      }
      // Seen occasionally from otherwise healthy providers, so worth a retry.
      throw new OpenRouterError(`${model} returned an empty response.`, 502);
    }
    return text;
  });
}
