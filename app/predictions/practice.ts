export const markets = [
  { id: "sol", symbol: "SOL", name: "Solana", category: "Crypto", color: "#b39bf8", odds: 64, series: [16, 25, 20, 36, 31, 48, 40, 45, 65, 55, 71, 68, 88] },
  { id: "btc", symbol: "BTC", name: "Bitcoin", category: "Crypto", color: "#ffbf86", odds: 57, series: [31, 25, 39, 55, 43, 52, 49, 70, 66, 72, 65, 80, 74] },
  { id: "eth", symbol: "ETH", name: "Ethereum", category: "Crypto", color: "#aebff5", odds: 46, series: [77, 73, 80, 61, 67, 53, 58, 46, 53, 41, 54, 44, 37] },
  { id: "gold", symbol: "XAU", name: "Gold", category: "Macro", color: "#ecd290", odds: 62, series: [17, 28, 22, 37, 48, 42, 51, 59, 57, 74, 69, 76, 84] },
] as const;

export type Market = (typeof markets)[number];
export type Direction = "Up" | "Down";
export type Choice = Direction;
export type Call = {
  marketId: Market["id"];
  choice: Choice;
  result?: Direction;
};

export const XP_PER_WIN = 25;
export const XP_PER_LEVEL = 100;

const key = "arcadia-practice-calls-v1";
const empty: readonly Call[] = [];
let memory: readonly Call[] = empty;
let cachedRaw: string | null | undefined;
const listeners = new Set<() => void>();

function isCall(value: unknown): value is Call {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Call>;
  return markets.some((market) => market.id === item.marketId)
    && (item.choice === "Up" || item.choice === "Down")
    && (item.result === undefined || (item.result === "Up" || item.result === "Down"));
}

export function getCalls(): readonly Call[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw === cachedRaw) return memory;
    if (raw === null) {
      memory = empty;
    } else {
      const data: unknown = JSON.parse(raw);
      memory = Array.isArray(data) ? data.filter(isCall) : empty;
    }
    cachedRaw = raw;
  } catch {
    // Keep the current practice session available when storage is blocked or invalid.
  }
  return memory;
}

export function getServerCalls() {
  return empty;
}

export function subscribeCalls(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener("storage", onStorage);
    listeners.delete(listener);
  };
}

function saveCalls(calls: readonly Call[]) {
  const raw = JSON.stringify(calls);
  try {
    localStorage.setItem(key, raw);
    cachedRaw = raw;
  } catch {
    // The in-memory session can continue even if storage is unavailable.
  }
  memory = calls;
  listeners.forEach((listener) => listener());
}

export function makeCall(marketId: Market["id"], choice: Choice) {
  const calls = getCalls();
  if (calls.some((call) => call.marketId === marketId && isPending(call))) return false;
  saveCalls([{ marketId, choice }, ...calls]);
  return true;
}

export function isPending(call: Call) {
  return call.result === undefined;
}

export function resolveCalls() {
  const calls = getCalls();
  if (!calls.some(isPending)) return;
  const outcomes = new Map<Market["id"], Direction>();
  for (const market of markets) {
    outcomes.set(market.id, Math.random() * 100 < market.odds ? "Up" : "Down");
  }
  saveCalls(calls.map((call) => isPending(call) ? { ...call, result: outcomes.get(call.marketId) } : call));
}
