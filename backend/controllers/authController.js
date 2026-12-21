const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const response = require("../utils/responseHandler");
const User = require("../models/User");
const otpGenerate = require("../utils/otpGenerater");
const sendOtpToEmail = require("../services/emailService");
const tiwilloService = require("../services/twilloService");
const generateToken = require("../utils/generateToken");
const {
  getAuthCookieOptions,
  getClearCookieOptions,
} = require("../utils/cookieConfig");
const { uploadFileToCloudinary } = require("../config/CloudinaryConfig");
const Conversation = require("../models/Conversation");

const MALE_AVATARS = [
  "https://api.dicebear.com/9.x/avataaars/svg?seed=Liam&top=shortFlat&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=20&backgroundColor=c7d2fe",
  "https://api.dicebear.com/9.x/avataaars/svg?seed=Noah&top=shortCurly&eyes=happy&eyebrows=defaultNatural&mouth=smile&facialHairProbability=40&backgroundColor=bae6fd",
  "https://api.dicebear.com/9.x/avataaars/svg?seed=Ethan&top=dreads01&eyes=default&eyebrows=defaultNatural&mouth=twinkle&facialHairProbability=30&backgroundColor=a7f3d0",
  "https://api.dicebear.com/9.x/avataaars/svg?seed=Lucas&top=shortWaved&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=ddd6fe",
  "https://api.dicebear.com/9.x/avataaars/svg?seed=Mason&top=theCaesar&eyes=happy&eyebrows=defaultNatural&mouth=smile&facialHairProbability=50&backgroundColor=fde68a",
  "https://api.dicebear.com/9.x/avataaars/svg?seed=Oliver&top=shortRound&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=bfdbfe",
];

const FEMALE_AVATARS = [
  "https://api.dicebear.com/9.x/avataaars/svg?seed=Emma&top=longButNotTooLong&eyes=happy&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=fbcfe8",
  "https://api.dicebear.com/9.x/avataaars/svg?seed=Sophia&top=straight01&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=ddd6fe",
  "https://api.dicebear.com/9.x/avataaars/svg?seed=Mia&top=curly&eyes=happy&eyebrows=defaultNatural&mouth=twinkle&facialHairProbability=0&backgroundColor=fecdd3",
  "https://api.dicebear.com/9.x/avataaars/svg?seed=Ava&top=bob&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=c7d2fe",
  "https://api.dicebear.com/9.x/avataaars/svg?seed=Isabella&top=curvy&eyes=happy&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=a7f3d0",
  "https://api.dicebear.com/9.x/avataaars/svg?seed=Aria&top=miaWallace&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=fde68a",
];

const hashPassword = (password) => {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
};

const verifyPassword = (password, storedHash) => {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, key] = storedHash.split(":");
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuffer = Buffer.from(key, "hex");
  if (derived.length !== keyBuffer.length) return false;
  return crypto.timingSafeEqual(derived, keyBuffer);
};

