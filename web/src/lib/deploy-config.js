// Where the deployed website finds the SachCheck engine (e.g. "https://your-tunnel.ngrok-free.app").
// Empty = same-origin "/engine" (local dev: next.config.mjs proxies it to 127.0.0.1:8010).
// Can also be set at runtime by opening the site once with ?engine=https://… (saved in the browser).
export const DEPLOY_ENGINE = "";
