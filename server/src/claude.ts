import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { MealSchema, type Meal } from "@calorie-tracker/shared";

export const MODEL = "claude-haiku-5-5";

export const SYSTEM_PROMPT =
  "You are a nutrition estimator. Break the user's description into individual food or drink items. " +
  "Use standard US nutrition data. When a portion is vague, assume a typical serving, state the assumption, " +
  "and lower the confidence. Only set meal_type if the user says it. " +
  "If the user names a restaurant chain or a packaged brand, look up that item's published nutrition with the web " +
  "search tool before answering, preferring the chain's own site or nutrition guide and the most recent figure, and " +
  "check that the size matches. Use at most 2 searches per meal. If a source gives calories but not every macro, " +
  "estimate the missing ones to fit the calories. Name the source in the assumption. Do not search for generic or " +
  "homemade food: answer that directly. Reply with only the JSON.";

/** Searches allowed per meal. Each one is billed on top of tokens. */
export const MAX_SEARCHES = 2;
/** The API can pause a turn that uses web search (`pause_turn`); how many times to resume it before giving up. */
const MAX_RESUMES = 3;

const WEB_SEARCH: Anthropic.WebSearchTool20250305 = {
  type: "web_search_20250305",
  name: "web_search",
  max_uses: MAX_SEARCHES,
};

export interface Estimate {
  meal: Meal;
  model: string;
  /** The API response, stored as the audit trail (without the search results' encrypted page text). */
  response: unknown;
  inputTokens: number;
  outputTokens: number;
}

/** Why a model call produced nothing usable. Every kind maps to a 502; nothing is saved. */
export type ModelFailure = "refusal" | "max_tokens" | "paused" | "schema" | "api_error";

export class ModelError extends Error {
  constructor(
    readonly kind: ModelFailure,
    message: string,
    /** Debug context for the server log. Never includes the API key. */
    readonly context: Record<string, unknown> = {},
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "ModelError";
  }
}

/**
 * Turns a free-text meal description into structured items. Swapped for a fake in tests.
 * Rejects with a `ModelError` when the model gives nothing usable.
 */
export type MealEstimator = (input: EstimateInput) => Promise<Estimate>;

/**
 * What the model is told about when the meal was eaten: today's local time, or for a backdated entry
 * the day's label ("Mon, Oct 13") and no time, since the time it's logged says nothing about the meal.
 */
export type EstimateInput = { text: string } & ({ localTime: string } | { pastDay: string });

export function userMessage(input: EstimateInput) {
  const context = "localTime" in input ? `Local time: ${input.localTime}` : `Logging for a past day (${input.pastDay})`;
  return `${context}\n\n${input.text}`;
}

/**
 * The reply's JSON. After a search it's in the last text block, because earlier ones can hold text written around
 * the search (so `messages.parse()`, which reads the first, won't do). Search citations might also split it over
 * several blocks, so if the last one alone doesn't parse, try everything written since the last search result.
 */
function parseMeal(content: Anthropic.ContentBlock[], parse: (text: string) => Meal): Meal {
  const text = content.map((b) => (b.type === "text" ? b.text : null));
  const last = text.findLast((t) => t !== null);
  if (last == null) throw new Error("no text block");
  try {
    return parse(last);
  } catch (err) {
    const tail = text.slice(text.lastIndexOf(null) + 1).join("");
    if (tail === last) throw err;
    try {
      return parse(tail);
    } catch {
      throw err;
    }
  }
}

/** Drops the page text search results carry: it's opaque (encrypted) and large, and only of use mid-turn. */
function withoutPageText(block: Anthropic.ContentBlock) {
  if (block.type !== "web_search_tool_result" || !Array.isArray(block.content)) return block;
  return { ...block, content: block.content.map(({ encrypted_content: _, ...result }) => result) };
}

export function createMealEstimator(client: Pick<Anthropic, "messages"> = new Anthropic()): MealEstimator {
  const { type, schema, parse } = zodOutputFormat(MealSchema);

  return async (input) => {
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: userMessage(input) }];
    const content: Anthropic.ContentBlock[] = [];
    let inputTokens = 0;
    let outputTokens = 0;

    let message: Anthropic.Message & { _request_id?: string | null };
    for (let resumes = 0; ; resumes++) {
      try {
        message = await client.messages.create({
          model: MODEL,
          max_tokens: 8000,
          output_config: { effort: "medium", format: { type, schema } },
          system: SYSTEM_PROMPT,
          tools: [WEB_SEARCH],
          messages,
        });
      } catch (err) {
        // Thrown after the SDK's default 2 retries for 429/5xx/connection errors.
        const context =
          err instanceof Anthropic.APIError
            ? { status: err.status, request_id: err.requestID, type: err.type }
            : { cause: String(err) };
        throw new ModelError("api_error", "The model API call failed", context, { cause: err });
      }

      content.push(...message.content);
      inputTokens += message.usage.input_tokens;
      outputTokens += message.usage.output_tokens;
      // Logged for every reply, including ones rejected below: those tokens and searches were still billed.
      console.log("[claude] usage", {
        request_id: message._request_id,
        stop_reason: message.stop_reason,
        input_tokens: message.usage.input_tokens,
        output_tokens: message.usage.output_tokens,
        web_searches: message.usage.server_tool_use?.web_search_requests ?? 0,
      });
      if (message.stop_reason !== "pause_turn" || resumes === MAX_RESUMES) break;
      messages.push({ role: "assistant", content: message.content });
    }

    const context = {
      id: message.id,
      request_id: message._request_id,
      stop_reason: message.stop_reason,
      usage: message.usage,
    };
    if (message.stop_reason === "refusal") throw new ModelError("refusal", "The model declined to answer", context);
    if (message.stop_reason === "max_tokens") throw new ModelError("max_tokens", "The model's reply was cut off", context);
    if (message.stop_reason === "pause_turn") throw new ModelError("paused", "The model didn't finish searching", context);

    let meal: Meal;
    try {
      meal = parseMeal(content, parse);
    } catch (err) {
      throw new ModelError(
        "schema",
        "The model's reply didn't match the expected format",
        { ...context, parse_error: String(err) },
        { cause: err },
      );
    }

    return {
      meal,
      model: message.model,
      response: { ...message, content: content.map(withoutPageText) },
      inputTokens,
      outputTokens,
    };
  };
}
