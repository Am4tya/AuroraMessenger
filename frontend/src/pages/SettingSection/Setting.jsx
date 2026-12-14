import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { toast } from "react-toastify";
import {
  FaArrowLeft,
  FaBan,
  FaCheck,
  FaChevronRight,
  FaCloudUploadAlt,
  FaCommentDots,
  FaDesktop,
  FaDownload,
  FaExclamationTriangle,
  FaEye,
  FaEyeSlash,
  FaKey,
  FaKeyboard,
  FaLock,
  FaMobileAlt,
  FaMoon,
  FaShieldAlt,
  FaSignOutAlt,
  FaSun,
  FaSyncAlt,
  FaUserFriends,
  FaVolumeUp,
} from "react-icons/fa";
import {
  LuBell,
  LuInfo,
  LuLock,
  LuMoon,
  LuPalette,
  LuSearch,
  LuShield,
  LuSlidersHorizontal,
  LuSun,
  LuX,
} from "react-icons/lu";
import Layout from "../../components/Layout";
import AuroraLogo from "../../components/AuroraLogo";
import E2eeVisualizerModal from "../../components/E2eeVisualizerModal";
import useThemeStore from "../../store/themeStore";
import useUserStore from "../../store/useUserStore";
import useFriendStore from "../../store/useFriendStore";
import useSettingsStore, {
  BUBBLE_THEMES,
  FONT_SIZE_CLASSES,
  playAuroraChime,
} from "../../store/useSettingsStore";
import {
  changePasswordApi,
  deleteAccountApi,
  getBlockedUsersApi,
  getKeyBackupApi,
  getSessionsApi,
  logoutAllDevicesApi,
  logoutUser,
  revokeSessionApi,
  saveKeyBackupApi,
  unblockUserApi,
  updatePrivacySettingsApi,
} from "../../services/user.service";
import { useChatStore } from "../../store/chatStore";
import {
  createEncryptedKeyBackup,
  restoreEncryptedKeyBackup,
  runCryptoSelfTest,
} from "../../utils/e2ee";
import formatTimestamp from "../../utils/formatTime";

const ToggleSwitch = ({ checked, onChange, disabled = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200 focus:outline-none disabled:opacity-50 ${
      checked
        ? "bg-gradient-to-r from-indigo-600 to-violet-600"
        : "bg-slate-400/40"
    }`}
  >
    <span
      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 mt-0.5 ${
        checked ? "translate-x-5" : "translate-x-0.5"
      }`}
    />
  </button>
);

