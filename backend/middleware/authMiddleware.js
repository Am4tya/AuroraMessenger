const jwt = require("jsonwebtoken");
const response = require("../utils/responseHandler");
const User = require("../models/User");
const { getClearCookieOptions } = require("../utils/cookieConfig");

const authMiddleware = async (req, res, next) => {
  const authToken = req.cookies?.auth_token;

  if (!authToken) {
    return response(
      res,
      401,
      "authorization token missing. please provide token",
    );
  }

  try {
    const decode = jwt.verify(authToken, process.env.JWT_SECRET);
    const user = await User.findById(decode.userId)
      .select("tokenVersion loginSessions")
      .lean();

    if (!user) {
      res.clearCookie("auth_token", getClearCookieOptions(req));
      return response(res, 401, "Account no longer exists");
    }

    const tokenVer = decode.tokenVersion ?? 0;
    const currentVer = user.tokenVersion ?? 0;
    if (tokenVer !== currentVer) {
      res.clearCookie("auth_token", getClearCookieOptions(req));
      return response(
        res,
        401,
        "Session has been signed out. Please sign in again.",
      );
    }

    // Per-device session verification (supports individual session revocation)
    if (decode.sessionId) {
      const activeSession = (user.loginSessions || []).find(
        (s) => s.sessionId === decode.sessionId,
      );
      if (!activeSession) {
        res.clearCookie("auth_token", getClearCookieOptions(req));
        return response(
          res,
          401,
          "This device session was revoked. Please sign in again.",
        );
      }

      // Throttled lastActiveAt refresh (at most once every 5 minutes)
      const lastActive = activeSession.lastActiveAt
        ? new Date(activeSession.lastActiveAt).getTime()
        : 0;
      if (Date.now() - lastActive > 5 * 60 * 1000) {
        User.updateOne(
          { _id: decode.userId, "loginSessions.sessionId": decode.sessionId },
          { $set: { "loginSessions.$.lastActiveAt": new Date() } },
        ).catch(() => {});
      }
    }

    req.user = decode;
    next();
  } catch (error) {
    res.clearCookie("auth_token", getClearCookieOptions(req));
    return response(res, 401, "Invalid or expired token");
  }
};

module.exports = authMiddleware;
