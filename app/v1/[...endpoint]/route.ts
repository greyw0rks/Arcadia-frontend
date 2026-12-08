import { after, NextRequest, NextResponse } from "next/server";
import { addressBytes, currentPlayer, getChallenge, sessionCookie, sessionKey, verifySignature } from "../../../lib/forecasting/auth";
import { advance, duelView, getDashboard, isAdmin, performAction, publicProfile, requestString, tournamentView } from "../../../lib/forecasting/competition";
import { eventView } from "../../../lib/forecasting/events";
import { summarizeBattle } from "../../../lib/forecasting/teams";
import { predictMetrics } from "../../../lib/forecasting/predict-metrics";
import { liveMarkets } from "../../../lib/forecasting/feed";
import { asPriceFormat } from "../../../lib/forecasting/price-formats";
import { assets, marketDurations } from "../../../lib/forecasting/model";
import type { Asset } from "../../../lib/forecasting/model";
import { ForecastError, transact } from "../../../lib/forecasting/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ endpoint: string[] }> };
const noCache = { "Cache-Control": "no-store" };

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: noCache });
}

function publicJson(data: unknown) {
  return NextResponse.json(data, { headers: { ...noCache, "Access-Control-Allow-Origin": "*" } });
}

function errorResponse(error: unknown) {
  if (error instanceof ForecastError) return json({ error: error.message }, error.status);
  console.error("Forecasting request failed", error instanceof Error ? error.message : "Unknown error");
  return json({ error: "Arcadia could not finish this request. Try again shortly." }, 503);
}

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const [section, id, view] = (await params).endpoint;
    const key = sessionKey(request);
    if (section === "metrics") return publicJson(await transact((state) => getDashboard(state, null).metrics, false));
    if (section === "pm-amm") {
      const { getOutcomeMarket, getOutcomeMarkets, getPosition, settleManagedCryptoMarkets } = await import("../../../lib/forecasting/pm-amm");
      if (id === "analytics" && !view) {
        const [active] = await Promise.all([
          getOutcomeMarkets().then((markets) => markets.filter((market) => !market.resolved && !market.expired).length).catch(() => null),
          advance(),
        ]);
        return publicJson(await transact((state) => predictMetrics(state, active, Date.now()), false));
      }
      if (id && view && addressBytes(view)) {
        const position = await getPosition(id, view);
        if (position.automaticSettlement && position.expired && !position.resolved) {
          after(async () => {
            try {
              const result = await settleManagedCryptoMarkets(id);
              if (result.settled) await advance();
            } catch {
              // A scheduled pass also retries markets whose candle or RPC is temporarily unavailable.
            }
          });
        }
        return json(position);
      }
      if (!id) return json(await getOutcomeMarkets(request.nextUrl.searchParams.get("asset") ?? undefined));
      if (!view && addressBytes(id)) return publicJson(await getOutcomeMarket(id));
      throw new ForecastError("PREDICT resource not found.", 404);
    }
    if (section === "markets") {
      const duration = marketDurations.find((value) => value === Number(request.nextUrl.searchParams.get("duration") ?? id?.split("-")[2] ?? 1));
      const format = asPriceFormat(request.nextUrl.searchParams.get("format") ?? id?.split("-")[3] ?? "direction");
      if (!duration || !format) throw new ForecastError("Unsupported duration or format.");
      const asset = assets.find((item) => item.id === id?.split("-")[0])?.id;
      const [live, paused] = await Promise.all([liveMarkets(Date.now(), duration, asset, format), transact((state) => state.pausedAssets, false).catch((): Asset[] => [])]);
      const markets = live.map((market) => paused.includes(market.asset) || (market.rule?.format === "comparative" && paused.includes(market.rule.benchmark)) ? { ...market, available: false } : market);
      if (!id) return publicJson(markets);
      const market = markets.find((item) => item.asset === id || item.id === id);
      if (market) return publicJson(market);
      throw new ForecastError("Market not found.", 404);
    }
    if (section === "status") {
      const [markets, database] = await Promise.all([liveMarkets(), transact(() => true, false).catch(() => false)]);
      return json({ database, feeds: markets.map(({ asset, available, asOf }) => ({ asset, available, asOf })), testnet: true });
    }
    if (section === "dashboard" || section === "team-battles" || section === "duels" || section === "leaderboards" || section === "players") await advance();
    return await transact((state) => {
      if (section === "dashboard") return json(getDashboard(state, key));
      if (section === "event-markets") {
        if (!id) return publicJson(Object.values(state.eventMarkets).map((market) => eventView(state, market)));
        if (Object.prototype.hasOwnProperty.call(state.eventMarkets, id)) return publicJson(eventView(state, state.eventMarkets[id]));
      }
      if (section === "team-battles") {
        if (!id) return json(getDashboard(state, key).teamBattles);
        if (Object.prototype.hasOwnProperty.call(state.teamBattles, id)) return publicJson(summarizeBattle(state, state.teamBattles[id]));
      }
      if (section === "leaderboards") return publicJson(getDashboard(state, null).leaders);
      if (section === "competitions") return publicJson(Object.values(state.competitions).map((competition) => tournamentView(state, competition)));
      if (section === "admin") {
        if (!isAdmin(currentPlayer(state, key)?.address)) throw new ForecastError("Administrator access is required.", 403);
        return json({ pausedAssets: state.pausedAssets, audit: state.audit.slice(-50).reverse() });
      }
      if (section === "duels") {
        if (!id) return json(getDashboard(state, key).duels);
        const duel = Object.prototype.hasOwnProperty.call(state.duels, id) ? state.duels[id] : undefined;
        if (duel && !duel.cancelled) return publicJson(duelView(state, duel));
      }
      if (id && (section === "players" || section === "rewards")) {
        const entry = Object.values(state.players).find((player) => player.address === id || player.username.toLowerCase() === id.toLowerCase());
        if (entry) {
          const profile = publicProfile(state, entry);
          if (section === "rewards" || view === "achievements") return publicJson(profile.badges);
          if (view === "xp") return publicJson({ lifetime: profile.xp, daily: profile.dailyXp, weekly: profile.weeklyXp, season: profile.seasonXp, level: profile.level });
          if (view === "rank") return publicJson({ rating: profile.rating, rank: profile.rank, provisional: profile.provisional });
          if (view === "stats") return publicJson(profile.stats);
          if (!view) return publicJson(profile);
        }
      }
      throw new ForecastError("Arcadia resource not found.", 404);
    }, false);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest, { params }: Context) {
  try {
    const [section, id, verb] = (await params).endpoint;
    const target = new URL(request.url);
    const origin = new URL(process.env.ARCADIA_PUBLIC_ORIGIN || `${target.protocol}//${request.headers.get("host") ?? target.host}`).origin;
    if (request.headers.has("origin") && request.headers.get("origin") !== origin) throw new ForecastError("This action must originate in Arcadia.", 403);
    const encoded = await request.text();
    if (encoded.length > 7500) throw new ForecastError("Request is too large.", 413);
    let input: unknown;
    try {
      input = encoded ? JSON.parse(encoded) : {};
    } catch {
      throw new ForecastError("Use a JSON request body.");
    }
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new ForecastError("Use a JSON object.");
    const body = input as Record<string, unknown>;
    const key = sessionKey(request);

    if (section === "auth") {
      if (id === "challenge") {
        const address = requestString(body, "address");
        if (!addressBytes(address)) throw new ForecastError("A valid Solana wallet address is required.");
        return json(await getChallenge(address, requestString(body, "wallet"), origin));
      }
      if (id === "verify") {
        const { player, token, sessionTtl } = await verifySignature(requestString(body, "nonce"), requestString(body, "signature"), origin);
        const response = json({ player });
        response.cookies.set(sessionCookie, token, { path: "/", httpOnly: true, sameSite: "strict", maxAge: sessionTtl / 1000, secure: origin.startsWith("https://") });
        return response;
      }
      if (id === "logout") {
        if (key) await transact((state) => { delete state.sessions[key]; });
        const response = json({ signedOut: true });
        response.cookies.delete(sessionCookie);
        return response;
      }
    }
    if (section === "pm-amm" && id === "faucet" && !verb) {
      const { fundDevnetWallet } = await import("../../../lib/forecasting/faucet");
      return json(await fundDevnetWallet(key));
    }
    if (section === "pm-amm" && id && !verb) {
      const { pmAmmAction } = await import("../../../lib/forecasting/pm-amm");
      return json(await pmAmmAction(id, body, key));
    }
    if (section === "event-markets") {
      if (!id) return json(await performAction("event-create", body, key), 201);
      if (verb === "call" || verb === "resolve") return json(await performAction(`event-${verb}`, { ...body, id }, key), verb === "call" ? 201 : 200);
    }
    if (section === "team-battles") {
      if (!id) return json(await performAction("team-create", body, key), 201);
      if (verb === "join") return json(await performAction("team-join", { ...body, id }, key));
    }
    if (section === "predictions") return json(await performAction("call", body, key), 201);
    if (section === "duels") {
      if (!id) return json(await performAction("duel-create", body, key), 201);
      if (verb === "accept" || verb === "cancel") return json(await performAction(`duel-${verb}`, { id }, key));
    }
    if (section === "actions" && id && !verb) return json(await performAction(id, body, key));
    throw new ForecastError("Arcadia resource not found.", 404);
  } catch (error) {
    return errorResponse(error);
  }
}