const Setting = () => {
  const navigate = useNavigate();
  const { theme, setTheme } = useThemeStore();
  const { user, setUser, clearUser } = useUserStore();
  const { openFriendsModal, incomingRequests } = useFriendStore();
  const { myKeyFingerprint, rotateIdentityKeys, refreshAfterKeyRestore } =
    useChatStore();
  const {
    bubbleTheme,
    chatWallpaper,
    fontSize,
    compactMode,
    soundEnabled,
    desktopNotifications,
    friendAlerts,
    enterToSend,
    setBubbleTheme,
    setChatWallpaper,
    setFontSize,
    setCompactMode,
    setSoundEnabled,
    setDesktopNotifications,
    setFriendAlerts,
    setEnterToSend,
    resetDefaults,
  } = useSettingsStore();

  const [activePanel, setActivePanel] = useState(null); // null | "appearance" | "privacy" | "notifications" | "chats" | "security" | "about"
  const [searchQuery, setSearchQuery] = useState("");
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  // Change Password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  // Delete Account danger zone state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Active Sessions & Login History state
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [serverKeyFingerprint, setServerKeyFingerprint] = useState(null);
  const [signingOutAll, setSigningOutAll] = useState(false);

  // E2EE Security Center (Key Backup, Key Rotation, Live Crypto Self-Test)
  const [hasKeyBackup, setHasKeyBackup] = useState(false);
  const [backupUpdatedAt, setBackupUpdatedAt] = useState(null);
  const [backupPassphrase, setBackupPassphrase] = useState("");
  const [restorePassphrase, setRestorePassphrase] = useState("");
  const [savingBackup, setSavingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [rotatingKeys, setRotatingKeys] = useState(false);
  const [runningSelfTest, setRunningSelfTest] = useState(false);
  const [selfTestResult, setSelfTestResult] = useState(null);
  const [showE2eeVisualizer, setShowE2eeVisualizer] = useState(false);

  // PWA Install Prompt
  const [installPromptEvent, setInstallPromptEvent] = useState(
    () => window.__auroraInstallPrompt || null,
  );

  useEffect(() => {
    const handlePrompt = (e) => {
      e.preventDefault();
      window.__auroraInstallPrompt = e;
      setInstallPromptEvent(e);
    };
    window.addEventListener("beforeinstallprompt", handlePrompt);
    return () =>
      window.removeEventListener("beforeinstallprompt", handlePrompt);
  }, []);

  const isDark = theme === "dark";

  const privacy = {
    showOnlineStatus: user?.privacySettings?.showOnlineStatus !== false,
    showLastSeen: user?.privacySettings?.showLastSeen !== false,
    readReceipts: user?.privacySettings?.readReceipts !== false,
    typingIndicator: user?.privacySettings?.typingIndicator !== false,
  };

  useEffect(() => {
    if (activePanel === "privacy") {
      getBlockedUsersApi()
        .then((res) => {
          if (res.status === "success") {
            setBlockedUsers(res.data || []);
          }
        })
        .catch(() => {});
    }
    if (activePanel === "security") {
      setSessionsLoading(true);
      getSessionsApi()
        .then((res) => {
          if (res.status === "success" && res.data) {
            setSessions(res.data.sessions || []);
            setServerKeyFingerprint(res.data.keyFingerprint || null);
            setHasKeyBackup(Boolean(res.data.hasKeyBackup));
            setBackupUpdatedAt(res.data.keyBackupUpdatedAt || null);
          }
        })
        .catch(() => {})
        .finally(() => setSessionsLoading(false));
    }
  }, [activePanel]);

  const handleSaveKeyBackup = async (e) => {
    e.preventDefault();
    if (!backupPassphrase || backupPassphrase.length < 6) {
      toast.warning("Use a recovery passphrase of at least 6 characters");
      return;
    }
    setSavingBackup(true);
    try {
      const vault = await createEncryptedKeyBackup(user?._id, backupPassphrase);
      const res = await saveKeyBackupApi(vault);
      if (res?.status === "success") {
        setHasKeyBackup(true);
        setBackupUpdatedAt(res.data?.updatedAt || new Date().toISOString());
        setBackupPassphrase("");
        toast.success(
          "Encrypted key vault saved! You can now recover E2EE history on any device.",
        );
      }
    } catch (err) {
      toast.error(err?.message || "Failed to save key backup");
    } finally {
      setSavingBackup(false);
    }
  };

  const handleRestoreKeyBackup = async (e) => {
    e.preventDefault();
    if (!restorePassphrase) {
      toast.warning("Enter your recovery passphrase");
      return;
    }
    setRestoringBackup(true);
    try {
      const res = await getKeyBackupApi();
      if (!res?.data?.hasBackup || !res.data?.backup) {
        toast.info("No encrypted key backup found on your account.");
        return;
      }
      await restoreEncryptedKeyBackup(
        user?._id,
        restorePassphrase,
        res.data.backup,
      );
      await refreshAfterKeyRestore();
      setRestorePassphrase("");
      toast.success(
        "Private key vault decrypted & restored! Past encrypted messages are unlocked.",
      );
    } catch (err) {
      toast.error(err?.message || "Incorrect recovery passphrase");
    } finally {
      setRestoringBackup(false);
    }
  };

  const handleRotateIdentityKeys = async () => {
    setRotatingKeys(true);
    try {
      const rotated = await rotateIdentityKeys();
      if (rotated?.fingerprint) {
        setServerKeyFingerprint(rotated.fingerprint);
        toast.success(
          "Identity keys rotated! New ECDH P-256 public key synced with contacts.",
        );
      }
    } catch {
      toast.error("Could not rotate identity keys");
    } finally {
      setRotatingKeys(false);
    }
  };

  const handleRunCryptoSelfTest = async () => {
    setRunningSelfTest(true);
    try {
      const report = await runCryptoSelfTest();
      setSelfTestResult(report);
      if (report.allPassed) {
        toast.success(`All 5 Web Crypto tests passed in ${report.totalMs} ms`);
      }
    } catch (err) {
      toast.error(err?.message || "Self-test failed");
    } finally {
      setRunningSelfTest(false);
    }
  };

  const handleRevokeSession = async (sessionId) => {
    if (!sessionId) return;
    try {
      const res = await revokeSessionApi(sessionId);
      setSessions((prev) => prev.filter((s) => s.sessionId !== sessionId));
      if (res?.data?.revokedCurrent) {
        clearUser();
        navigate("/user-login");
      } else {
        toast.success("Device session revoked");
      }
    } catch (err) {
      toast.error(err?.message || "Could not revoke session");
    }
  };

  const handleLogoutAllDevices = async () => {
    setSigningOutAll(true);
    try {
      await logoutAllDevicesApi();
      clearUser();
      toast.success("Signed out from all devices");
      navigate("/user-login");
    } catch (err) {
      toast.error(err?.message || "Failed to sign out all devices");
    } finally {
      setSigningOutAll(false);
    }
  };

  const handleInstallPwa = async () => {
    const promptEvt = installPromptEvent || window.__auroraInstallPrompt;
    if (!promptEvt) {
      toast.info(
        "Use your browser's address bar install icon or 'Add to Home Screen' menu to install Aurora.",
      );
      return;
    }
    promptEvt.prompt();
    const { outcome } = await promptEvt.userChoice;
    if (outcome === "accepted") {
      toast.success("Aurora Messenger installed!");
      window.__auroraInstallPrompt = null;
      setInstallPromptEvent(null);
    }
  };

  const handlePrivacyToggle = async (key, value) => {
    setSavingPrivacy(true);
    try {
      const res = await updatePrivacySettingsApi({ [key]: value });
      if (res.status === "success" && res.data) {
        setUser(res.data);
        toast.success("Privacy preference saved");
      }
    } catch (err) {
      toast.error(err?.message || "Failed to update privacy setting");
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleUnblock = async (targetId, username) => {
    try {
      const res = await unblockUserApi(targetId);
      if (res.status === "success") {
        setBlockedUsers(res.data || []);
        setUser({ ...user, blockedUsers: res.data || [] });
        toast.info(`Unblocked ${username || "user"}`);
      }
    } catch (err) {
      toast.error(err?.message || "Failed to unblock user");
    }
  };

  const handleDesktopNotifToggle = async (enabled) => {
    if (!enabled) {
      setDesktopNotifications(false);
      return;
    }
    if (typeof Notification === "undefined") {
      toast.error("Desktop notifications are not supported in this browser.");
      return;
    }
    if (Notification.permission === "granted") {
      setDesktopNotifications(true);
      toast.success("Desktop notifications enabled");
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === "granted") {
      setDesktopNotifications(true);
      toast.success("Desktop notifications enabled");
    } else {
      setDesktopNotifications(false);
      toast.warning("Notification permission was denied in your browser.");
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error("New password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match.");
      return;
    }
    try {
      setChangingPassword(true);
      const res = await changePasswordApi({ currentPassword, newPassword });
      if (res.status === "success") {
        toast.success("Password updated successfully");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      }
    } catch (err) {
      toast.error(err?.message || "Failed to update password");
    } finally {
      setChangingPassword(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText !== "DELETE") {
      toast.error('Type "DELETE" to confirm account deletion.');
      return;
    }
    try {
      setDeletingAccount(true);
      await deleteAccountApi();
      clearUser();
      toast.info("Your Aurora account has been deleted.");
      navigate("/user-login");
    } catch (err) {
      toast.error(err?.message || "Failed to delete account");
      setDeletingAccount(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logoutUser();
      clearUser();
      toast.success("Signed out of Aurora");
    } catch (error) {
      console.error("failed to logout", error);
    }
  };

  const cardClass = `p-4 rounded-xl border ${
    isDark
      ? "bg-slate-950/50 border-slate-800/90"
      : "bg-slate-50/90 border-slate-200/80"
  }`;

  const inputClass = `w-full px-3.5 py-2 rounded-xl border text-xs focus:outline-none transition ${
    isDark
      ? "bg-slate-900 border-slate-800 focus:border-indigo-500/60 text-white placeholder-slate-500"
      : "bg-white border-slate-200 focus:border-indigo-400 text-slate-900 placeholder-slate-400"
  }`;

  const categories = [
    {
      id: "appearance",
      icon: LuPalette,
      iconColor: isDark ? "text-slate-300" : "text-slate-700",
      iconBg: isDark ? "bg-slate-800" : "bg-slate-100",
      title: "Appearance & Themes",
      subtitle: `${isDark ? "Dark" : "Light"} · ${BUBBLE_THEMES[bubbleTheme]?.name || "Aurora"} bubbles`,
      keywords: "theme dark light appearance color bubble wallpaper font size",
    },
    {
      id: "privacy",
      icon: LuShield,
      iconColor: isDark ? "text-slate-300" : "text-slate-700",
      iconBg: isDark ? "bg-slate-800" : "bg-slate-100",
      title: "Privacy & Safety",
      subtitle: "Online status, last seen, read receipts, blocked users",
      keywords: "privacy online last seen read receipts typing block blocked",
    },
    {
      id: "notifications",
      icon: LuBell,
      iconColor: isDark ? "text-slate-300" : "text-slate-700",
      iconBg: isDark ? "bg-slate-800" : "bg-slate-100",
      title: "Notifications & Sounds",
      subtitle: soundEnabled
        ? "Chime on · Live alerts"
        : "Message sounds muted",
      keywords: "notifications sound chime desktop alerts mute audio",
    },
    {
      id: "chats",
      icon: LuSlidersHorizontal,
      iconColor: isDark ? "text-slate-300" : "text-slate-700",
      iconBg: isDark ? "bg-slate-800" : "bg-slate-100",
      title: "Chat Preferences",
      subtitle: enterToSend
        ? "Enter sends · Comfortable view"
        : "Ctrl+Enter sends",
      keywords: "chat enter send compact spacing messages",
    },
    {
      id: "security",
      icon: LuLock,
      iconColor: isDark ? "text-slate-300" : "text-slate-700",
      iconBg: isDark ? "bg-slate-800" : "bg-slate-100",
      title: "Security & Account",
      subtitle: "E2EE vault, sessions, password & account",
      keywords: "security password change delete account email phone e2ee encryption",
    },
    {
      id: "about",
      icon: LuInfo,
      iconColor: isDark ? "text-slate-300" : "text-slate-700",
      iconBg: isDark ? "bg-slate-800" : "bg-slate-100",
      title: "Shortcuts & About Aurora",
      subtitle: "Keyboard shortcuts & installable app",
      keywords: "about help keyboard shortcuts version aurora",
    },
  ].filter(
    (c) =>
      !searchQuery.trim() ||
      c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.keywords.includes(searchQuery.toLowerCase()),
  );

  const previewWallpaperClass =
    chatWallpaper === "minimal"
      ? isDark
        ? "bg-[#0b1120]"
        : "bg-slate-100"
      : chatWallpaper === "glow"
        ? isDark
          ? "aurora-chat-glow-dark"
          : "aurora-chat-glow-light"
        : isDark
          ? "aurora-chat-bg-dark"
          : "aurora-chat-bg-light";

  return (
    <Layout>
      <div
        className={`flex flex-col h-full border-r ${
          isDark
            ? "bg-slate-900 border-slate-800 text-slate-100"
            : "bg-white border-slate-200 text-slate-900"
        }`}
      >
        {/* TOP LEVEL SETTINGS MENU */}
        {!activePanel ? (
          <div className="p-4 flex-1 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between mb-3.5">
              <div>
                <h1 className="text-[18px] font-semibold tracking-tight">
                  Settings
                </h1>
                <p
                  className={`text-[11.5px] ${
                    isDark ? "text-slate-400" : "text-slate-500"
                  }`}
                >
                  Preferences, E2EE &amp; account
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTheme(isDark ? "light" : "dark")}
                className={`p-2 rounded-lg transition ${
                  isDark
                    ? "text-amber-400 hover:bg-slate-800"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
                title="Quick toggle Light/Dark mode"
              >
                {isDark ? (
                  <LuSun className="w-4 h-4" />
                ) : (
                  <LuMoon className="w-4 h-4" />
                )}
              </button>
            </div>

            {/* Search bar */}
            <div className="relative mb-3.5">
              <LuSearch className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search settings..."
                className={`w-full pl-9 pr-8 py-2 rounded-xl text-[13px] border focus:outline-none transition ${
                  isDark
                    ? "bg-slate-950/60 text-slate-100 border-slate-800 focus:border-indigo-500/60 placeholder-slate-500"
                    : "bg-slate-100/90 text-slate-900 border-transparent focus:border-slate-300 focus:bg-white placeholder-slate-400"
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-md text-slate-400 hover:text-slate-200 transition"
                >
                  <LuX className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Profile Card */}
            <Link
              to="/user-profile"
              className={`flex items-center justify-between gap-3 p-3 rounded-xl border mb-3.5 transition ${
                isDark
                  ? "bg-slate-950/50 border-slate-800/90 hover:border-slate-700"
                  : "bg-slate-50 border-slate-200/80 hover:border-slate-300"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative shrink-0">
                  <img
                    src={user?.profilePicture}
                    alt={user?.username || "Profile"}
                    className="w-12 h-12 rounded-full object-cover"
                  />
                  <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-semibold text-sm truncate">
                    {user?.username}
                  </h2>
                  <p
                    className={`text-xs truncate ${
                      isDark ? "text-slate-400" : "text-slate-500"
                    }`}
                  >
                    {user?.about || "Hey there! I am using Aurora."}
                  </p>
                </div>
              </div>
              <FaChevronRight className="w-3.5 h-3.5 opacity-40 shrink-0" />
            </Link>

            {/* Categorized Settings Rows */}
            <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5">
              {categories.map((cat) => {
                const Icon = cat.icon;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActivePanel(cat.id)}
                    className={`w-full text-left flex items-center justify-between gap-3 p-3 rounded-2xl transition ${
                      isDark ? "hover:bg-slate-800/80" : "hover:bg-slate-100/80"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${cat.iconBg} ${cat.iconColor}`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {cat.title}
                        </p>
                        <p className="text-xs opacity-60 truncate">
                          {cat.subtitle}
                        </p>
                      </div>
                    </div>
                    <FaChevronRight className="w-3 h-3 opacity-35 shrink-0" />
                  </button>
                );
              })}

              {/* Quick Friends Shortcut */}
              {"friends people requests add".includes(
                searchQuery.toLowerCase(),
              ) && (
                <button
                  type="button"
                  onClick={() => openFriendsModal("discover")}
                  className={`w-full text-left flex items-center justify-between gap-3 p-3 rounded-2xl transition ${
                    isDark ? "hover:bg-slate-800/80" : "hover:bg-slate-100/80"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isDark
                          ? "bg-teal-500/15 text-teal-400"
                          : "bg-teal-50 text-teal-600"
                      }`}
                    >
                      <FaUserFriends className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        Friends &amp; Requests
                      </p>
                      <p className="text-xs opacity-60 truncate">
                        Manage friends &amp; find new people
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {incomingRequests.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                        {incomingRequests.length}
                      </span>
                    )}
                    <FaChevronRight className="w-3 h-3 opacity-35" />
                  </div>
                </button>
              )}

              {"messages chats home".includes(searchQuery.toLowerCase()) && (
                <Link
                  to="/"
                  className={`w-full flex items-center justify-between gap-3 p-3 rounded-2xl transition ${
                    isDark ? "hover:bg-slate-800/80" : "hover:bg-slate-100/80"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isDark
                          ? "bg-indigo-500/15 text-indigo-400"
                          : "bg-indigo-50 text-indigo-600"
                      }`}
                    >
                      <FaCommentDots className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        Back to Messages
                      </p>
                      <p className="text-xs opacity-60 truncate">
                        Return to your conversations
                      </p>
                    </div>
                  </div>
                  <FaChevronRight className="w-3 h-3 opacity-35 shrink-0" />
                </Link>
              )}
            </div>

            {/* Sign Out */}
            <button
              type="button"
              className="mt-4 w-full flex items-center justify-center gap-2 py-2.5 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 font-semibold text-sm transition"
              onClick={handleLogout}
            >
              <FaSignOutAlt className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        ) : (
          /* DETAIL SUB-PANELS */
          <motion.div
            key={activePanel}
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.2 }}
            className="flex-1 flex flex-col overflow-hidden"
          >
            {/* Sub-panel Header */}
            <div
              className={`px-4 py-4 border-b flex items-center gap-3 ${
                isDark ? "border-slate-800" : "border-slate-100"
              }`}
            >
              <button
                type="button"
                onClick={() => setActivePanel(null)}
                className={`p-2 rounded-xl transition ${
                  isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                }`}
              >
                <FaArrowLeft className="w-4 h-4" />
              </button>
              <h2 className="text-base font-bold capitalize">
                {activePanel === "appearance"
                  ? "Appearance & Themes"
                  : activePanel === "privacy"
                    ? "Privacy & Safety"
                    : activePanel === "notifications"
                      ? "Notifications & Sounds"
                      : activePanel === "chats"
                        ? "Chat Preferences"
                        : activePanel === "security"
                          ? "Security & Account"
                          : "Shortcuts & About"}
              </h2>
            </div>

            {/* Sub-panel Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* 1. APPEARANCE PANEL */}
              {activePanel === "appearance" && (
                <>
                  {/* Live Mini Chat Preview */}
                  <div
                    className={`rounded-2xl p-4 border overflow-hidden space-y-2.5 ${previewWallpaperClass} ${
                      isDark ? "border-slate-800" : "border-slate-200"
                    }`}
                  >
                    <div className="flex justify-start">
                      <div
                        className={`px-3 py-1.5 rounded-2xl rounded-bl-sm ${
                          FONT_SIZE_CLASSES[fontSize]
                        } ${
                          isDark
                            ? "bg-slate-800 text-slate-100 border border-slate-700"
                            : "bg-white text-slate-800 border border-slate-200 shadow-sm"
                        }`}
                      >
                        Hey! Love the new Aurora look ✨
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <div
                        className={`px-3 py-1.5 rounded-2xl rounded-br-sm ${
                          FONT_SIZE_CLASSES[fontSize]
                        } ${BUBBLE_THEMES[bubbleTheme]?.bubbleClass}`}
                      >
                        Thanks! Looks super clean 🚀
                      </div>
                    </div>
                  </div>

                  {/* Theme Mode */}
                  <div className={cardClass}>
                    <p className="text-xs font-bold uppercase tracking-wider opacity-60 mb-3">
                      Theme Mode
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      {[
                        { id: "light", label: "Light", icon: FaSun },
                        { id: "dark", label: "Dark", icon: FaMoon },
                      ].map((opt) => {
                        const Icon = opt.icon;
                        const active = theme === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setTheme(opt.id)}
                            className={`p-3 rounded-xl border flex items-center justify-center gap-2 text-xs font-semibold transition ${
                              active
                                ? "border-indigo-500 bg-indigo-500/15 text-indigo-500"
                                : isDark
                                  ? "border-slate-700 hover:border-slate-600"
                                  : "border-slate-200 hover:border-slate-300"
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" /> {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Bubble Color Palette */}
                  <div className={cardClass}>
                    <p className="text-xs font-bold uppercase tracking-wider opacity-60 mb-3">
                      Chat Bubble Color
                    </p>
                    <div className="grid grid-cols-5 gap-2">
                      {Object.values(BUBBLE_THEMES).map((bt) => {
                        const selected = bubbleTheme === bt.id;
                        return (
                          <button
                            key={bt.id}
                            type="button"
                            onClick={() => setBubbleTheme(bt.id)}
                            className="flex flex-col items-center gap-1"
                            title={bt.name}
                          >
                            <span
                              className={`w-9 h-9 rounded-full bg-gradient-to-br ${bt.swatch} flex items-center justify-center text-white shadow transition ${
                                selected
                                  ? "ring-2 ring-offset-2 ring-indigo-500 scale-110"
                                  : "opacity-80 hover:opacity-100"
                              }`}
                            >
                              {selected && <FaCheck className="w-3 h-3" />}
                            </span>
                            <span className="text-[10px] font-medium opacity-75">
                              {bt.name}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Chat Wallpaper */}
                  <div className={cardClass}>
                    <p className="text-xs font-bold uppercase tracking-wider opacity-60 mb-3">
                      Chat Canvas
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: "dots", label: "Aurora Dots" },
                        { id: "glow", label: "Soft Glow" },
                        { id: "minimal", label: "Minimal" },
                      ].map((wp) => (
                        <button
                          key={wp.id}
                          type="button"
                          onClick={() => setChatWallpaper(wp.id)}
                          className={`py-2 px-2 rounded-xl border text-xs font-semibold transition ${
                            chatWallpaper === wp.id
                              ? "border-indigo-500 bg-indigo-500/15 text-indigo-500"
                              : isDark
                                ? "border-slate-700 hover:border-slate-600"
                                : "border-slate-200 hover:border-slate-300"
                          }`}
                        >
                          {wp.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Font Size */}
                  <div className={cardClass}>
                    <p className="text-xs font-bold uppercase tracking-wider opacity-60 mb-3">
                      Message Text Size
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: "small", label: "Small" },
                        { id: "medium", label: "Medium" },
                        { id: "large", label: "Large" },
                      ].map((fs) => (
                        <button
                          key={fs.id}
                          type="button"
                          onClick={() => setFontSize(fs.id)}
                          className={`py-2 rounded-xl border text-xs font-semibold transition ${
                            fontSize === fs.id
                              ? "border-indigo-500 bg-indigo-500/15 text-indigo-500"
                              : isDark
                                ? "border-slate-700 hover:border-slate-600"
                                : "border-slate-200 hover:border-slate-300"
                          }`}
                        >
                          {fs.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      resetDefaults();
                      toast.info("Restored default Aurora settings");
                    }}
                    className={`w-full py-2 rounded-xl text-xs font-semibold transition ${
                      isDark
                        ? "bg-slate-800 hover:bg-slate-700 text-slate-300"
                        : "bg-slate-100 hover:bg-slate-200 text-slate-600"
                    }`}
                  >
                    Reset to Defaults
                  </button>
                </>
              )}

              {/* 2. PRIVACY & SAFETY PANEL */}
              {activePanel === "privacy" && (
                <>
                  <div className={`${cardClass} space-y-4`}>
                    {[
                      {
                        key: "showOnlineStatus",
                        title: "Online Status",
                        desc: "Show when you are active on Aurora",
                      },
                      {
                        key: "showLastSeen",
                        title: "Last Seen",
                        desc: "Display when you were last online",
                      },
                      {
                        key: "readReceipts",
                        title: "Read Receipts",
                        desc: "Let contacts see double-checks when you read",
                      },
                      {
                        key: "typingIndicator",
                        title: "Typing Indicator",
                        desc: "Show typing animation while composing",
                      },
                    ].map((item) => (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-sm font-semibold">{item.title}</p>
                          <p className="text-xs opacity-60">{item.desc}</p>
                        </div>
                        <ToggleSwitch
                          checked={privacy[item.key]}
                          disabled={savingPrivacy}
                          onChange={(val) => handlePrivacyToggle(item.key, val)}
                        />
                      </div>
                    ))}
                  </div>

                  {/* Blocked Users */}
                  <div className={cardClass}>
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-xs font-bold uppercase tracking-wider opacity-60 flex items-center gap-1.5">
                        <FaBan className="text-rose-500" /> Blocked Contacts (
                        {blockedUsers.length})
                      </p>
                    </div>
                    {blockedUsers.length === 0 ? (
                      <p className="text-xs opacity-60 py-2">
                        You haven&apos;t blocked anyone. You can block a user
                        from their Contact Info panel in any chat.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {blockedUsers.map((bu) => (
                          <div
                            key={bu._id}
                            className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                              isDark
                                ? "bg-slate-900/70 border-slate-700"
                                : "bg-white border-slate-200"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={bu.profilePicture}
                                alt={bu.username}
                                className="w-8 h-8 rounded-full object-cover"
                              />
                              <span className="text-xs font-semibold truncate">
                                {bu.username}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleUnblock(bu._id, bu.username)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25 text-xs font-semibold"
                            >
                              Unblock
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* 3. NOTIFICATIONS PANEL */}
              {activePanel === "notifications" && (
                <div className={`${cardClass} space-y-4`}>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">Message Sound</p>
                      <p className="text-xs opacity-60">
                        Play Aurora chime on incoming messages
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={soundEnabled}
                      onChange={setSoundEnabled}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={playAuroraChime}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-500/15 text-indigo-500 hover:bg-indigo-500/25 text-xs font-semibold transition"
                  >
                    <FaVolumeUp className="w-3.5 h-3.5" /> Test Chime Sound
                  </button>

                  <div className="h-px bg-slate-500/15" />

                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">
                        Desktop Notifications
                      </p>
                      <p className="text-xs opacity-60">
                        Show browser alerts when Aurora is in the background
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={desktopNotifications}
                      onChange={handleDesktopNotifToggle}
                    />
                  </div>

                  <div className="h-px bg-slate-500/15" />

                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">
                        Friend Request Alerts
                      </p>
                      <p className="text-xs opacity-60">
                        Show live popups for incoming &amp; accepted requests
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={friendAlerts}
                      onChange={setFriendAlerts}
                    />
                  </div>
                </div>
              )}

              {/* 4. CHAT PREFERENCES PANEL */}
              {activePanel === "chats" && (
                <div className={`${cardClass} space-y-4`}>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">
                        Press Enter to Send
                      </p>
                      <p className="text-xs opacity-60">
                        {enterToSend
                          ? "Enter sends message (Shift+Enter for new line)"
                          : "Use Ctrl+Enter to send message"}
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={enterToSend}
                      onChange={setEnterToSend}
                    />
                  </div>

                  <div className="h-px bg-slate-500/15" />

                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">
                        Compact Message Spacing
                      </p>
                      <p className="text-xs opacity-60">
                        Fit more messages on screen at once
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={compactMode}
                      onChange={setCompactMode}
                    />
                  </div>
                </div>
              )}

              {/* 5. SECURITY & ACCOUNT PANEL */}
              {activePanel === "security" && (
                <>
                  {/* Account Info */}
                  <div className={`${cardClass} space-y-2`}>
                    <p className="text-xs font-bold uppercase tracking-wider opacity-60 mb-1">
                      Account Summary
                    </p>
                    <div className="flex justify-between text-xs">
                      <span className="opacity-60">Username</span>
                      <span className="font-semibold">{user?.username}</span>
                    </div>
                    {user?.email && (
                      <div className="flex justify-between text-xs">
                        <span className="opacity-60">Email</span>
                        <span className="font-semibold">{user.email}</span>
                      </div>
                    )}
                    {user?.phoneNumber && (
                      <div className="flex justify-between text-xs">
                        <span className="opacity-60">Phone</span>
                        <span className="font-semibold">
                          {user.phoneSuffix} {user.phoneNumber}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-xs">
                      <span className="opacity-60">2-Step OTP</span>
                      <span className="font-semibold text-emerald-500">
                        Active
                      </span>
                    </div>
                  </div>

                  {/* End-to-End Encryption Security Center */}
                  <div className={`${cardClass} space-y-3`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-emerald-500 flex items-center gap-1.5">
                        <FaLock className="w-3 h-3" /> E2EE Security Center
                      </p>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-500">
                        v2 · HKDF + AAD
                      </span>
                    </div>
                    <p className="text-[11px] opacity-75 leading-relaxed">
                      1-on-1 chats, Group chats, and uploaded media use{" "}
                      <strong className="font-semibold">
                        ECDH P-256 + HKDF-SHA256 + AES-256-GCM
                      </strong>{" "}
                      inside your browser. Private keys never leave your device
                      unencrypted.
                    </p>
                    <div
                      className={`p-2.5 rounded-xl font-mono text-[10px] break-all ${
                        isDark
                          ? "bg-slate-900 text-emerald-300"
                          : "bg-white text-emerald-700 border border-slate-200"
                      }`}
                    >
                      <span className="font-sans opacity-60 block mb-0.5">
                        Device Public Key Fingerprint
                      </span>
                      {myKeyFingerprint || serverKeyFingerprint || "Initializing..."}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={rotatingKeys}
                        onClick={handleRotateIdentityKeys}
                        className={`flex-1 py-2 px-3 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50 ${
                          isDark
                            ? "bg-slate-900 hover:bg-slate-700 text-indigo-300 border border-slate-700"
                            : "bg-white hover:bg-indigo-50 text-indigo-600 border border-slate-200"
                        }`}
                      >
                        <FaSyncAlt
                          className={`w-3 h-3 ${rotatingKeys ? "animate-spin" : ""}`}
                        />
                        {rotatingKeys ? "Rotating..." : "Rotate Keys"}
                      </button>

                      <button
                        type="button"
                        disabled={runningSelfTest}
                        onClick={handleRunCryptoSelfTest}
                        className="flex-1 py-2 px-3 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-sm transition disabled:opacity-50"
                      >
                        <FaShieldAlt className="w-3 h-3" />
                        {runningSelfTest ? "Testing..." : "Run Self-Test"}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowE2eeVisualizer(true)}
                      className="w-full py-2 px-3 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-400 border border-indigo-500/30 transition"
                    >
                      <FaShieldAlt className="w-3 h-3" />
                      Launch Live E2EE Pipeline Visualizer
                    </button>

                    {/* Live Cryptographic Self-Test & Tamper Proof Report */}
                    {selfTestResult && (
                      <div
                        className={`p-3 rounded-xl border space-y-2 text-[11px] ${
                          isDark
                            ? "bg-slate-950/80 border-emerald-500/30"
                            : "bg-emerald-50/60 border-emerald-200"
                        }`}
                      >
                        <div className="flex items-center justify-between font-semibold text-emerald-500">
                          <span>
                            {selfTestResult.allPassed
                              ? "All 5 Web Crypto Checks Passed"
                              : "Self-Test Warning"}
                          </span>
                          <span className="font-mono text-[10px]">
                            {selfTestResult.totalMs} ms
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {selfTestResult.steps.map((step, i) => (
                            <div
                              key={i}
                              className="flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold flex items-center gap-1.5">
                                  <FaCheck className="w-2.5 h-2.5 text-emerald-500 shrink-0" />
                                  <span className="truncate">{step.name}</span>
                                </p>
                                <p className="text-[10px] opacity-65 pl-4">
                                  {step.detail}
                                </p>
                              </div>
                              <span className="font-mono text-[10px] opacity-60 shrink-0">
                                {step.ms}ms
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Zero-Knowledge Key Backup & Cross-Device Recovery (PBKDF2 310k) */}
                  <div className={`${cardClass} space-y-3`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-indigo-500 flex items-center gap-1.5">
                        <FaKey className="w-3 h-3" /> Zero-Knowledge Key Backup
                      </p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          hasKeyBackup
                            ? "bg-emerald-500/15 text-emerald-500"
                            : "bg-amber-500/15 text-amber-500"
                        }`}
                      >
                        {hasKeyBackup ? "Backed Up" : "Not Backed Up"}
                      </span>
                    </div>
                    <p className="text-[11px] opacity-70 leading-relaxed">
                      Encrypt your private key locally with{" "}
                      <strong>PBKDF2-SHA256 (310,000 iterations)</strong> +{" "}
                      <strong>AES-256-GCM</strong> so you can recover encrypted
                      history on any new browser. Aurora never sees your
                      passphrase.
                    </p>
                    {backupUpdatedAt && (
                      <p className="text-[10px] opacity-60">
                        Last vault backup: {formatTimestamp(backupUpdatedAt)}
                      </p>
                    )}

                    <form onSubmit={handleSaveKeyBackup} className="space-y-2">
                      <input
                        type="password"
                        placeholder={
                          hasKeyBackup
                            ? "New recovery passphrase to update vault..."
                            : "Set recovery passphrase (min 6 chars)..."
                        }
                        value={backupPassphrase}
                        onChange={(e) => setBackupPassphrase(e.target.value)}
                        className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                          isDark
                            ? "bg-slate-900 border-slate-700 text-white"
                            : "bg-white border-slate-200 text-slate-900"
                        }`}
                      />
                      <button
                        type="submit"
                        disabled={savingBackup || backupPassphrase.length < 6}
                        className="w-full py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
                      >
                        <FaCloudUploadAlt className="w-3.5 h-3.5" />
                        {savingBackup
                          ? "Encrypting Vault (PBKDF2-310k)..."
                          : hasKeyBackup
                            ? "Update Encrypted Backup"
                            : "Create Encrypted Key Backup"}
                      </button>
                    </form>

                    {hasKeyBackup && (
                      <form
                        onSubmit={handleRestoreKeyBackup}
                        className="pt-2 border-t border-slate-500/15 space-y-2"
                      >
                        <p className="text-[11px] font-semibold opacity-75">
                          Restore Key Vault on This Device
                        </p>
                        <div className="flex gap-2">
                          <input
                            type="password"
                            placeholder="Enter recovery passphrase..."
                            value={restorePassphrase}
                            onChange={(e) =>
                              setRestorePassphrase(e.target.value)
                            }
                            className={`flex-1 px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                              isDark
                                ? "bg-slate-900 border-slate-700 text-white"
                                : "bg-white border-slate-200 text-slate-900"
                            }`}
                          />
                          <button
                            type="submit"
                            disabled={restoringBackup || !restorePassphrase}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50 transition shrink-0"
                          >
                            {restoringBackup ? "..." : "Restore"}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>

                  {/* Active Sessions & Login History */}
                  <div className={`${cardClass} space-y-3`}>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider opacity-60">
                          Active Sessions &amp; Login History
                        </p>
                        <p className="text-[11px] opacity-60">
                          Recent sign-ins across your browsers &amp; devices
                        </p>
                      </div>
                    </div>

                    {sessionsLoading ? (
                      <p className="text-xs opacity-60 py-2">
                        Loading login history...
                      </p>
                    ) : sessions.length === 0 ? (
                      <p className="text-xs opacity-60 py-1">
                        Your current session is active. Future sign-ins will be
                        logged here.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                        {sessions.map((sess, idx) => (
                          <div
                            key={sess.sessionId || `${sess.loggedInAt}-${idx}`}
                            className={`p-2.5 rounded-xl flex items-center justify-between gap-2 ${
                              isDark ? "bg-slate-900/70" : "bg-white border border-slate-200/80"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-indigo-500/15 text-indigo-400 flex items-center justify-center shrink-0">
                                {sess.device === "Mobile" ? (
                                  <FaMobileAlt className="w-3.5 h-3.5" />
                                ) : (
                                  <FaDesktop className="w-3.5 h-3.5" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="text-xs font-semibold truncate">
                                    {sess.browser} · {sess.os}
                                  </p>
                                  {sess.isCurrent && (
                                    <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/15 text-emerald-500 shrink-0">
                                      This Device
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] opacity-60 truncate">
                                  IP: {sess.ipAddress || "Local"} ·{" "}
                                  {formatTimestamp(
                                    sess.lastActiveAt || sess.loggedInAt,
                                  )}
                                </p>
                              </div>
                            </div>
                            {sess.sessionId && !sess.isCurrent && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleRevokeSession(sess.sessionId)
                                }
                                className="px-2 py-1 rounded-lg text-[10px] font-semibold text-rose-500 hover:bg-rose-500/10 transition shrink-0"
                                title="Sign out this device"
                              >
                                Revoke
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={signingOutAll}
                      onClick={handleLogoutAllDevices}
                      className="w-full py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-500 text-xs font-semibold flex items-center justify-center gap-2 transition disabled:opacity-50"
                    >
                      <FaSignOutAlt className="w-3.5 h-3.5" />
                      {signingOutAll
                        ? "Signing out all devices..."
                        : "Sign Out All Devices"}
                    </button>
                  </div>

                  {/* Change Password */}
                  <form
                    onSubmit={handleChangePassword}
                    className={`${cardClass} space-y-3`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold uppercase tracking-wider opacity-60">
                        Change Password
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowPasswords(!showPasswords)}
                        className="text-xs text-indigo-500 flex items-center gap-1"
                      >
                        {showPasswords ? <FaEyeSlash /> : <FaEye />}
                        {showPasswords ? "Hide" : "Show"}
                      </button>
                    </div>
                    <input
                      type={showPasswords ? "text" : "password"}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Current password"
                      className={inputClass}
                      required
                    />
                    <input
                      type={showPasswords ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (min 6 chars)"
                      className={inputClass}
                      required
                    />
                    <input
                      type={showPasswords ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm new password"
                      className={inputClass}
                      required
                    />
                    <button
                      type="submit"
                      disabled={changingPassword}
                      className="w-full py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {changingPassword ? "Updating..." : "Update Password"}
                    </button>
                  </form>

                  {/* Danger Zone */}
                  <div className="p-4 rounded-2xl border border-rose-500/30 bg-rose-500/5 space-y-3">
                    <div className="flex items-center gap-2 text-rose-500 text-xs font-bold uppercase tracking-wider">
                      <FaExclamationTriangle /> Danger Zone
                    </div>
                    <p className="text-xs opacity-70">
                      Permanently delete your Aurora account and remove you from
                      all friend lists. This cannot be undone.
                    </p>
                    {!showDeleteConfirm ? (
                      <button
                        type="button"
                        onClick={() => setShowDeleteConfirm(true)}
                        className="w-full py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-xs font-semibold transition"
                      >
                        Delete My Account
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={deleteConfirmText}
                          onChange={(e) => setDeleteConfirmText(e.target.value)}
                          placeholder='Type "DELETE" to confirm'
                          className={inputClass}
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setShowDeleteConfirm(false);
                              setDeleteConfirmText("");
                            }}
                            className={`flex-1 py-2 rounded-xl text-xs font-semibold ${
                              isDark ? "bg-slate-800" : "bg-slate-200"
                            }`}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={deletingAccount}
                            onClick={handleDeleteAccount}
                            className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
                          >
                            {deletingAccount ? "Deleting..." : "Confirm Delete"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* 6. SHORTCUTS & ABOUT PANEL */}
              {activePanel === "about" && (
                <>
                  <div className={`${cardClass} flex flex-col items-center text-center py-6`}>
                    <AuroraLogo size={54} showText textClassName="text-2xl" />
                    <p className="text-xs opacity-60 mt-2">
                      Aurora Messenger · Version 1.0.0
                    </p>
                    <p className="text-xs opacity-75 mt-2 max-w-xs leading-relaxed">
                      Built for fast, expressive, end-to-end encrypted
                      conversations — featuring calls, screen sharing, stories,
                      live polls, events, and rich media sharing.
                    </p>
                    <button
                      type="button"
                      onClick={handleInstallPwa}
                      className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-semibold shadow-md shadow-indigo-500/20 transition"
                    >
                      <FaDownload className="w-3.5 h-3.5" />
                      Install Aurora App
                    </button>
                  </div>

                  <div className={`${cardClass} space-y-2.5`}>
                    <p className="text-xs font-bold uppercase tracking-wider opacity-60 flex items-center gap-1.5 mb-2">
                      <FaKeyboard /> Keyboard Shortcuts
                    </p>
                    {[
                      { key: "Enter", action: "Send message (when enabled)" },
                      { key: "Ctrl + Enter", action: "Send message (alternate)" },
                      { key: "Ctrl + V", action: "Paste screenshot into chat" },
                      { key: "Click Image", action: "Open full-screen lightbox" },
                      { key: "Hover Bubble", action: "React, reply, translate, pin or forward" },
                    ].map((s) => (
                      <div
                        key={s.key}
                        className="flex items-center justify-between text-xs"
                      >
                        <span className="opacity-75">{s.action}</span>
                        <kbd
                          className={`px-2 py-0.5 rounded-lg font-mono text-[10px] border ${
                            isDark
                              ? "bg-slate-900 border-slate-700 text-indigo-300"
                              : "bg-white border-slate-200 text-indigo-600"
                          }`}
                        >
                          {s.key}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </motion.div>
        )}
      </div>
      {showE2eeVisualizer && (
        <E2eeVisualizerModal
          isDark={isDark}
          onClose={() => setShowE2eeVisualizer(false)}
        />
      )}
    </Layout>
  );
};

export default Setting;
