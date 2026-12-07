# AI architecture — draft for Phase 8

## Principles
- The LLM never computes astronomy or astrology. It receives a **facts bundle** (JSON derived
  from stored engine output) and may call deterministic **tools** (`get_transits`,
  `get_panchang`, `get_dasha_at`) that hit the engine.
- Responses distinguish *calculated facts* (cited by placement) from *traditional
  interpretation*. No fear-based predictions, no guarantees, no medical/legal/financial advice.
- Missing birth time → ascendant/house-based statements are withheld and the user is told why.

## Provider adapter
```ts
interface LlmProvider {
  id: "anthropic" | "openai" | "gemini";
  stream(req: { system: string; messages: Msg[]; tools?: ToolDef[]; schema?: JsonSchema; model: string; maxTokens: number }): AsyncIterable<LlmEvent>;
}
```
Model IDs and per-purpose routing live in `ai_provider_configs` (admin-editable). Default first
adapter: Anthropic Claude via `@anthropic-ai/sdk`.

## Knowledge (RAG)
Only material we have rights to: our own authored summaries of public-domain classical texts
(e.g. English translations whose copyright has expired — verify each), with `source`, `licence`,
`attribution` on every chunk. No scraping of copyrighted books or commercial databases.
pgvector used only once the corpus exceeds what fits in a curated prompt.

## Safety & cost
Per-plan monthly allowances enforced server-side before the call; token usage recorded per
message; per-user rate limit; crisis-language detection routes to a supportive, non-astrological
response with help resources.
