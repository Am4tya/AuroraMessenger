const isProduction = process.env.NODE_ENV === "production";

const isHttpsRequest = (req) => {
  if (isProduction) return true;
  if (!req) return false;
  if (req.secure) return true;
  const forwardedProto = req.headers?.["x-forwarded-proto"];
  if (typeof forwardedProto === "string") {
    return forwardedProto.split(",")[0].trim().toLowerCase() === "https";
  }
  return false;
};

const getAuthCookieOptions = (req) => {
  const secure = isHttpsRequest(req);
  return {
    httpOnly: true,
    secure,
    sameSite: isProduction ? "none" : "lax",
    path: "/",
    maxAge: 1000 * 60 * 60 * 24 * 30, // 30 days
  };
};

const getClearCookieOptions = (req) => {
  const secure = isHttpsRequest(req);
  return {
    httpOnly: true,
    secure,
    sameSite: isProduction ? "none" : "lax",
    path: "/",
  };
};

module.exports = {
  getAuthCookieOptions,
  getClearCookieOptions,
};
