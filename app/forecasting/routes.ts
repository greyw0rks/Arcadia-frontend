import { assets } from "../../lib/forecasting/model";

export const routes = [
  /^(app|ranked|leaderboards|quests|achievements|rewards|intelligence|portfolio|friends|notifications|settings|status|help|market-rules|responsible-play|admin)$/,
  /^markets\/events(?:\/[a-f0-9-]{36})?$/,
  /^arena\/teams(?:\/(?:create|[a-f0-9-]{36}))?$/,
  new RegExp(`^markets(?:/(?:create|pm-amm|${assets.map((asset) => asset.id).join("|")}))?$`),
  /^arena(?:\/(?:duels(?:\/(?:create|[a-f0-9-]{36}(?:\/results)?))?|tournaments(?:\/[a-f0-9-]{36})?|leagues))?$/,
  /^seasons(?:\/\d{4}-\d{2})?$/,
  /^guilds(?:\/[a-f0-9-]{36})?$/,
  /^integrations\/predict$/,
  /^connect(?:\/(?:phantom|solflare|playground))?$/,
  /^developers(?:\/docs)?$/,
  /^studio(?:\/(?:competitions|integrations))?$/,
  /^player\/[a-zA-Z0-9_]{3,44}$/,
];
