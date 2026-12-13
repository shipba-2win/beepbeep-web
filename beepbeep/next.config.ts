import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

// Phones open the dev server by LAN IP or through an HTTPS tunnel; Next blocks other origins in dev.
const lanIps = Object.values(networkInterfaces())
  .flat()
  .filter((i) => i && i.family === "IPv4" && !i.internal)
  .map((i) => i!.address);

const nextConfig: NextConfig = {
  // The map's instruments live bottom-left; keep Next's dev badge out of their way.
  devIndicators: { position: "bottom-right" },
  allowedDevOrigins: [...lanIps, "*.trycloudflare.com", "*.ngrok-free.app", "*.ngrok.app"],
  experimental: {
    agentFeedback: true,
    turbopackPluginRuntimeStrategy: "workerThreads",
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
