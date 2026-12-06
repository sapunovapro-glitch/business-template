import type { NextConfig } from "next";

const securityHeaders = [
  // Запрещаем встраивать сайт в чужие страницы (защита от кликджекинга)
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

// Адрес сайта в GitHub Codespaces (облачная среда разработки) — чтобы там работали вход и формы.
// На своём компьютере и на сервере эта настройка не используется.
const codespaceHost = process.env.CODESPACE_NAME
  ? `${process.env.CODESPACE_NAME}-3000.${process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN ?? "app.github.dev"}`
  : undefined;

const nextConfig: NextConfig = {
  // Сборка в самостоятельную папку — для Docker-образа (см. Dockerfile)
  output: "standalone",
  poweredByHeader: false,
  ...(codespaceHost && {
    allowedDevOrigins: [codespaceHost],
    experimental: { serverActions: { allowedOrigins: [codespaceHost, "localhost:3000"] } },
  }),
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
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
