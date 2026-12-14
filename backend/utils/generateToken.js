const jwt = require("jsonwebtoken");

const generateToken = (userId, tokenVersion = 0, sessionId = null) => {
  return jwt.sign({ userId, tokenVersion, sessionId }, process.env.JWT_SECRET, {
    expiresIn: "30d",
  });
};

module.exports = generateToken;
