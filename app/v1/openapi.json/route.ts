import { priceFormats } from "../../../lib/forecasting/price-formats";
const ok = { description: "Successful response", content: { "application/json": { schema: { type: "object", additionalProperties: true } } } };
const list = { description: "Successful response", content: { "application/json": { schema: { type: "array", items: { type: "object", additionalProperties: true } } } } };
const id = { name: "id", in: "path", required: true, schema: { type: "string" } };
const wallet = { ...id, name: "wallet" };
const marketFilters = [
  { name: "duration", in: "query", schema: { type: "integer", enum: [1, 5, 15, 30, 60, 240, 1440, 10080, 43200] } },
  { name: "format", in: "query", schema: { type: "string", enum: Object.keys(priceFormats) } },
];

export function GET() {
  return Response.json({
    openapi: "3.1.0", info: { title: "Arcadia Connect", version: "1.0.0" }, servers: [{ url: "/v1" }],
    components: { securitySchemes: { walletSession: { type: "apiKey", in: "cookie", name: "arcadia_session" } } },
    paths: {
      "/markets": { get: { summary: "Discover active price rounds", parameters: marketFilters, responses: { "200": list } } },
      "/markets/{id}": { get: { summary: "Read a price round", parameters: [id, ...marketFilters], responses: { "200": ok } } },
      "/players/{wallet}": { get: { summary: "Read a public profile", parameters: [wallet], responses: { "200": ok } } },
      "/players/{wallet}/xp": { get: { summary: "Read player XP", parameters: [wallet], responses: { "200": ok } } },
      "/players/{wallet}/rank": { get: { summary: "Read player rank", parameters: [wallet], responses: { "200": ok } } },
      "/players/{wallet}/stats": { get: { summary: "Read forecasting statistics", parameters: [wallet], responses: { "200": ok } } },
      "/players/{wallet}/achievements": { get: { summary: "Read achievement status", parameters: [wallet], responses: { "200": list } } },
      "/leaderboards": { get: { summary: "Read competitive standings", responses: { "200": list } } },
      "/event-markets": { get: { summary: "Browse published event markets", responses: { "200": list } } },
      "/event-markets/{id}": { get: { summary: "Read the outcomes, forecast counts and settlement evidence", parameters: [id], responses: { "200": ok } } },
      "/event-markets/{id}/call": { post: { summary: "Call an event outcome", parameters: [id], security: [{ walletSession: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["side", "confidence"], properties: { side: { type: "string" }, confidence: { type: "integer", minimum: 13, maximum: 99 } } } } } }, responses: { "201": ok } } },
      "/team-battles": { get: { summary: "List visible team competitions", responses: { "200": list } } },
      "/team-battles/{id}": { get: { summary: "Read rosters and team scores", parameters: [id], responses: { "200": ok } } },
      "/team-battles/{id}/join": { post: { summary: "Join a team competition", parameters: [id], security: [{ walletSession: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["team"], properties: { team: { enum: [0, 1] } } } } } }, responses: { "200": ok } } },
      "/competitions": { get: { summary: "Read public competitions", responses: { "200": list } } },
      "/duels": {
        get: { summary: "Discover visible challenges", responses: { "200": list } },
        post: { summary: "Create a challenge", security: [{ walletSession: [] }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["mode", "minutes", "visibility", "target"], properties: { mode: { type: "string" }, minutes: { type: "integer" }, visibility: { enum: ["invite", "public"] }, target: { type: "integer" }, ranked: { type: "boolean" } } } } } }, responses: { "201": ok } },
      },
      "/duels/{id}": { get: { summary: "Read a challenge and its scores", parameters: [id], responses: { "200": ok } } },
      "/duels/{id}/accept": { post: { summary: "Accept a challenge", parameters: [id], security: [{ walletSession: [] }], responses: { "200": ok } } },
      "/predictions": { post: { summary: "Make a free-play price call", security: [{ walletSession: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["market", "side", "confidence"],
          properties: { market: { type: "string" }, side: { enum: ["Up", "Down", "Above", "Below", "Yes", "No"] }, publishedRule: { type: "string", description: "JSON-serialized rule from market details, required for every format except direction." }, confidence: { type: "integer", minimum: 50, maximum: 99 } } } } } }, responses: { "201": ok } } },
      "/metrics": { get: { summary: "Read verified platform activity", responses: { "200": ok } } },
      "/status": { get: { summary: "Check service health", responses: { "200": ok } } },
      "/pm-amm/analytics": { get: { summary: "Read Arcadia’s indexed PREDICT devnet activity, denominated in mock USDC", responses: { "200": ok } } },
      "/pm-amm": { get: { summary: "Read PREDICT devnet markets", responses: { "200": list } } },
      "/pm-amm/faucet": { post: { summary: "Request test mUSDC for the signed-in wallet on Solana devnet",
        security: [{ walletSession: [] }], responses: { "200": ok, "401": { description: "Wallet session required" }, "429": { description: "Faucet cooldown" } } } },
      "/events": { get: { summary: "Stream visible progression changes over SSE",
        responses: { "200": { description: "Progression update stream", content: { "text/event-stream": { schema: { type: "string" } } } } } } },
    },
  });
}
