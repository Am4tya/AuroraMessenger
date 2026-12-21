import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { toast } from "react-toastify";
import {
  FaArrowLeft,
  FaChevronDown,
  FaEnvelope,
  FaEye,
  FaEyeSlash,
  FaLock,
  FaMars,
  FaPhoneAlt,
  FaPlus,
  FaRedoAlt,
  FaShieldAlt,
  FaUser,
  FaVenus,
} from "react-icons/fa";
import {
  LuMoon,
  LuShieldCheck,
  LuSparkles,
  LuSun,
  LuVideo,
} from "react-icons/lu";
import AuroraLogo from "../../components/AuroraLogo";
import AvatarCropModal from "../../components/AvatarCropModal";
import Spinner from "../../utils/Spinner";
import countries from "../../utils/countriles";
import useUserStore from "../../store/useUserStore";
import useThemeStore from "../../store/themeStore";
import {
  loginWithPassword,
  requestPasswordReset,
  resetPasswordWithOtp,
  sendOtp,
  signUpUser,
  verifyOtp,
  verifyResetOtpApi,
} from "../../services/user.service";

const AVATARS_BY_GENDER = {
  male: [
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Liam&top=shortFlat&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=20&backgroundColor=c7d2fe",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Noah&top=shortCurly&eyes=happy&eyebrows=defaultNatural&mouth=smile&facialHairProbability=40&backgroundColor=bae6fd",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Ethan&top=dreads01&eyes=default&eyebrows=defaultNatural&mouth=twinkle&facialHairProbability=30&backgroundColor=a7f3d0",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Lucas&top=shortWaved&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=ddd6fe",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Mason&top=theCaesar&eyes=happy&eyebrows=defaultNatural&mouth=smile&facialHairProbability=50&backgroundColor=fde68a",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Oliver&top=shortRound&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=bfdbfe",
  ],
  female: [
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Emma&top=longButNotTooLong&eyes=happy&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=fbcfe8",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Sophia&top=straight01&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=ddd6fe",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Mia&top=curly&eyes=happy&eyebrows=defaultNatural&mouth=twinkle&facialHairProbability=0&backgroundColor=fecdd3",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Ava&top=bob&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=c7d2fe",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Isabella&top=curvy&eyes=happy&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=a7f3d0",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Aria&top=miaWallace&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=fde68a",
  ],
};