const parseUserAgent = (ua = "") => {
  let browser = "Web Browser";
  if (/Edg\//i.test(ua)) browser = "Microsoft Edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/Chrome\//i.test(ua)) browser = "Google Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Mozilla Firefox";
  else if (/Safari\//i.test(ua)) browser = "Apple Safari";

  let os = "Unknown OS";
  if (/Windows NT/i.test(ua)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  const device = /Mobile|Android|iPhone|iPad/i.test(ua) ? "Mobile" : "Desktop";
  return { device, browser, os };
};

const recordLoginSession = async (user, req) => {
  const sessionId = crypto.randomUUID
    ? crypto.randomUUID()
    : crypto.randomBytes(16).toString("hex");
  try {
    const ua = req.headers?.["user-agent"] || "";
    const parsed = parseUserAgent(ua);
    const forwarded = req.headers?.["x-forwarded-for"];
    const rawIp =
      (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(",")[0]) ||
      req.ip ||
      req.socket?.remoteAddress ||
      "Local";
    const ipAddress = rawIp.replace("::ffff:", "").replace("::1", "127.0.0.1");

    const now = new Date();
    const entry = {
      sessionId,
      ...parsed,
      ipAddress,
      loggedInAt: now,
      lastActiveAt: now,
    };
    const existing = Array.isArray(user.loginSessions)
      ? user.loginSessions
      : [];
    user.loginSessions = [entry, ...existing].slice(0, 15);
    await user.save();
  } catch (err) {
    console.error("Failed to record login session:", err);
  }
  return sessionId;
};

const setAuthCookie = (req, res, userId, tokenVersion = 0, sessionId = null) => {
  const token = generateToken(userId, tokenVersion, sessionId);
  res.cookie("auth_token", token, getAuthCookieOptions(req));
  return token;
};

// Sign Up with Email or Phone Number + Password -> sends OTP before verifying & logging in
const signUp = async (req, res) => {
  try {
    const {
      username,
      email,
      phoneNumber,
      phoneSuffix,
      password,
      gender,
      about,
      profilePicture,
      agreed,
    } = req.body;

    if (!username || !username.trim()) {
      return response(res, 400, "Full name / username is required");
    }
    if (!email && !phoneNumber) {
      return response(
        res,
        400,
        "Please provide either an email or phone number",
      );
    }
    if (!password || password.length < 6) {
      return response(res, 400, "Password must be at least 6 characters long");
    }

    const normalizedEmail = email ? email.trim().toLowerCase() : undefined;
    const normalizedPhone = phoneNumber
      ? phoneNumber.trim().replace(/\s+/g, "")
      : undefined;
    const normalizedSuffix = normalizedPhone ? phoneSuffix || "+977" : undefined;

    let user = null;

    if (normalizedEmail) {
      const existingEmail = await User.findOne({ email: normalizedEmail });
      if (existingEmail && existingEmail.isVerified) {
        return response(
          res,
          409,
          "An account with this email already exists. Please Sign In instead.",
        );
      }
      if (existingEmail) user = existingEmail;
    }

    if (normalizedPhone) {
      const existingPhone = await User.findOne({ phoneNumber: normalizedPhone });
      if (existingPhone && existingPhone.isVerified) {
        return response(
          res,
          409,
          "An account with this phone number already exists. Please Sign In instead.",
        );
      }
      if (existingPhone && !user) user = existingPhone;
    }

    const normalizedGender =
      gender === "female" ? "female" : gender === "other" ? "other" : "male";
    const avatarPool =
      normalizedGender === "female" ? FEMALE_AVATARS : MALE_AVATARS;

    let avatarUrl =
      profilePicture ||
      avatarPool[Math.floor(Math.random() * avatarPool.length)];

    if (req.file) {
      const uploadResult = await uploadFileToCloudinary(req.file);
      if (uploadResult?.secure_url) {
        avatarUrl = uploadResult.secure_url;
      }
    }

    if (!user) {
      user = new User({
        email: normalizedEmail,
        phoneNumber: normalizedPhone,
        phoneSuffix: normalizedSuffix,
      });
    }

    user.username = username.trim();
    user.passwordHash = hashPassword(password);
    user.gender = normalizedGender;
    user.profilePicture = avatarUrl;
    user.about = about?.trim() || "Hey there! I am using Aurora.";
    user.isVerified = false;
    user.agreed = agreed !== undefined ? Boolean(agreed) : true;

    // Send OTP to email or phone before granting access
    if (normalizedEmail) {
      const otp = otpGenerate();
      user.emailOtp = otp;
      user.emailOtpExpiry = new Date(Date.now() + 5 * 60 * 1000);
      await user.save();
      await sendOtpToEmail(normalizedEmail, otp);

      return response(res, 200, "Verification OTP sent to your email", {
        requiresOtp: true,
        channel: "email",
        email: normalizedEmail,
      });
    } else {
      const fullPhoneNumber = `${normalizedSuffix}${normalizedPhone}`;
      await tiwilloService.sendOtpToPhoneNumber(fullPhoneNumber);
      await user.save();

      return response(res, 200, "Verification OTP sent to your phone number", {
        requiresOtp: true,
        channel: "phone",
        phoneNumber: normalizedPhone,
        phoneSuffix: normalizedSuffix,
      });
    }
  } catch (error) {
    console.error("SignUp error:", error);
    return response(
      res,
      500,
      error.message || "Failed to create account or send OTP",
    );
  }
};

// Sign In with Email or Phone Number + Password -> sends OTP before granting access
const loginWithPassword = async (req, res) => {
  try {
    const { identifier, email, phoneNumber, password } = req.body;
    const rawIdentifier = (identifier || email || phoneNumber || "").trim();

    if (!rawIdentifier || !password) {
      return response(
        res,
        400,
        "Email or phone number and password are required",
      );
    }

    const isEmail = rawIdentifier.includes("@");
    const cleanedPhone = rawIdentifier.replace(/[\s-]/g, "");

    const query = isEmail
      ? { email: rawIdentifier.toLowerCase() }
      : { phoneNumber: cleanedPhone };

    const userWithPassword = await User.findOne(query).select("+passwordHash");

    if (!userWithPassword) {
      return response(res, 404, "No account found with those credentials");
    }

    if (!userWithPassword.passwordHash) {
      return response(
        res,
        400,
        "This account doesn't have a password yet. Click 'Forgot or set password?' below to create one with OTP.",
      );
    }

    const isValid = verifyPassword(password, userWithPassword.passwordHash);
    if (!isValid) {
      return response(res, 401, "Invalid password");
    }

    // Send OTP via the channel used for login
    if (isEmail || (!userWithPassword.phoneNumber && userWithPassword.email)) {
      const otp = otpGenerate();
      userWithPassword.emailOtp = otp;
      userWithPassword.emailOtpExpiry = new Date(Date.now() + 5 * 60 * 1000);
      await userWithPassword.save();
      await sendOtpToEmail(userWithPassword.email, otp);

      return response(res, 200, "Verification OTP sent to your email", {
        requiresOtp: true,
        channel: "email",
        email: userWithPassword.email,
      });
    }

    if (userWithPassword.phoneNumber) {
      const suffix = userWithPassword.phoneSuffix || "+977";
      const fullPhoneNumber = `${suffix}${userWithPassword.phoneNumber}`;
      await tiwilloService.sendOtpToPhoneNumber(fullPhoneNumber);

      return response(res, 200, "Verification OTP sent to your phone number", {
        requiresOtp: true,
        channel: "phone",
        phoneNumber: userWithPassword.phoneNumber,
        phoneSuffix: suffix,
      });
    }

    return response(
      res,
      400,
      "No email or phone number associated with this account",
    );
  } catch (error) {
    console.error("Login error:", error);
    return response(res, 500, error.message || "Failed to send login OTP");
  }
};

// Request OTP to set or reset password (also lets existing OTP-only accounts set a password)
const requestPasswordReset = async (req, res) => {
  try {
    const { identifier, email, phoneNumber } = req.body;
    const rawIdentifier = (identifier || email || phoneNumber || "").trim();

    if (!rawIdentifier) {
      return response(res, 400, "Please enter your email or phone number");
    }

    const isEmail = rawIdentifier.includes("@");
    const cleanedPhone = rawIdentifier.replace(/[\s-]/g, "");
    const query = isEmail
      ? { email: rawIdentifier.toLowerCase() }
      : { phoneNumber: cleanedPhone };

    const user = await User.findOne(query);
    if (!user) {
      return response(res, 404, "No account found with that email or number");
    }

    if (isEmail || (!user.phoneNumber && user.email)) {
      const otp = otpGenerate();
      user.emailOtp = otp;
      user.emailOtpExpiry = new Date(Date.now() + 5 * 60 * 1000);
      await user.save();
      await sendOtpToEmail(user.email, otp);

      return response(res, 200, "Verification OTP sent to your email", {
        channel: "email",
        email: user.email,
      });
    }

    if (user.phoneNumber) {
      const suffix = user.phoneSuffix || "+977";
      const fullPhoneNumber = `${suffix}${user.phoneNumber}`;
      await tiwilloService.sendOtpToPhoneNumber(fullPhoneNumber);

      return response(res, 200, "Verification OTP sent to your phone number", {
        channel: "phone",
        phoneNumber: user.phoneNumber,
        phoneSuffix: suffix,
      });
    }

    return response(
      res,
      400,
      "No email or phone number associated with this account",
    );
  } catch (error) {
    console.error("Password reset request error:", error);
    return response(res, 500, error.message || "Failed to send reset OTP");
  }
};

// Step 2 of password reset: verify OTP first and issue a short-lived reset token
const verifyResetOtp = async (req, res) => {
  try {
    const { email, phoneNumber, phoneSuffix, otp } = req.body;

    if (!otp || String(otp).length !== 6) {
      return response(res, 400, "Please enter the 6-digit OTP");
    }

    let user;
    if (email) {
      user = await User.findOne({ email: email.trim().toLowerCase() });
      if (!user) {
        return response(res, 404, "User not found");
      }
      const now = new Date();
      if (
        !user.emailOtp ||
        String(user.emailOtp) !== String(otp) ||
        now > new Date(user.emailOtpExpiry)
      ) {
        return response(res, 400, "Invalid or expired OTP");
      }
      user.emailOtp = null;
      user.emailOtpExpiry = null;
      await user.save();
    } else if (phoneNumber) {
      const normalizedPhone = phoneNumber.trim().replace(/\s+/g, "");
      const suffix = phoneSuffix || "+977";
      user = await User.findOne({ phoneNumber: normalizedPhone });
      if (!user) {
        return response(res, 404, "User not found");
      }
      const result = await tiwilloService.verifyOtp(
        `${suffix}${normalizedPhone}`,
        otp,
      );
      if (result.status !== "approved") {
        return response(res, 400, "Invalid OTP");
      }
    } else {
      return response(res, 400, "Email or phone number is required");
    }

    const resetToken = jwt.sign(
      { userId: user._id.toString(), purpose: "password_reset" },
      process.env.JWT_SECRET,
      { expiresIn: "10m" },
    );

    return response(res, 200, "OTP verified. You can now set a new password.", {
      resetToken,
    });
  } catch (error) {
    console.error("Verify reset OTP error:", error);
    return response(res, 500, error.message || "Failed to verify OTP");
  }
};

// Step 3 of password reset: set new password using verified resetToken, then sign in
const resetPasswordWithOtp = async (req, res) => {
  try {
    const { resetToken, newPassword } = req.body;

    if (!resetToken) {
      return response(res, 400, "Please verify your OTP first");
    }
    if (!newPassword || newPassword.length < 6) {
      return response(
        res,
        400,
        "New password must be at least 6 characters long",
      );
    }

    let decoded;
    try {
      decoded = jwt.verify(resetToken, process.env.JWT_SECRET);
    } catch (err) {
      return response(
        res,
        400,
        "Reset session expired. Please request a new OTP.",
      );
    }

    if (decoded.purpose !== "password_reset" || !decoded.userId) {
      return response(res, 400, "Invalid reset token");
    }

    const user = await User.findById(decoded.userId);
    if (!user) {
      return response(res, 404, "User not found");
    }

    user.passwordHash = hashPassword(newPassword);
    user.isVerified = true;
    const sessionId = await recordLoginSession(user, req);

    const safeUser = await User.findById(user._id);
    const token = setAuthCookie(
      req,
      res,
      safeUser._id,
      safeUser.tokenVersion || 0,
      sessionId,
    );

    return response(res, 200, "Password saved! Welcome to Aurora.", {
      token,
      user: safeUser,
    });
  } catch (error) {
    console.error("Reset password error:", error);
    return response(res, 500, error.message || "Failed to reset password");
  }
};

// Resend / send OTP
const sendOtp = async (req, res) => {
  const { phoneNumber, phoneSuffix, email } = req.body;
  const otp = otpGenerate();
  const expiry = new Date(Date.now() + 5 * 60 * 1000);
  let user;
  try {
    if (email) {
      const normalizedEmail = email.trim().toLowerCase();
      user = await User.findOne({ email: normalizedEmail });

      if (!user) {
        return response(res, 404, "Account not found");
      }
      user.emailOtp = otp;
      user.emailOtpExpiry = expiry;
      await user.save();
      await sendOtpToEmail(normalizedEmail, otp);

      return response(res, 200, "OTP sent to your email", {
        email: normalizedEmail,
      });
    }
    if (!phoneNumber || !phoneSuffix) {
      return response(res, 400, "Phone number and phone suffix are required");
    }
    const normalizedPhone = phoneNumber.trim().replace(/\s+/g, "");
    const fullPhoneNumber = `${phoneSuffix}${normalizedPhone}`;
    user = await User.findOne({ phoneNumber: normalizedPhone });
    if (!user) {
      return response(res, 404, "Account not found");
    }

    await tiwilloService.sendOtpToPhoneNumber(fullPhoneNumber);

    return response(res, 200, "OTP sent successfully", {
      phoneNumber: normalizedPhone,
      phoneSuffix,
    });
  } catch (error) {
    console.error(error);
    return response(res, 500, error.message || "Failed to send OTP");
  }
};

// Verify OTP and issue auth_token cookie
const verifyOtp = async (req, res) => {
  const { phoneNumber, phoneSuffix, email, otp } = req.body;

  try {
    let user;
    if (email) {
      user = await User.findOne({ email: email.trim().toLowerCase() });
      if (!user) {
        return response(res, 404, "User not found");
      }

      const now = new Date();
      if (
        !user.emailOtp ||
        String(user.emailOtp) !== String(otp) ||
        now > new Date(user.emailOtpExpiry)
      ) {
        return response(res, 400, "Invalid or expired OTP");
      }
      user.isVerified = true;
      user.emailOtp = null;
      user.emailOtpExpiry = null;
      await user.save();
    } else {
      if (!phoneNumber || !phoneSuffix) {
        return response(res, 400, "Phone number and phone suffix are required");
      }
      const normalizedPhone = phoneNumber.trim().replace(/\s+/g, "");
      const fullPhoneNumber = `${phoneSuffix}${normalizedPhone}`;
      user = await User.findOne({ phoneNumber: normalizedPhone });
      if (!user) {
        return response(res, 404, "User not found");
      }
      const result = await tiwilloService.verifyOtp(fullPhoneNumber, otp);
      if (result.status !== "approved") {
        return response(res, 400, "Invalid OTP");
      }
      user.isVerified = true;
      await user.save();
    }
    const sessionId = await recordLoginSession(user, req);
    const safeUser = await User.findById(user._id);
    const token = setAuthCookie(
      req,
      res,
      safeUser._id,
      safeUser.tokenVersion || 0,
      sessionId,
    );
    return response(res, 200, "OTP verified successfully", {
      token,
      user: safeUser,
    });
  } catch (error) {
    console.error(error);
    return response(res, 500, error.message || "Internal server error");
  }
};

const updateProfile = async (req, res) => {
  const { username, agreed, about, gender } = req.body;
  const userId = req.user.userId;

  try {
    const user = await User.findById(userId);
    const file = req.file;
    if (file) {
      const uploadResult = await uploadFileToCloudinary(file);
      user.profilePicture = uploadResult?.secure_url;
    } else if (req.body.profilePicture) {
      user.profilePicture = req.body.profilePicture;
    }

    if (username) user.username = username;
    if (agreed) user.agreed = agreed;
    if (about !== undefined) user.about = about;
    if (gender && ["male", "female", "other"].includes(gender)) {
      user.gender = gender;
    }
    await user.save();

    return response(res, 200, "user profile updated successfully", user);
  } catch (error) {
    console.error(error);
    return response(res, 500, "Internal server error");
  }
};

const checkAuthenticated = async (req, res) => {
  try {
    const userId = req.user.userId;
    if (!userId) {
      return response(
        res,
        404,
        "unauthorized! please login to access the app",
      );
    }
    const user = await User.findById(userId);
    if (!user) {
      return response(res, 404, "User not found");
    }

    const safeUser = await User.findById(user._id).populate(
      "blockedUsers",
      "username profilePicture email phoneNumber",
    );
    return response(res, 200, "user retrived and allow to use Aurora", safeUser);
  } catch (error) {
    console.error(error);
    return response(res, 500, "Internal server error");
  }
};

const logout = async (req, res) => {
  try {
    const authToken = req.cookies?.auth_token;
    if (authToken) {
      try {
        const decoded = jwt.verify(authToken, process.env.JWT_SECRET);
        if (decoded?.userId && decoded?.sessionId) {
          await User.updateOne(
            { _id: decoded.userId },
            { $pull: { loginSessions: { sessionId: decoded.sessionId } } },
          );
        }
      } catch {
        // Ignore expired token on logout
      }
    }
    res.clearCookie("auth_token", getClearCookieOptions(req));
    return response(res, 200, "user logout successfully");
  } catch (error) {
    console.error(error);
    return response(res, 500, "Internal server error");
  }
};

// Get contacts for chat list: friends + existing 1-on-1 conversations + group chats
const getAllUsers = async (req, res) => {
  const loggedInUser = req.user.userId;
  try {
    const currentUser = await User.findById(loggedInUser).lean();
    const friendIds = (currentUser?.friends || []).map((id) => id.toString());

    const existingConversations = await Conversation.find({
      participants: loggedInUser,
    })
      .populate(
        "participants",
        "username profilePicture isOnline lastSeen about publicKey keyFingerprint",
      )
      .populate("admins", "username profilePicture")
      .populate({
        path: "lastMessage",
        select:
          "content contentType createdAt sender receiver isEncrypted encryptionMeta",
        populate: { path: "sender", select: "username" },
      })
      .lean();

    const directConvs = existingConversations.filter((c) => !c.isGroup);
    const groupConvs = existingConversations.filter((c) => c.isGroup);

    const conversationPartnerIds = directConvs.flatMap((conv) =>
      conv.participants
        .map((p) => (p?._id || p).toString())
        .filter((id) => id !== loggedInUser.toString()),
    );

    const visibleUserIds = Array.from(
      new Set([...friendIds, ...conversationPartnerIds]),
    );

    const users = await User.find({
      _id: { $in: visibleUserIds },
    })
      .select(
        "username profilePicture lastSeen isOnline about phoneNumber phoneSuffix email publicKey keyFingerprint",
      )
      .lean();

    const directEntries = users.map((u) => {
      const conv =
        directConvs.find((c) =>
          c.participants.some((p) => (p?._id || p).toString() === u._id.toString()),
        ) || null;

      return {
        ...u,
        isGroup: false,
        isFriend: friendIds.includes(u._id.toString()),
        conversation: conv,
        isPinned: Boolean(
          conv?.pinnedBy?.some((id) => id.toString() === loggedInUser.toString()),
        ),
        isMuted: Boolean(
          conv?.mutedBy?.some((id) => id.toString() === loggedInUser.toString()),
        ),
        isArchived: Boolean(
          conv?.archivedBy?.some(
            (id) => id.toString() === loggedInUser.toString(),
          ),
        ),
      };
    });

    const groupEntries = groupConvs.map((g) => ({
      _id: g._id,
      isGroup: true,
      username: g.groupName,
      profilePicture: g.groupAvatar,
      about: g.groupDescription,
      participants: g.participants,
      admins: g.admins,
      conversation: g,
      isPinned: Boolean(
        g.pinnedBy?.some((id) => id.toString() === loggedInUser.toString()),
      ),
      isMuted: Boolean(
        g.mutedBy?.some((id) => id.toString() === loggedInUser.toString()),
      ),
      isArchived: Boolean(
        g.archivedBy?.some((id) => id.toString() === loggedInUser.toString()),
      ),
    }));

    const combined = [...directEntries, ...groupEntries];

    // Sort: Pinned chats first, then latest message timestamp, then alphabetically
    combined.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      const timeA = a.conversation?.lastMessage?.createdAt
        ? new Date(a.conversation.lastMessage.createdAt).getTime()
        : 0;
      const timeB = b.conversation?.lastMessage?.createdAt
        ? new Date(b.conversation.lastMessage.createdAt).getTime()
        : 0;
      if (timeB !== timeA) return timeB - timeA;
      return (a.username || "").localeCompare(b.username || "");
    });

    return response(res, 200, "users retrieved successfully", combined);
  } catch (error) {
    console.error(error);
    return response(res, 500, "Internal server error");
  }
};

// Search all users by username, email, or phone number
const searchUsers = async (req, res) => {
  const loggedInUser = req.user.userId;
  const query = (req.query.q || "").trim();

  try {
    const currentUser = await User.findById(loggedInUser).lean();
    const friendSet = new Set(
      (currentUser?.friends || []).map((id) => id.toString()),
    );
    const sentSet = new Set(
      (currentUser?.sentFriendRequests || []).map((id) => id.toString()),
    );
    const receivedSet = new Set(
      (currentUser?.friendRequests || []).map((r) => r.from?.toString()),
    );

    const filter = {
      _id: { $ne: loggedInUser },
      username: { $exists: true, $ne: "" },
    };

    if (query) {
      const regex = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [
        { username: regex },
        { email: regex },
        { phoneNumber: regex },
      ];
    }

    const users = await User.find(filter)
      .select(
        "username profilePicture about email phoneNumber phoneSuffix isOnline lastSeen",
      )
      .limit(30)
      .lean();

    const enriched = users.map((u) => {
      const idStr = u._id.toString();
      let relationship = "none";
      if (friendSet.has(idStr)) relationship = "friend";
      else if (sentSet.has(idStr)) relationship = "request_sent";
      else if (receivedSet.has(idStr)) relationship = "request_received";
      return { ...u, relationship };
    });

    return response(res, 200, "Users fetched successfully", enriched);
  } catch (error) {
    console.error("Search users error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Get friends, incoming requests, and sent requests
const getFriendsOverview = async (req, res) => {
  const loggedInUser = req.user.userId;
  try {
    const user = await User.findById(loggedInUser)
      .populate(
        "friends",
        "username profilePicture about email phoneNumber phoneSuffix isOnline lastSeen",
      )
      .populate(
        "friendRequests.from",
        "username profilePicture about email phoneNumber phoneSuffix isOnline lastSeen",
      )
      .populate(
        "sentFriendRequests",
        "username profilePicture about email phoneNumber phoneSuffix isOnline lastSeen",
      )
      .lean();

    if (!user) {
      return response(res, 404, "User not found");
    }

    const incomingRequests = (user.friendRequests || [])
      .filter((r) => r.from)
      .map((r) => ({
        ...r.from,
        requestedAt: r.createdAt,
      }));

    return response(res, 200, "Friends overview retrieved", {
      friends: user.friends || [],
      incomingRequests,
      sentRequests: user.sentFriendRequests || [],
    });
  } catch (error) {
    console.error("Friends overview error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Send friend request
const sendFriendRequest = async (req, res) => {
  const senderId = req.user.userId;
  const { targetUserId } = req.params;

  try {
    if (senderId.toString() === targetUserId.toString()) {
      return response(res, 400, "You cannot add yourself as a friend");
    }

    const [sender, target] = await Promise.all([
      User.findById(senderId),
      User.findById(targetUserId),
    ]);

    if (!sender || !target) {
      return response(res, 404, "User not found");
    }

    if (sender.friends.some((id) => id.toString() === targetUserId)) {
      return response(res, 400, "You are already friends");
    }

    // If target already sent us a request, auto-accept!
    const existingIncoming = sender.friendRequests.find(
      (r) => r.from.toString() === targetUserId,
    );
    if (existingIncoming) {
      sender.friendRequests = sender.friendRequests.filter(
        (r) => r.from.toString() !== targetUserId,
      );
      target.sentFriendRequests = target.sentFriendRequests.filter(
        (id) => id.toString() !== senderId.toString(),
      );
      sender.friends.addToSet(target._id);
      target.friends.addToSet(sender._id);
      await Promise.all([sender.save(), target.save()]);

      if (req.io && req.socketUserMap) {
        const targetSocketId = req.socketUserMap.get(targetUserId);
        if (targetSocketId) {
          req.io.to(targetSocketId).emit("friend_request_accepted", {
            user: {
              _id: sender._id,
              username: sender.username,
              profilePicture: sender.profilePicture,
              about: sender.about,
            },
          });
        }
      }

      return response(res, 200, "Friend request accepted automatically", {
        relationship: "friend",
      });
    }

    if (
      target.friendRequests.some(
        (r) => r.from.toString() === senderId.toString(),
      )
    ) {
      return response(res, 400, "Friend request already sent");
    }

    target.friendRequests.push({ from: sender._id });
    sender.sentFriendRequests.addToSet(target._id);
    await Promise.all([sender.save(), target.save()]);

    // Real-time socket notification
    if (req.io && req.socketUserMap) {
      const targetSocketId = req.socketUserMap.get(targetUserId);
      if (targetSocketId) {
        req.io.to(targetSocketId).emit("friend_request_received", {
          from: {
            _id: sender._id,
            username: sender.username,
            profilePicture: sender.profilePicture,
            about: sender.about,
            email: sender.email,
            phoneNumber: sender.phoneNumber,
            phoneSuffix: sender.phoneSuffix,
          },
          requestedAt: new Date(),
        });
      }
    }

    return response(res, 200, "Friend request sent", {
      relationship: "request_sent",
    });
  } catch (error) {
    console.error("Send friend request error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Accept friend request
const acceptFriendRequest = async (req, res) => {
  const userId = req.user.userId;
  const { requesterId } = req.params;

  try {
    const [user, requester] = await Promise.all([
      User.findById(userId),
      User.findById(requesterId),
    ]);

    if (!user || !requester) {
      return response(res, 404, "User not found");
    }

    user.friendRequests = user.friendRequests.filter(
      (r) => r.from.toString() !== requesterId,
    );
    requester.sentFriendRequests = requester.sentFriendRequests.filter(
      (id) => id.toString() !== userId.toString(),
    );

    user.friends.addToSet(requester._id);
    requester.friends.addToSet(user._id);

    await Promise.all([user.save(), requester.save()]);

    if (req.io && req.socketUserMap) {
      const requesterSocketId = req.socketUserMap.get(requesterId);
      if (requesterSocketId) {
        req.io.to(requesterSocketId).emit("friend_request_accepted", {
          user: {
            _id: user._id,
            username: user.username,
            profilePicture: user.profilePicture,
            about: user.about,
          },
        });
      }
    }

    return response(res, 200, "Friend request accepted", {
      friend: {
        _id: requester._id,
        username: requester.username,
        profilePicture: requester.profilePicture,
        about: requester.about,
      },
    });
  } catch (error) {
    console.error("Accept friend request error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Decline or cancel friend request
const declineFriendRequest = async (req, res) => {
  const userId = req.user.userId;
  const { targetUserId } = req.params;

  try {
    const [user, other] = await Promise.all([
      User.findById(userId),
      User.findById(targetUserId),
    ]);

    if (!user || !other) {
      return response(res, 404, "User not found");
    }

    // Handles both declining an incoming request and canceling a sent request
    user.friendRequests = user.friendRequests.filter(
      (r) => r.from.toString() !== targetUserId,
    );
    user.sentFriendRequests = user.sentFriendRequests.filter(
      (id) => id.toString() !== targetUserId,
    );
    other.friendRequests = other.friendRequests.filter(
      (r) => r.from.toString() !== userId.toString(),
    );
    other.sentFriendRequests = other.sentFriendRequests.filter(
      (id) => id.toString() !== userId.toString(),
    );

    await Promise.all([user.save(), other.save()]);
    return response(res, 200, "Friend request removed");
  } catch (error) {
    console.error("Decline friend request error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Remove friend
const removeFriend = async (req, res) => {
  const userId = req.user.userId;
  const { friendId } = req.params;

  try {
    const [user, friend] = await Promise.all([
      User.findById(userId),
      User.findById(friendId),
    ]);

    if (!user || !friend) {
      return response(res, 404, "User not found");
    }

    user.friends = user.friends.filter((id) => id.toString() !== friendId);
    friend.friends = friend.friends.filter(
      (id) => id.toString() !== userId.toString(),
    );

    await Promise.all([user.save(), friend.save()]);
    return response(res, 200, "Friend removed");
  } catch (error) {
    console.error("Remove friend error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Update privacy settings
const updatePrivacySettings = async (req, res) => {
  const userId = req.user.userId;
  const { showOnlineStatus, showLastSeen, readReceipts, typingIndicator } =
    req.body;

  try {
    const user = await User.findById(userId);
    if (!user) {
      return response(res, 404, "User not found");
    }

    if (!user.privacySettings) {
      user.privacySettings = {};
    }
    if (typeof showOnlineStatus === "boolean") {
      user.privacySettings.showOnlineStatus = showOnlineStatus;
    }
    if (typeof showLastSeen === "boolean") {
      user.privacySettings.showLastSeen = showLastSeen;
    }
    if (typeof readReceipts === "boolean") {
      user.privacySettings.readReceipts = readReceipts;
    }
    if (typeof typingIndicator === "boolean") {
      user.privacySettings.typingIndicator = typingIndicator;
    }

    await user.save();

    // Broadcast updated online visibility if toggled
    if (typeof showOnlineStatus === "boolean" && req.io) {
      req.io.emit("user_status", {
        userId: user._id.toString(),
        isOnline: showOnlineStatus,
        lastSeen: user.privacySettings.showLastSeen ? new Date() : null,
      });
    }

    const updated = await User.findById(userId).populate(
      "blockedUsers",
      "username profilePicture email phoneNumber",
    );
    return response(res, 200, "Privacy settings updated", updated);
  } catch (error) {
    console.error("Update privacy settings error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Change password (logged-in user)
const changePassword = async (req, res) => {
  const userId = req.user.userId;
  const { currentPassword, newPassword } = req.body;

  try {
    if (!newPassword || newPassword.length < 6) {
      return response(
        res,
        400,
        "New password must be at least 6 characters long",
      );
    }

    const user = await User.findById(userId).select("+passwordHash");
    if (!user) {
      return response(res, 404, "User not found");
    }

    if (user.passwordHash) {
      if (!currentPassword) {
        return response(res, 400, "Current password is required");
      }
      const isValid = verifyPassword(currentPassword, user.passwordHash);
      if (!isValid) {
        return response(res, 401, "Current password is incorrect");
      }
    }

    user.passwordHash = hashPassword(newPassword);
    await user.save();

    return response(res, 200, "Password updated successfully");
  } catch (error) {
    console.error("Change password error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Block a user
const blockUser = async (req, res) => {
  const userId = req.user.userId;
  const { targetUserId } = req.params;

  try {
    if (userId.toString() === targetUserId.toString()) {
      return response(res, 400, "You cannot block yourself");
    }
    const user = await User.findById(userId);
    if (!user) return response(res, 404, "User not found");

    user.blockedUsers.addToSet(targetUserId);
    await user.save();

    const updated = await User.findById(userId).populate(
      "blockedUsers",
      "username profilePicture email phoneNumber",
    );
    return response(res, 200, "User blocked", updated.blockedUsers);
  } catch (error) {
    console.error("Block user error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Unblock a user
const unblockUser = async (req, res) => {
  const userId = req.user.userId;
  const { targetUserId } = req.params;

  try {
    const user = await User.findById(userId);
    if (!user) return response(res, 404, "User not found");

    user.blockedUsers = user.blockedUsers.filter(
      (id) => id.toString() !== targetUserId.toString(),
    );
    await user.save();

    const updated = await User.findById(userId).populate(
      "blockedUsers",
      "username profilePicture email phoneNumber",
    );
    return response(res, 200, "User unblocked", updated.blockedUsers);
  } catch (error) {
    console.error("Unblock user error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Get blocked users
const getBlockedUsers = async (req, res) => {
  const userId = req.user.userId;
  try {
    const user = await User.findById(userId)
      .populate("blockedUsers", "username profilePicture email phoneNumber")
      .lean();
    return response(res, 200, "Blocked users retrieved", user?.blockedUsers || []);
  } catch (error) {
    console.error("Get blocked users error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Save / update user's ECDH P-256 public key for End-to-End Encryption
const savePublicKey = async (req, res) => {
  const userId = req.user.userId;
  const { publicKey, keyFingerprint } = req.body;
  try {
    if (!publicKey || typeof publicKey !== "string") {
      return response(res, 400, "Valid publicKey JWK string is required");
    }

    const user = await User.findByIdAndUpdate(
      userId,
      { publicKey, keyFingerprint: keyFingerprint || null },
      { returnDocument: "after" },
    ).select("_id publicKey keyFingerprint");

    if (!user) {
      return response(res, 404, "User not found");
    }

    if (req.io) {
      req.io.emit("user_public_key_updated", {
        userId: user._id,
        publicKey: user.publicKey,
        keyFingerprint: user.keyFingerprint,
      });
    }

    return response(res, 200, "E2EE public key saved", user);
  } catch (error) {
    console.error("Save public key error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Save Zero-Knowledge PBKDF2+AES-GCM encrypted private key backup blob
const saveKeyBackup = async (req, res) => {
  const userId = req.user.userId;
  const { ciphertext, iv, salt, iterations } = req.body;
  try {
    if (!ciphertext || !iv || !salt) {
      return response(res, 400, "Encrypted key backup payload is incomplete");
    }

    const user = await User.findByIdAndUpdate(
      userId,
      {
        encryptedKeyBackup: {
          ciphertext,
          iv,
          salt,
          iterations: Number(iterations) || 310000,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    ).select("encryptedKeyBackup");

    if (!user) {
      return response(res, 404, "User not found");
    }

    return response(res, 200, "Zero-knowledge key backup saved", {
      hasBackup: true,
      updatedAt: user.encryptedKeyBackup.updatedAt,
    });
  } catch (error) {
    console.error("Save key backup error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Retrieve Zero-Knowledge encrypted key backup blob for cross-device recovery
const getKeyBackup = async (req, res) => {
  const userId = req.user.userId;
  try {
    const user = await User.findById(userId)
      .select("encryptedKeyBackup publicKey keyFingerprint")
      .lean();
    if (!user) {
      return response(res, 404, "User not found");
    }
    const hasBackup = Boolean(user.encryptedKeyBackup?.ciphertext);
    return response(res, 200, "Key backup status retrieved", {
      hasBackup,
      backup: hasBackup ? user.encryptedKeyBackup : null,
      publicKey: user.publicKey || null,
      keyFingerprint: user.keyFingerprint || null,
    });
  } catch (error) {
    console.error("Get key backup error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Get login history & E2EE key info for Settings -> Security
const getSessions = async (req, res) => {
  const userId = req.user.userId;
  const currentSessionId = req.user.sessionId || null;
  try {
    const user = await User.findById(userId)
      .select(
        "loginSessions keyFingerprint publicKey encryptedKeyBackup tokenVersion createdAt",
      )
      .lean();
    if (!user) {
      return response(res, 404, "User not found");
    }
    const sessions = (user.loginSessions || []).map((s, idx) => ({
      ...s,
      isCurrent: currentSessionId
        ? s.sessionId === currentSessionId
        : idx === 0,
    }));
    return response(res, 200, "Active sessions retrieved", {
      sessions,
      currentSessionId,
      keyFingerprint: user.keyFingerprint || null,
      hasPublicKey: Boolean(user.publicKey),
      hasKeyBackup: Boolean(user.encryptedKeyBackup?.ciphertext),
      keyBackupUpdatedAt: user.encryptedKeyBackup?.updatedAt || null,
      tokenVersion: user.tokenVersion || 0,
    });
  } catch (error) {
    console.error("Get sessions error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Revoke a single device session by sessionId
const revokeSession = async (req, res) => {
  const userId = req.user.userId;
  const { sessionId } = req.params;
  try {
    if (!sessionId) {
      return response(res, 400, "Session ID is required");
    }

    await User.updateOne(
      { _id: userId },
      { $pull: { loginSessions: { sessionId } } },
    );

    const revokedCurrent = req.user.sessionId === sessionId;
    if (revokedCurrent) {
      res.clearCookie("auth_token", getClearCookieOptions(req));
    }

    return response(res, 200, "Device session revoked", {
      sessionId,
      revokedCurrent,
    });
  } catch (error) {
    console.error("Revoke session error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Sign out of all devices by incrementing tokenVersion
const logoutAllDevices = async (req, res) => {
  const userId = req.user.userId;
  try {
    await User.findByIdAndUpdate(userId, {
      $inc: { tokenVersion: 1 },
      $set: { loginSessions: [], isOnline: false, lastSeen: new Date() },
    });
    res.clearCookie("auth_token", getClearCookieOptions(req));
    return response(res, 200, "Signed out of all devices successfully");
  } catch (error) {
    console.error("Logout all devices error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Delete account permanently
const deleteAccount = async (req, res) => {
  const userId = req.user.userId;
  try {
    await User.updateMany(
      {},
      {
        $pull: {
          friends: userId,
          sentFriendRequests: userId,
          blockedUsers: userId,
          friendRequests: { from: userId },
        },
      },
    );
    await User.findByIdAndDelete(userId);
    res.clearCookie("auth_token", getClearCookieOptions(req));
    return response(res, 200, "Account deleted permanently");
  } catch (error) {
    console.error("Delete account error:", error);
    return response(res, 500, "Internal server error");
  }
};

module.exports = {
  signUp,
  loginWithPassword,
  requestPasswordReset,
  verifyResetOtp,
  resetPasswordWithOtp,
  sendOtp,
  verifyOtp,
  updateProfile,
  updatePrivacySettings,
  changePassword,
  blockUser,
  unblockUser,
  getBlockedUsers,
  savePublicKey,
  saveKeyBackup,
  getKeyBackup,
  getSessions,
  revokeSession,
  logoutAllDevices,
  deleteAccount,
  logout,
  checkAuthenticated,
  getAllUsers,
  searchUsers,
  getFriendsOverview,
  sendFriendRequest,
  acceptFriendRequest,
  declineFriendRequest,
  removeFriend,
};
