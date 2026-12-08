export type ArcadiaWallet = "Phantom" | "Solflare";
export const publicOrigin = "https://arcadia.uno";

export function walletBrowse(wallet: ArcadiaWallet, path = "/app", origin = publicOrigin) {
  const target = new URL(path, origin);
  const browse = wallet === "Phantom" ? "https://phantom.app/ul/browse/" : "https://solflare.com/ul/v1/browse/";
  return `${browse}${encodeURIComponent(target.href)}?ref=${encodeURIComponent(target.origin)}`;
}
