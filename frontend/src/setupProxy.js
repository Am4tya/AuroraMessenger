const { createProxyMiddleware } = require("http-proxy-middleware");

const rawTarget = (
  process.env.BACKEND_PROXY_TARGET ||
  process.env.REACT_APP_API_URL ||
  "http://127.0.0.1:8000"
)
  .trim()
  .replace(/\/+$/, "");

// Prefer IPv4 loopback locally to avoid Windows IPv6 localhost resolution quirks
const target = rawTarget.replace(/^http:\/\/localhost(?=[:/]|$)/i, "http://127.0.0.1");

module.exports = function (app) {
  app.use(
    createProxyMiddleware("/api", {
      target,
      changeOrigin: true,
      xfwd: true,
    }),
  );

  app.use(
    createProxyMiddleware("/socket.io", {
      target,
      changeOrigin: true,
      ws: true,
      xfwd: true,
    }),
  );
};
