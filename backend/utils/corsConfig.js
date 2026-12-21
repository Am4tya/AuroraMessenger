const getAllowedEnvOrigins = () =>
  (process.env.FRONTEND_URL || "http://localhost:3000")
    .split(",")
    .map((url) => url.trim().replace(/\/+$/, ""))
    .filter(Boolean);

const DEV_ORIGIN_PATTERNS = [
  /^https?:\/\/localhost(:\d+)?$/i,
  /^https?:\/\/127\.0\.0\.1(:\d+)?$/i,
  /^https?:\/\/192\.168\.\d{1,3}\.\d{1,3}(:\d+)?$/i,
  /^https?:\/\/10\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?$/i,
  /^https?:\/\/172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}(:\d+)?$/i,
  /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.devtunnels\.ms$/i,
  /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.ngrok(-free)?\.(app|io|dev)$/i,
  /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.trycloudflare\.com$/i,
];

const isAllowedOrigin = (origin) => {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, "");
  if (getAllowedEnvOrigins().includes(normalized)) {
    return true;
  }
  if (process.env.NODE_ENV !== "production") {
    return DEV_ORIGIN_PATTERNS.some((pattern) => pattern.test(normalized));
  }
  return false;
};

const corsOriginValidator = (origin, callback) => {
  if (isAllowedOrigin(origin)) {
    return callback(null, true);
  }
  return callback(new Error(`CORS blocked for origin: ${origin}`));
};

module.exports = {
  isAllowedOrigin,
  corsOriginValidator,
};