const Login = () => {
  const navigate = useNavigate();
  const { setUser } = useUserStore();
  const { theme, setTheme } = useThemeStore();

  // Only two clean tabs: "signin" | "signup"
  const [authMode, setAuthMode] = useState("signin");
  const [signupMethod, setSignupMethod] = useState("email");

  // Sign In state
  const [loginIdentifier, setLoginIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Sign Up state
  const [signupUsername, setSignupUsername] = useState("");
  const [signupGender, setSignupGender] = useState("male");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPhone, setSignupPhone] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupConfirmPassword, setSignupConfirmPassword] = useState("");
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [signupAvatar, setSignupAvatar] = useState(AVATARS_BY_GENDER.male[0]);
  const [signupAvatarPreview, setSignupAvatarPreview] = useState(null);
  const [signupAvatarFile, setSignupAvatarFile] = useState(null);
  const [pendingSignupCropFile, setPendingSignupCropFile] = useState(null);
  const [signupAgreed, setSignupAgreed] = useState(true);

  // Shared country dropdown state
  const [selectedCountry, setSelectedCountry] = useState(countries[0]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");

  // Mandatory OTP Verification step (used for BOTH Sign In and Sign Up)
  const [pendingOtp, setPendingOtp] = useState(null); // { channel, email, phoneNumber, phoneSuffix, origin: "signin" | "signup" }
  const [otpDigits, setOtpDigits] = useState(["", "", "", "", "", ""]);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Set / Reset Password 3-step state:
  // Step 1: Enter email/phone -> Step 2: Verify OTP -> Step 3: Set New Password
  const [resetMode, setResetMode] = useState(false);
  const [resetIdentifier, setResetIdentifier] = useState("");
  const [resetPending, setResetPending] = useState(null); // { email, phoneNumber, phoneSuffix }
  const [resetToken, setResetToken] = useState(null);
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [resetConfirmPassword, setResetConfirmPassword] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");

  const isDark = theme === "dark";

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const filteredCountries = countries.filter(
    (country) =>
      country.name.toLowerCase().includes(countrySearch.toLowerCase()) ||
      country.dialCode.includes(countrySearch),
  );

  const switchMode = (mode) => {
    setAuthMode(mode);
    setPendingOtp(null);
    setResetMode(false);
    setResetPending(null);
    setResetToken(null);
    setOtpDigits(["", "", "", "", "", ""]);
    setError("");
    setShowDropdown(false);
  };

  // Set / Reset Password Step 1 -> Send OTP
  const handleRequestReset = async (e) => {
    e.preventDefault();
    setError("");
    if (!resetIdentifier.trim()) {
      setError("Please enter your email or phone number.");
      return;
    }
    try {
      setLoading(true);
      const res = await requestPasswordReset(resetIdentifier.trim());
      if (res.status === "success") {
        setResetPending({
          email: res.data?.email || null,
          phoneNumber: res.data?.phoneNumber || null,
          phoneSuffix: res.data?.phoneSuffix || null,
        });
        setResetToken(null);
        setOtpDigits(["", "", "", "", "", ""]);
        setResendCooldown(30);
        toast.info(res.message || "Verification code sent.");
      } else {
        setError(res.message || "Could not send verification code");
      }
    } catch (err) {
      setError(err?.message || "Account not found");
    } finally {
      setLoading(false);
    }
  };

  // Set / Reset Password Step 2 -> Verify OTP ONLY first
  const handleVerifyResetOtp = async (e) => {
    e.preventDefault();
    setError("");
    const otpString = otpDigits.join("");
    if (otpString.length !== 6) {
      setError("Please enter the 6-digit verification code.");
      return;
    }
    try {
      setLoading(true);
      const res = await verifyResetOtpApi({
        email: resetPending?.email,
        phoneNumber: resetPending?.phoneNumber,
        phoneSuffix: resetPending?.phoneSuffix,
        otp: otpString,
      });
      if (res.status === "success" && res.data?.resetToken) {
        setResetToken(res.data.resetToken);
        setResetNewPassword("");
        setResetConfirmPassword("");
        toast.success("OTP verified! Now create your new password.");
      } else {
        setError(res.message || "Invalid verification code");
      }
    } catch (err) {
      setError(
        (typeof err === "string" ? err : err?.message) ||
          "Invalid or expired OTP",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResendResetOtp = async () => {
    if (!resetPending || resendCooldown > 0 || resending) return;
    setError("");
    try {
      setResending(true);
      if (resetPending.email) {
        await sendOtp(null, null, resetPending.email);
      } else {
        await sendOtp(resetPending.phoneNumber, resetPending.phoneSuffix);
      }
      setResendCooldown(30);
      setOtpDigits(["", "", "", "", "", ""]);
      toast.info("A new verification code has been sent.");
    } catch (err) {
      setError(err?.message || "Failed to resend OTP");
    } finally {
      setResending(false);
    }
  };

  // Set / Reset Password Step 3 -> Save New Password after OTP is verified
  const handleConfirmReset = async (e) => {
    e.preventDefault();
    setError("");
    if (resetNewPassword.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    try {
      setLoading(true);
      const res = await resetPasswordWithOtp({
        resetToken,
        newPassword: resetNewPassword,
      });
      if (res.status === "success") {
        setUser(res.data?.user);
        toast.success(res.message || "Password saved! Welcome to Aurora.");
        navigate("/");
      } else {
        setError(res.message || "Failed to set password");
      }
    } catch (err) {
      setError(err?.message || "Failed to save password");
    } finally {
      setLoading(false);
    }
  };

  const handleGenderChange = (gender) => {
    const avatars = AVATARS_BY_GENDER[gender] || AVATARS_BY_GENDER.male;
    setSignupGender(gender);
    if (!signupAvatarFile) {
      setSignupAvatar(avatars[0]);
    }
  };

  // Sign In Step 1 -> validates credentials & sends OTP to email or phone
  const handleSignInSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!loginIdentifier.trim() || !loginPassword) {
      setError("Please enter your email or phone number and password.");
      return;
    }

    try {
      setLoading(true);
      const response = await loginWithPassword({
        identifier: loginIdentifier.trim(),
        password: loginPassword,
      });

      if (response.status === "success" && response.data?.requiresOtp) {
        setPendingOtp({
          channel: response.data.channel,
          email: response.data.email || null,
          phoneNumber: response.data.phoneNumber || null,
          phoneSuffix: response.data.phoneSuffix || null,
          origin: "signin",
        });
        setOtpDigits(["", "", "", "", "", ""]);
        setResendCooldown(30);
        toast.info(
          response.message || "Verification OTP sent. Please check your inbox.",
        );
      } else {
        setError(response.message || "Failed to sign in");
      }
    } catch (err) {
      setError(
        (typeof err === "string" ? err : err?.message) || "Invalid credentials",
      );
    } finally {
      setLoading(false);
    }
  };

  // Sign Up Step 1 -> creates pending account & sends OTP to email or phone
  const handleSignUpSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!signupUsername.trim()) {
      setError("Please enter your display name.");
      return;
    }
    if (signupMethod === "email" && !signupEmail.trim()) {
      setError("Please enter a valid email address.");
      return;
    }
    if (signupMethod === "phone" && !/^\d{6,15}$/.test(signupPhone.trim())) {
      setError("Please enter a valid phone number (digits only).");
      return;
    }
    if (signupPassword.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (signupPassword !== signupConfirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!signupAgreed) {
      setError("Please agree to the Terms and Conditions.");
      return;
    }

    try {
      setLoading(true);
      const formData = new FormData();
      formData.append("username", signupUsername.trim());
      formData.append("gender", signupGender);
      formData.append("password", signupPassword);
      formData.append("agreed", String(signupAgreed));

      if (signupMethod === "email") {
        formData.append("email", signupEmail.trim());
      } else {
        formData.append("phoneNumber", signupPhone.trim());
        formData.append("phoneSuffix", selectedCountry.dialCode);
      }

      if (signupAvatarFile) {
        formData.append("media", signupAvatarFile);
      } else {
        formData.append("profilePicture", signupAvatar);
      }

      const response = await signUpUser(formData);
      if (response.status === "success" && response.data?.requiresOtp) {
        setPendingOtp({
          channel: response.data.channel,
          email: response.data.email || null,
          phoneNumber: response.data.phoneNumber || null,
          phoneSuffix: response.data.phoneSuffix || null,
          origin: "signup",
        });
        setOtpDigits(["", "", "", "", "", ""]);
        setResendCooldown(30);
        toast.info(
          response.message || "Verification OTP sent to your email/number.",
        );
      } else {
        setError(response.message || "Could not create account");
      }
    } catch (err) {
      setError(
        (typeof err === "string" ? err : err?.message) ||
          "Sign up failed. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  // Step 2 (shared for both Sign In and Sign Up) -> Verify OTP -> enter Aurora
  const handleVerifyOtpSubmit = async (e) => {
    e.preventDefault();
    setError("");
    const otpString = otpDigits.join("");
    if (otpString.length !== 6) {
      setError("Please enter the complete 6-digit verification code.");
      return;
    }

    try {
      setLoading(true);
      const res = pendingOtp?.email
        ? await verifyOtp(null, null, otpString, pendingOtp.email)
        : await verifyOtp(
            pendingOtp.phoneNumber,
            pendingOtp.phoneSuffix,
            otpString,
          );

      if (res.status === "success") {
        const verifiedUser = res.data?.user;
        setUser(verifiedUser);
        toast.success(
          pendingOtp?.origin === "signup"
            ? `Welcome to Aurora, ${verifiedUser?.username || ""}!`
            : `Welcome back to Aurora, ${verifiedUser?.username || ""}!`,
        );
        navigate("/");
      } else {
        setError(res.message || "Invalid verification code");
      }
    } catch (err) {
      setError(
        (typeof err === "string" ? err : err?.message) ||
          "Invalid or expired OTP",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (!pendingOtp || resendCooldown > 0 || resending) return;
    setError("");
    try {
      setResending(true);
      if (pendingOtp.email) {
        await sendOtp(null, null, pendingOtp.email);
      } else {
        await sendOtp(pendingOtp.phoneNumber, pendingOtp.phoneSuffix);
      }
      setResendCooldown(30);
      setOtpDigits(["", "", "", "", "", ""]);
      toast.info("A new verification code has been sent.");
    } catch (err) {
      setError(err?.message || "Failed to resend OTP");
    } finally {
      setResending(false);
    }
  };

  const handleOtpDigitChange = (index, value) => {
    const clean = value.replace(/\D/g, "");
    if (clean.length > 1) {
      // Handle pasting 6 digits
      const nextDigits = ["", "", "", "", "", ""];
      for (let i = 0; i < Math.min(clean.length, 6); i++) {
        nextDigits[i] = clean[i];
      }
      setOtpDigits(nextDigits);
      const focusIdx = Math.min(clean.length, 5);
      document.getElementById(`otp-${focusIdx}`)?.focus();
      return;
    }
    const updated = [...otpDigits];
    updated[index] = clean;
    setOtpDigits(updated);
    if (clean && index < 5) {
      document.getElementById(`otp-${index + 1}`)?.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === "Backspace" && !otpDigits[index] && index > 0) {
      document.getElementById(`otp-${index - 1}`)?.focus();
    }
  };

  const handleAvatarUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.warning("Please select an image file");
      e.target.value = "";
      return;
    }
    setPendingSignupCropFile(file);
    e.target.value = "";
  };

  const handleApplySignupCrop = (croppedFile, croppedUrl) => {
    if (signupAvatarPreview && signupAvatarPreview.startsWith("blob:")) {
      URL.revokeObjectURL(signupAvatarPreview);
    }
    setSignupAvatarFile(croppedFile);
    setSignupAvatarPreview(croppedUrl);
    setPendingSignupCropFile(null);
  };

  const inputBase = `w-full px-3.5 py-2.5 rounded-xl border text-[13.5px] transition focus:outline-none ${
    isDark
      ? "bg-slate-950/70 border-slate-800 focus:border-indigo-500/70 text-slate-100 placeholder-slate-500"
      : "bg-slate-50/90 border-slate-200 focus:border-indigo-500 focus:bg-white text-slate-900 placeholder-slate-400"
  }`;

  const renderCountryPicker = () => (
    <div className="relative">
      <button
        type="button"
        onClick={() => setShowDropdown(!showDropdown)}
        className={`h-full flex items-center gap-1.5 px-3 py-2.5 rounded-xl border text-sm font-medium whitespace-nowrap ${
          isDark
            ? "bg-slate-800/80 border-slate-700 text-white hover:bg-slate-800"
            : "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100"
        }`}
      >
        <span>{selectedCountry.flag}</span>
        <span>{selectedCountry.dialCode}</span>
        <FaChevronDown className="w-3 h-3 opacity-60" />
      </button>

      {showDropdown && (
        <div
          className={`absolute z-30 left-0 mt-1.5 w-64 rounded-xl border shadow-xl overflow-hidden ${
            isDark
              ? "bg-slate-900 border-slate-700"
              : "bg-white border-slate-200"
          }`}
        >
          <div className="p-2 border-b border-slate-700/20">
            <input
              type="text"
              placeholder="Search country..."
              value={countrySearch}
              onChange={(e) => setCountrySearch(e.target.value)}
              className={`w-full px-2.5 py-1.5 rounded-lg text-xs border focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                isDark
                  ? "bg-slate-800 border-slate-700 text-white"
                  : "bg-slate-50 border-slate-200 text-slate-900"
              }`}
            />
          </div>
          <div className="max-h-48 overflow-y-auto">
            {filteredCountries.map((country) => (
              <button
                key={country.alpha2}
                type="button"
                onClick={() => {
                  setSelectedCountry(country);
                  setShowDropdown(false);
                }}
                className={`w-full text-left px-3 py-2 text-xs flex items-center gap-2 ${
                  isDark
                    ? "hover:bg-slate-800 text-slate-200"
                    : "hover:bg-slate-100 text-slate-800"
                }`}
              >
                <span>{country.flag}</span>
                <span className="font-medium">{country.dialCode}</span>
                <span className="truncate opacity-75">{country.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div
      className={`min-h-screen flex ${
        isDark ? "bg-[#0b1120] text-slate-100" : "bg-slate-50 text-slate-900"
      }`}
    >
      {/* Left Aurora Editorial Brand Panel */}
      <div className="hidden lg:flex lg:w-[48%] xl:w-1/2 relative overflow-hidden bg-slate-950 border-r border-slate-800/80 p-12 flex-col justify-between text-slate-100">
        {/* Subtle restrained ambient aurora glow */}
        <div
          className="absolute -top-32 -left-24 w-[420px] h-[420px] rounded-full blur-[120px] pointer-events-none opacity-25"
          style={{
            background:
              "radial-gradient(circle, #38bdf8 0%, #6366f1 55%, transparent 75%)",
          }}
        />
        <div
          className="absolute -bottom-36 -right-24 w-[380px] h-[380px] rounded-full blur-[120px] pointer-events-none opacity-20"
          style={{
            background:
              "radial-gradient(circle, #8b5cf6 0%, #4f46e5 55%, transparent 75%)",
          }}
        />

        <div className="relative z-10 flex items-center gap-3">
          <AuroraLogo size={40} />
          <div>
            <span className="font-semibold text-[16px] tracking-tight text-white block leading-tight">
              Aurora Messenger
            </span>
            <span className="text-[11px] text-slate-400">
              End-to-End Encrypted Workspace
            </span>
          </div>
        </div>

        <div className="relative z-10 max-w-[440px] space-y-6">
          <div className="space-y-3">
            <h1 className="text-3xl xl:text-[38px] font-semibold leading-[1.18] tracking-[-0.025em] text-white">
              Private messaging, built for clarity.
            </h1>
            <p className="text-slate-400 text-[14.5px] leading-relaxed">
              Real-time conversations, peer-to-peer HD calls, and an integrated
              AI assistant — engineered with zero-knowledge cryptography from
              the ground up.
            </p>
          </div>

          <div className="space-y-2.5 pt-2">
            {[
              {
                icon: LuShieldCheck,
                title: "End-to-End Encrypted",
                desc: "ECDH P-256, HKDF-SHA256 & AES-256-GCM on messages and files.",
              },
              {
                icon: LuVideo,
                title: "Peer-to-Peer HD Calls",
                desc: "Encrypted voice, video, and 1-click screen sharing via WebRTC.",
              },
              {
                icon: LuSparkles,
                title: "Built-in Aurora AI",
                desc: "Coding, image understanding, and in-chat message refinement.",
              },
            ].map((feat) => (
              <div
                key={feat.title}
                className="flex items-start gap-3.5 p-3.5 rounded-xl bg-slate-900/55 border border-slate-800/80"
              >
                <div className="p-2 rounded-lg bg-slate-800/90 text-slate-200 shrink-0 mt-0.5">
                  <feat.icon className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-[13.5px] font-medium text-slate-100">
                    {feat.title}
                  </p>
                  <p className="text-[12px] text-slate-400 mt-0.5 leading-relaxed">
                    {feat.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-[11.5px] text-slate-500">
          <span>© {new Date().getFullYear()} Aurora Messenger</span>
          <span className="font-mono text-[10.5px] text-slate-500">
            E2EE v2 · Web Crypto API
          </span>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex-1 flex items-center justify-center p-4 sm:p-8 relative">
        <button
          type="button"
          onClick={() => setTheme(isDark ? "light" : "dark")}
          className={`absolute top-5 right-5 p-2 rounded-xl border transition ${
            isDark
              ? "bg-slate-900 border-slate-800 text-amber-400 hover:bg-slate-800"
              : "bg-white border-slate-200 text-slate-600 hover:bg-slate-100 shadow-sm"
          }`}
          title="Toggle theme"
        >
          {isDark ? (
            <LuSun className="w-4 h-4" />
          ) : (
            <LuMoon className="w-4 h-4" />
          )}
        </button>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className={`w-full max-w-[420px] rounded-2xl p-6 sm:p-8 border ${
            isDark
              ? "bg-slate-900/90 border-slate-800/90 shadow-[0_16px_48px_rgba(2,6,23,0.45)]"
              : "bg-white border-slate-200/90 shadow-[0_8px_30px_rgba(15,23,42,0.06)]"
          }`}
        >
          <div className="flex flex-col items-center text-center mb-6">
            <div className="lg:hidden mb-3.5">
              <AuroraLogo size={46} />
            </div>
            <h2 className="text-[22px] font-semibold tracking-tight">
              {resetMode
                ? resetToken
                  ? "Create new password"
                  : resetPending
                    ? "Verify your code"
                    : "Reset password"
                : pendingOtp
                  ? "Verify your identity"
                  : authMode === "signin"
                    ? "Sign in to Aurora"
                    : "Create your account"}
            </h2>
            <p
              className={`text-[13px] mt-1 ${
                isDark ? "text-slate-400" : "text-slate-500"
              }`}
            >
              {resetMode
                ? resetToken
                  ? "Your code is verified — choose a strong new password"
                  : resetPending
                    ? "Enter the 6-digit OTP before changing your password"
                    : "We'll send a verification code to your email or phone"
                : pendingOtp
                  ? "Enter the 6-digit verification code we sent you"
                  : authMode === "signin"
                    ? "Continue with your email or phone number"
                    : "Join Aurora with your email or phone number"}
            </p>
          </div>

          {/* Sign In / Sign Up 2-Tab Switcher (hidden during OTP or Reset step) */}
          {!pendingOtp && !resetMode && (
            <div
              className={`grid grid-cols-2 p-1 rounded-xl border mb-5 ${
                isDark
                  ? "bg-slate-950/60 border-slate-800"
                  : "bg-slate-100 border-slate-200/70"
              }`}
            >
              {[
                { id: "signin", label: "Sign In" },
                { id: "signup", label: "Sign Up" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchMode(tab.id)}
                  className={`py-2 text-[13px] font-medium rounded-lg transition ${
                    authMode === tab.id
                      ? isDark
                        ? "bg-slate-800 text-white shadow-sm"
                        : "bg-white text-slate-900 shadow-sm"
                      : isDark
                        ? "text-slate-400 hover:text-slate-200"
                        : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs font-medium text-center">
              {error}
            </div>
          )}

          {/* SET / RESET PASSWORD 3-STEP FLOW */}
          {resetMode ? (
            !resetPending ? (
              /* Step 1: Enter email or phone */
              <form onSubmit={handleRequestReset} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium mb-1.5 opacity-80">
                    Email or Phone Number
                  </label>
                  <div className="relative">
                    <FaEnvelope className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={resetIdentifier}
                      onChange={(e) => setResetIdentifier(e.target.value)}
                      placeholder="you@example.com or 9812345678"
                      className={`${inputBase} pl-10`}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-semibold text-sm shadow-lg shadow-indigo-500/25 transition flex items-center justify-center disabled:opacity-60"
                >
                  {loading ? <Spinner /> : "Send Verification Code"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setResetMode(false);
                    setError("");
                  }}
                  className={`w-full py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 ${
                    isDark
                      ? "text-slate-400 hover:text-white hover:bg-slate-800"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <FaArrowLeft className="w-3 h-3" /> Back to Sign In
                </button>
              </form>
            ) : !resetToken ? (
              /* Step 2: Enter & verify 6-digit OTP first */
              <form onSubmit={handleVerifyResetOtp} className="space-y-5">
                <div
                  className={`p-3.5 rounded-2xl border text-center text-xs ${
                    isDark
                      ? "bg-slate-800/60 border-slate-700 text-slate-300"
                      : "bg-indigo-50/70 border-indigo-100 text-slate-600"
                  }`}
                >
                  <p>Verification code sent to</p>
                  <p className="font-semibold text-indigo-500 text-sm mt-0.5">
                    {resetPending.email ||
                      `${resetPending.phoneSuffix} ${resetPending.phoneNumber}`}
                  </p>
                </div>

                <div className="flex justify-between gap-2">
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      id={`otp-${idx}`}
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={digit}
                      onChange={(e) =>
                        handleOtpDigitChange(idx, e.target.value)
                      }
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      autoFocus={idx === 0}
                      className={`w-11 h-12 sm:w-12 sm:h-13 text-center text-lg font-bold rounded-xl border focus:outline-none focus:ring-2 focus:ring-indigo-500 transition ${
                        isDark
                          ? "bg-slate-800 border-slate-700 text-white"
                          : "bg-slate-50 border-slate-200 text-slate-900"
                      }`}
                    />
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-semibold text-sm shadow-lg shadow-indigo-500/25 transition flex items-center justify-center disabled:opacity-60"
                >
                  {loading ? <Spinner /> : "Verify OTP"}
                </button>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setResetPending(null);
                      setOtpDigits(["", "", "", "", "", ""]);
                      setError("");
                    }}
                    className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-xl transition ${
                      isDark
                        ? "text-slate-400 hover:text-white hover:bg-slate-800"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                    }`}
                  >
                    <FaArrowLeft className="w-3 h-3" /> Back
                  </button>

                  <button
                    type="button"
                    onClick={handleResendResetOtp}
                    disabled={resendCooldown > 0 || resending}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-500 hover:text-indigo-400 disabled:opacity-50 disabled:cursor-not-allowed px-3 py-2"
                  >
                    <FaRedoAlt
                      className={`w-3 h-3 ${resending ? "animate-spin" : ""}`}
                    />
                    {resendCooldown > 0
                      ? `Resend in ${resendCooldown}s`
                      : "Resend Code"}
                  </button>
                </div>
              </form>
            ) : (
              /* Step 3: OTP verified -> Set New Password */
              <form onSubmit={handleConfirmReset} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium mb-1.5 opacity-80">
                    New Password
                  </label>
                  <div className="relative">
                    <FaLock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                    <input
                      type={showResetPassword ? "text" : "password"}
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      autoFocus
                      className={`${inputBase} pl-10 pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPassword(!showResetPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-500"
                    >
                      {showResetPassword ? (
                        <FaEyeSlash className="w-4 h-4" />
                      ) : (
                        <FaEye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1.5 opacity-80">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <FaLock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                    <input
                      type={showResetPassword ? "text" : "password"}
                      value={resetConfirmPassword}
                      onChange={(e) => setResetConfirmPassword(e.target.value)}
                      placeholder="Re-enter your new password"
                      className={`${inputBase} pl-10`}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-semibold text-sm shadow-lg shadow-indigo-500/25 transition flex items-center justify-center disabled:opacity-60"
                >
                  {loading ? <Spinner /> : "Save Password & Sign In"}
                </button>
              </form>
            )
          ) : pendingOtp ? (
            <form onSubmit={handleVerifyOtpSubmit} className="space-y-5">
              <div
                className={`p-3.5 rounded-2xl border text-center text-xs ${
                  isDark
                    ? "bg-slate-800/60 border-slate-700 text-slate-300"
                    : "bg-indigo-50/70 border-indigo-100 text-slate-600"
                }`}
              >
                <p>Verification code sent to</p>
                <p className="font-semibold text-indigo-500 text-sm mt-0.5">
                  {pendingOtp.email ||
                    `${pendingOtp.phoneSuffix} ${pendingOtp.phoneNumber}`}
                </p>
              </div>

              <div className="flex justify-between gap-2">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    id={`otp-${idx}`}
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={digit}
                    onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    autoFocus={idx === 0}
                    className={`w-11 h-12 sm:w-12 sm:h-13 text-center text-lg font-bold rounded-xl border focus:outline-none focus:ring-2 focus:ring-indigo-500 transition ${
                      isDark
                        ? "bg-slate-800 border-slate-700 text-white"
                        : "bg-slate-50 border-slate-200 text-slate-900"
                    }`}
                  />
                ))}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-semibold text-sm shadow-lg shadow-indigo-500/25 transition flex items-center justify-center disabled:opacity-60"
              >
                {loading ? (
                  <Spinner />
                ) : pendingOtp.origin === "signup" ? (
                  "Verify & Create Account"
                ) : (
                  "Verify & Sign In"
                )}
              </button>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPendingOtp(null);
                    setOtpDigits(["", "", "", "", "", ""]);
                    setError("");
                  }}
                  className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-xl transition ${
                    isDark
                      ? "text-slate-400 hover:text-white hover:bg-slate-800"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  }`}
                >
                  <FaArrowLeft className="w-3 h-3" /> Back
                </button>

                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={resendCooldown > 0 || resending}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-500 hover:text-indigo-400 disabled:opacity-50 disabled:cursor-not-allowed px-3 py-2"
                >
                  <FaRedoAlt
                    className={`w-3 h-3 ${resending ? "animate-spin" : ""}`}
                  />
                  {resendCooldown > 0
                    ? `Resend in ${resendCooldown}s`
                    : "Resend Code"}
                </button>
              </div>
            </form>
          ) : authMode === "signin" ? (
            /* SIGN IN FORM */
            <form onSubmit={handleSignInSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1.5 opacity-80">
                  Email or Phone Number
                </label>
                <div className="relative">
                  <FaEnvelope className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={loginIdentifier}
                    onChange={(e) => setLoginIdentifier(e.target.value)}
                    placeholder="you@example.com or 9812345678"
                    className={`${inputBase} pl-10`}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium opacity-80">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetIdentifier(loginIdentifier);
                      setResetMode(true);
                      setResetPending(null);
                      setError("");
                    }}
                    className="text-[11px] font-semibold text-indigo-500 hover:underline"
                  >
                    Forgot or set password?
                  </button>
                </div>
                <div className="relative">
                  <FaLock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type={showLoginPassword ? "text" : "password"}
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className={`${inputBase} pl-10 pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword(!showLoginPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-500"
                  >
                    {showLoginPassword ? (
                      <FaEyeSlash className="w-4 h-4" />
                    ) : (
                      <FaEye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <p
                className={`text-[11px] flex items-center gap-1.5 ${
                  isDark ? "text-slate-400" : "text-slate-500"
                }`}
              >
                <FaShieldAlt className="w-3 h-3 text-indigo-500 shrink-0" />
                We&apos;ll send a 6-digit OTP to your email or phone to complete
                sign in.
              </p>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-[13.5px] shadow-sm transition flex items-center justify-center disabled:opacity-60"
              >
                {loading ? <Spinner /> : "Login"}
              </button>

              <p
                className={`text-center text-xs pt-2 ${
                  isDark ? "text-slate-400" : "text-slate-500"
                }`}
              >
                Don&apos;t have an account?{" "}
                <button
                  type="button"
                  onClick={() => switchMode("signup")}
                  className="text-indigo-500 font-semibold hover:underline"
                >
                  Create one now
                </button>
              </p>
            </form>
          ) : (
            /* SIGN UP FORM */
            <form onSubmit={handleSignUpSubmit} className="space-y-3.5">
              {/* Gender + Avatar selector */}
              <div className="flex flex-col items-center">
                <div
                  className={`inline-flex p-1 rounded-xl mb-3 ${
                    isDark ? "bg-slate-800" : "bg-slate-100"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleGenderChange("male")}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                      signupGender === "male"
                        ? "bg-indigo-600 text-white shadow-sm"
                        : isDark
                          ? "text-slate-400 hover:text-white"
                          : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <FaMars className="w-3.5 h-3.5" /> Male
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGenderChange("female")}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                      signupGender === "female"
                        ? "bg-pink-500 text-white shadow-sm"
                        : isDark
                          ? "text-slate-400 hover:text-white"
                          : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <FaVenus className="w-3.5 h-3.5" /> Female
                  </button>
                </div>

                <div className="relative w-16 h-16 mb-2.5">
                  <img
                    src={signupAvatarPreview || signupAvatar}
                    alt="Selected avatar"
                    className="w-full h-full rounded-full object-cover ring-2 ring-indigo-500/60"
                  />
                  <label
                    htmlFor="signup-avatar-upload"
                    className="absolute -bottom-1 -right-1 bg-indigo-600 hover:bg-indigo-500 text-white p-1.5 rounded-full cursor-pointer shadow"
                    title="Upload photo"
                  >
                    <FaPlus className="w-2.5 h-2.5" />
                  </label>
                  <input
                    id="signup-avatar-upload"
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarUpload}
                    className="hidden"
                  />
                </div>
                <div className="flex gap-2">
                  {AVATARS_BY_GENDER[signupGender].map((avatar, idx) => (
                    <button
                      key={`${signupGender}-${idx}`}
                      type="button"
                      onClick={() => {
                        setSignupAvatar(avatar);
                        setSignupAvatarPreview(null);
                        setSignupAvatarFile(null);
                      }}
                      className={`w-8 h-8 rounded-full overflow-hidden transition ${
                        !signupAvatarPreview && signupAvatar === avatar
                          ? "ring-2 ring-indigo-500 scale-110"
                          : "opacity-75 hover:opacity-100"
                      }`}
                    >
                      <img
                        src={avatar}
                        alt={`${signupGender} avatar ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* Full Name */}
              <div>
                <label className="block text-xs font-medium mb-1 opacity-80">
                  Full Name / Username
                </label>
                <div className="relative">
                  <FaUser className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={signupUsername}
                    onChange={(e) => setSignupUsername(e.target.value)}
                    placeholder="e.g. Alex Rivera"
                    className={`${inputBase} pl-10`}
                  />
                </div>
              </div>

              {/* Email vs Phone Toggle */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium opacity-80">
                    Sign up using
                  </label>
                  <div className="flex gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setSignupMethod("email")}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition ${
                        signupMethod === "email"
                          ? "bg-indigo-600 text-white"
                          : isDark
                            ? "bg-slate-800 text-slate-400"
                            : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      <FaEnvelope className="w-3 h-3" /> Email
                    </button>
                    <button
                      type="button"
                      onClick={() => setSignupMethod("phone")}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition ${
                        signupMethod === "phone"
                          ? "bg-indigo-600 text-white"
                          : isDark
                            ? "bg-slate-800 text-slate-400"
                            : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      <FaPhoneAlt className="w-3 h-3" /> Phone
                    </button>
                  </div>
                </div>

                {signupMethod === "email" ? (
                  <input
                    type="email"
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    placeholder="you@example.com"
                    className={inputBase}
                  />
                ) : (
                  <div className="flex gap-2">
                    {renderCountryPicker()}
                    <input
                      type="tel"
                      value={signupPhone}
                      onChange={(e) =>
                        setSignupPhone(e.target.value.replace(/\D/g, ""))
                      }
                      placeholder="Phone number"
                      className={inputBase}
                    />
                  </div>
                )}
              </div>

              {/* Password */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium mb-1 opacity-80">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showSignupPassword ? "text" : "password"}
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      placeholder="Min 6 chars"
                      className={`${inputBase} pr-9`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setShowSignupPassword(!showSignupPassword)
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                    >
                      {showSignupPassword ? (
                        <FaEyeSlash className="w-3.5 h-3.5" />
                      ) : (
                        <FaEye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1 opacity-80">
                    Confirm
                  </label>
                  <input
                    type={showSignupPassword ? "text" : "password"}
                    value={signupConfirmPassword}
                    onChange={(e) => setSignupConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    className={inputBase}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={signupAgreed}
                  onChange={(e) => setSignupAgreed(e.target.checked)}
                  className="rounded text-indigo-600 focus:ring-indigo-500"
                />
                <span className={isDark ? "text-slate-300" : "text-slate-600"}>
                  I agree to Aurora&apos;s{" "}
                  <span className="text-indigo-500 font-medium">
                    Terms &amp; Privacy Policy
                  </span>
                </span>
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-semibold text-sm shadow-lg shadow-indigo-500/25 transition flex items-center justify-center disabled:opacity-60"
              >
                {loading ? <Spinner /> : "Continue & Send OTP"}
              </button>
            </form>
          )}
        </motion.div>
      </div>

      {pendingSignupCropFile && (
        <AvatarCropModal
          file={pendingSignupCropFile}
          isDark={isDark}
          onCancel={() => setPendingSignupCropFile(null)}
          onConfirm={handleApplySignupCrop}
        />
      )}
    </div>
  );
};

export default Login;
