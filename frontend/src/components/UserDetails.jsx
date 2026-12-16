import React, { useEffect, useRef, useState } from "react";
import useUserStore from "../store/useUserStore";
import useThemeStore from "../store/themeStore";
import { updateUserProfile } from "../services/user.service";
import { toast } from "react-toastify";
import Layout from "./Layout";
import { motion } from "framer-motion";
import {
  FaCamera,
  FaCheck,
  FaDice,
  FaEnvelope,
  FaMagic,
  FaPencilAlt,
  FaPhoneAlt,
  FaSmile,
  FaTimes,
  FaUpload,
} from "react-icons/fa";
import { MdCancel } from "react-icons/md";
import { LuCrop } from "react-icons/lu";
import EmojiPicker from "emoji-picker-react";
import AvatarCropModal from "./AvatarCropModal";

const PRESET_AVATARS = {
  male: [
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Liam&top=shortFlat&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=20&backgroundColor=c7d2fe",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Noah&top=shortCurly&eyes=happy&eyebrows=defaultNatural&mouth=smile&facialHairProbability=40&backgroundColor=bae6fd",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Ethan&top=dreads01&eyes=default&eyebrows=defaultNatural&mouth=twinkle&facialHairProbability=30&backgroundColor=a7f3d0",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Lucas&top=shortWaved&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=ddd6fe",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Mason&top=theCaesar&eyes=happy&eyebrows=defaultNatural&mouth=smile&facialHairProbability=50&backgroundColor=fde68a",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Oliver&top=shortRound&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=bfdbfe",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Aarav&top=shortCurly&eyes=wink&eyebrows=defaultNatural&mouth=smile&facialHairProbability=25&backgroundColor=bbf7d0",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Rohan&top=shortFlat&eyes=happy&eyebrows=defaultNatural&mouth=twinkle&facialHairProbability=10&backgroundColor=fecdd3",
  ],
  female: [
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Emma&top=longButNotTooLong&eyes=happy&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=fbcfe8",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Sophia&top=straight01&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=ddd6fe",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Mia&top=curly&eyes=happy&eyebrows=defaultNatural&mouth=twinkle&facialHairProbability=0&backgroundColor=fecdd3",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Ava&top=bob&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=c7d2fe",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Isabella&top=curvy&eyes=happy&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=a7f3d0",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Aria&top=miaWallace&eyes=default&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=fde68a",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Ananya&top=straight02&eyes=happy&eyebrows=defaultNatural&mouth=smile&facialHairProbability=0&backgroundColor=bae6fd",
    "https://api.dicebear.com/9.x/avataaars/svg?seed=Zara&top=bun&eyes=wink&eyebrows=defaultNatural&mouth=twinkle&facialHairProbability=0&backgroundColor=e9d5ff",
  ],
  fun: [
    "https://api.dicebear.com/9.x/bottts/svg?seed=AuroraBot1&backgroundColor=c7d2fe",
    "https://api.dicebear.com/9.x/bottts/svg?seed=NovaBot2&backgroundColor=a7f3d0",
    "https://api.dicebear.com/9.x/bottts/svg?seed=Nebula3&backgroundColor=fde68a",
    "https://api.dicebear.com/9.x/bottts/svg?seed=Orion4&backgroundColor=fbcfe8",
    "https://api.dicebear.com/9.x/fun-emoji/svg?seed=HappyStar&backgroundColor=bae6fd",
    "https://api.dicebear.com/9.x/fun-emoji/svg?seed=CoolVibe&backgroundColor=ddd6fe",
    "https://api.dicebear.com/9.x/thumbs/svg?seed=AuroraThumb1&backgroundColor=bbf7d0",
    "https://api.dicebear.com/9.x/thumbs/svg?seed=AuroraThumb2&backgroundColor=fecdd3",
  ],
};

const BG_PALETTE = [
  "c7d2fe",
  "bae6fd",
  "a7f3d0",
  "ddd6fe",
  "fde68a",
  "fbcfe8",
  "fecdd3",
  "bfdbfe",
];

const buildRandomAvatars = (category) => {
  const style =
    category === "fun" ? "bottts" : category === "female" ? "lorelei" : "avataaars";
  return Array.from({ length: 8 }, (_, idx) => {
    const seed = `aurora-${category}-${Date.now().toString(36)}-${idx}-${Math.floor(
      Math.random() * 9999,
    )}`;
    const bg = BG_PALETTE[idx % BG_PALETTE.length];
    return `https://api.dicebear.com/9.x/${style}/svg?seed=${encodeURIComponent(
      seed,
    )}&backgroundColor=${bg}`;
  });
};

const UserDetails = () => {
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [profilePicture, setProfilePicture] = useState(null); // File upload
  const [selectedIconUrl, setSelectedIconUrl] = useState(null); // Preset/random avatar URL
  const [preview, setPreview] = useState(null);
  const [rawUploadFile, setRawUploadFile] = useState(null); // Original uncropped photo for re-cropping
  const [pendingCropFile, setPendingCropFile] = useState(null);

  const [showIconStudio, setShowIconStudio] = useState(false);
  const [iconTab, setIconTab] = useState("male"); // male | female | fun
  const [customGrid, setCustomGrid] = useState(null);

  const [isEditingName, setIsEditingName] = useState(false);
  const [isEditingAbout, setIsEditingAbout] = useState(false);
  const [showNameEmoji, setShowNameEmoji] = useState(false);
  const [showAboutEmoji, setShowAboutEmoji] = useState(false);
  const [loading, setLoading] = useState(false);

  const fileInputRef = useRef(null);
  const { user, setUser } = useUserStore();
  const { theme } = useThemeStore();
  const isDark = theme === "dark";

  useEffect(() => {
    if (user) {
      setName(user.username || "");
      setAbout(user.about || "");
      if (user.gender === "female") {
        setIconTab("female");
      }
    }
  }, [user]);

  useEffect(() => {
    return () => {
      if (preview && preview.startsWith("blob:")) {
        URL.revokeObjectURL(preview);
      }
    };
  }, [preview]);

  const handleImageChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith("image/")) {
        toast.warning("Please select an image file (JPG, PNG, WebP)");
        e.target.value = "";
        return;
      }
      setRawUploadFile(file);
      setPendingCropFile(file);
      e.target.value = "";
    }
  };

  const handleApplyCrop = (croppedFile, croppedUrl) => {
    if (preview && preview.startsWith("blob:")) {
      URL.revokeObjectURL(preview);
    }
    setProfilePicture(croppedFile);
    setSelectedIconUrl(null);
    setPreview(croppedUrl);
    setPendingCropFile(null);
    setShowIconStudio(false);
  };

  const handlePickIcon = (url) => {
    if (preview && preview.startsWith("blob:")) {
      URL.revokeObjectURL(preview);
    }
    setProfilePicture(null);
    setRawUploadFile(null);
    setSelectedIconUrl(url);
    setPreview(url);
  };

  const handleDiscardAvatar = () => {
    if (preview && preview.startsWith("blob:")) {
      URL.revokeObjectURL(preview);
    }
    setProfilePicture(null);
    setRawUploadFile(null);
    setPendingCropFile(null);
    setSelectedIconUrl(null);
    setPreview(null);
  };

  const handleSave = async (field) => {
    try {
      setLoading(true);
      const formData = new FormData();

      if (field === "name") {
        if (!name.trim()) {
          toast.warning("Display name cannot be empty");
          return;
        }
        formData.append("username", name.trim());
        setIsEditingName(false);
        setShowNameEmoji(false);
      } else if (field === "about") {
        formData.append("about", about);
        setIsEditingAbout(false);
        setShowAboutEmoji(false);
      } else if (field === "profile") {
        if (profilePicture) {
          formData.append("media", profilePicture);
        } else if (selectedIconUrl) {
          formData.append("profilePicture", selectedIconUrl);
        } else {
          return;
        }
      }

      const updated = await updateUserProfile(formData);
      if (updated?.data) {
        setUser(updated.data);
      }
      setProfilePicture(null);
      setRawUploadFile(null);
      setPendingCropFile(null);
      setSelectedIconUrl(null);
      setPreview(null);
      if (field === "profile") {
        setShowIconStudio(false);
      }
      toast.success(
        field === "profile" ? "Profile avatar updated!" : "Profile updated",
      );
    } catch (error) {
      console.error(error);
      toast.error("Failed to update profile");
    } finally {
      setLoading(false);
    }
  };

  const handleEmojiSelect = (emoji, field) => {
    if (field === "name") {
      setName((prev) => prev + emoji.emoji);
      setShowNameEmoji(false);
    } else {
      setAbout((prev) => prev + emoji.emoji);
      setShowAboutEmoji(false);
    }
  };

  const displayedIcons = customGrid || PRESET_AVATARS[iconTab] || PRESET_AVATARS.male;

  return (
    <Layout>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3 }}
        className={`w-full h-full overflow-y-auto border-r ${
          isDark
            ? "bg-slate-900 border-slate-800 text-slate-100"
            : "bg-white border-slate-200 text-slate-900"
        }`}
      >
        <div className="p-4 space-y-5">
          <div>
            <h1 className="text-[18px] font-semibold tracking-tight">Profile</h1>
            <p
              className={`text-[11.5px] ${
                isDark ? "text-slate-400" : "text-slate-500"
              }`}
            >
              Manage your Aurora identity &amp; avatar
            </p>
          </div>

          {/* Hidden File Input */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageChange}
            className="hidden"
          />

          {/* Avatar Section */}
          <div className="flex flex-col items-center py-2">
            <div className="relative group">
              <img
                src={preview || user?.profilePicture}
                alt={user?.username || "User avatar"}
                className="w-36 h-36 rounded-full object-cover ring-4 ring-indigo-500/25 shadow-lg bg-slate-100"
              />

              {/* Hover Overlay for Direct Upload */}
              <button
                type="button"
                onClick={() => setShowIconStudio((prev) => !prev)}
                className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
              >
                <div className="text-white text-center">
                  <FaCamera className="h-5 w-5 mx-auto mb-1" />
                  <span className="text-xs font-semibold">Edit Avatar</span>
                </div>
              </button>

              {/* Always-visible floating Camera / Edit badge */}
              <button
                type="button"
                onClick={() => setShowIconStudio((prev) => !prev)}
                className="absolute bottom-1 right-1 w-10 h-10 rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white flex items-center justify-center shadow-lg shadow-indigo-500/35 ring-4 ring-white dark:ring-slate-900 transition transform hover:scale-105"
                title="Change profile avatar"
              >
                <FaCamera className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Avatar Action Pills */}
            <div className="flex items-center gap-2 mt-4">
              <button
                type="button"
                onClick={() => setShowIconStudio((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                  showIconStudio
                    ? "bg-indigo-600 text-white shadow-sm"
                    : isDark
                      ? "bg-slate-800 hover:bg-slate-700 text-indigo-300"
                      : "bg-indigo-50 hover:bg-indigo-100 text-indigo-600"
                }`}
              >
                <FaMagic className="w-3 h-3" />
                <span>Choose Avatar</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                  isDark
                    ? "bg-slate-800 hover:bg-slate-700 text-slate-200"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                <FaUpload className="w-3 h-3" />
                <span>Upload Photo</span>
              </button>
            </div>

            {/* Save / Re-crop / Discard Bar when a new icon or photo is selected */}
            {preview && (
              <div className="flex flex-wrap justify-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => handleSave("profile")}
                  disabled={loading}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-1.5 rounded-xl text-xs font-semibold shadow-sm disabled:opacity-50 transition"
                >
                  {loading
                    ? "Saving..."
                    : profilePicture
                      ? "Save Photo"
                      : "Save Avatar"}
                </button>
                {rawUploadFile && (
                  <button
                    type="button"
                    onClick={() => setPendingCropFile(rawUploadFile)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                      isDark
                        ? "bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <LuCrop className="w-3.5 h-3.5" />
                    Re-crop
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDiscardAvatar}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                    isDark
                      ? "bg-slate-800 text-slate-300 hover:bg-slate-700"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  Discard
                </button>
              </div>
            )}
          </div>

          {/* Aurora Avatar Icon Picker Studio */}
          {showIconStudio && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              className={`p-4 rounded-2xl border space-y-3 ${
                isDark
                  ? "bg-slate-800/70 border-slate-700"
                  : "bg-slate-50 border-slate-200/90"
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-500">
                  Aurora Avatar Gallery
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCustomGrid(buildRandomAvatars(iconTab))}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                      isDark
                        ? "bg-slate-900 hover:bg-slate-700 text-indigo-300"
                        : "bg-white hover:bg-indigo-50 text-indigo-600 border border-slate-200"
                    }`}
                    title="Generate fresh random avatars"
                  >
                    <FaDice className="w-3 h-3" />
                    <span>Shuffle</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowIconStudio(false)}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
                    title="Close avatar gallery"
                  >
                    <FaTimes className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Category Tabs */}
              <div className="flex items-center gap-1.5">
                {[
                  { id: "male", label: "Male" },
                  { id: "female", label: "Female" },
                  { id: "fun", label: "Bots & Fun" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setIconTab(tab.id);
                      setCustomGrid(null);
                    }}
                    className={`flex-1 py-1.5 rounded-xl text-xs font-semibold transition ${
                      iconTab === tab.id
                        ? "bg-indigo-600 text-white shadow-sm"
                        : isDark
                          ? "bg-slate-900/70 text-slate-400 hover:text-white"
                          : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Icon Grid */}
              <div className="grid grid-cols-4 gap-2.5 pt-1">
                {displayedIcons.map((url, idx) => {
                  const isActive =
                    (preview || user?.profilePicture) === url;
                  return (
                    <button
                      key={`${iconTab}-${idx}`}
                      type="button"
                      onClick={() => handlePickIcon(url)}
                      className={`relative rounded-2xl p-1 transition transform hover:scale-105 ${
                        isActive
                          ? "ring-2 ring-indigo-500 bg-indigo-500/15"
                          : isDark
                            ? "bg-slate-900/60 hover:bg-slate-900"
                            : "bg-white border border-slate-200/80 hover:border-indigo-300"
                      }`}
                    >
                      <img
                        src={url}
                        alt={`Avatar option ${idx + 1}`}
                        className="w-full aspect-square rounded-xl object-cover"
                      />
                      {isActive && (
                        <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow">
                          <FaCheck className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* Name Card */}
          <div
            className={`relative p-4 rounded-2xl border ${
              isDark
                ? "bg-slate-800/60 border-slate-800"
                : "bg-slate-50 border-slate-100"
            }`}
          >
            <label
              htmlFor="name"
              className="block text-[11px] font-semibold uppercase tracking-wider text-indigo-500 mb-1.5"
            >
              Display Name
            </label>

            <div className="flex items-center gap-2">
              {isEditingName ? (
                <input
                  id="name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={`w-full px-3 py-2 text-sm border rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    isDark
                      ? "bg-slate-900 border-slate-700 text-white"
                      : "bg-white border-slate-200 text-slate-900"
                  }`}
                />
              ) : (
                <span className="w-full text-sm font-semibold py-1">
                  {user?.username || name}
                </span>
              )}

              {isEditingName ? (
                <>
                  <button
                    onClick={() => handleSave("name")}
                    className="p-1.5 text-emerald-500 hover:bg-emerald-500/10 rounded-lg"
                  >
                    <FaCheck className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setShowNameEmoji(!showNameEmoji)}
                    className="p-1.5 text-amber-400 hover:bg-amber-400/10 rounded-lg"
                  >
                    <FaSmile className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => {
                      setIsEditingName(false);
                      setShowNameEmoji(false);
                    }}
                    className="p-1.5 text-slate-400 hover:bg-slate-500/10 rounded-lg"
                  >
                    <MdCancel className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <button
                  onClick={() => setIsEditingName(true)}
                  className="p-1.5 text-slate-400 hover:text-indigo-500 rounded-lg"
                >
                  <FaPencilAlt className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {showNameEmoji && (
              <div className="absolute z-20 left-0 mt-2">
                <EmojiPicker
                  theme={theme}
                  onEmojiClick={(emoji) => handleEmojiSelect(emoji, "name")}
                />
              </div>
            )}
          </div>

          {/* About Card */}
          <div
            className={`relative p-4 rounded-2xl border ${
              isDark
                ? "bg-slate-800/60 border-slate-800"
                : "bg-slate-50 border-slate-100"
            }`}
          >
            <label
              htmlFor="about"
              className="block text-[11px] font-semibold uppercase tracking-wider text-indigo-500 mb-1.5"
            >
              About
            </label>

            <div className="flex items-center gap-2">
              {isEditingAbout ? (
                <input
                  id="about"
                  type="text"
                  value={about}
                  onChange={(e) => setAbout(e.target.value)}
                  className={`w-full px-3 py-2 text-sm border rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    isDark
                      ? "bg-slate-900 border-slate-700 text-white"
                      : "bg-white border-slate-200 text-slate-900"
                  }`}
                />
              ) : (
                <span className="w-full text-sm opacity-85 py-1">
                  {user?.about || about || "Hey there! I am using Aurora."}
                </span>
              )}

              {isEditingAbout ? (
                <>
                  <button
                    onClick={() => handleSave("about")}
                    className="p-1.5 text-emerald-500 hover:bg-emerald-500/10 rounded-lg"
                  >
                    <FaCheck className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setShowAboutEmoji(!showAboutEmoji)}
                    className="p-1.5 text-amber-400 hover:bg-amber-400/10 rounded-lg"
                  >
                    <FaSmile className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => {
                      setIsEditingAbout(false);
                      setShowAboutEmoji(false);
                    }}
                    className="p-1.5 text-slate-400 hover:bg-slate-500/10 rounded-lg"
                  >
                    <MdCancel className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <button
                  onClick={() => setIsEditingAbout(true)}
                  className="p-1.5 text-slate-400 hover:text-indigo-500 rounded-lg"
                >
                  <FaPencilAlt className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {showAboutEmoji && (
              <div className="absolute z-20 left-0 mt-2">
                <EmojiPicker
                  theme={theme}
                  onEmojiClick={(emoji) => handleEmojiSelect(emoji, "about")}
                />
              </div>
            )}
          </div>

          {/* Account Info Card */}
          {(user?.email || user?.phoneNumber) && (
            <div
              className={`p-4 rounded-2xl border space-y-2.5 ${
                isDark
                  ? "bg-slate-800/60 border-slate-800"
                  : "bg-slate-50 border-slate-100"
              }`}
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-500">
                Account Details
              </p>
              {user?.email && (
                <div className="flex items-center gap-2.5 text-xs opacity-80">
                  <FaEnvelope className="w-3.5 h-3.5 text-indigo-400" />
                  <span>{user.email}</span>
                </div>
              )}
              {user?.phoneNumber && (
                <div className="flex items-center gap-2.5 text-xs opacity-80">
                  <FaPhoneAlt className="w-3.5 h-3.5 text-teal-400" />
                  <span>
                    {user.phoneSuffix} {user.phoneNumber}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>

      {/* Interactive Circular Profile Photo Cropper */}
      {pendingCropFile && (
        <AvatarCropModal
          file={pendingCropFile}
          isDark={isDark}
          onCancel={() => setPendingCropFile(null)}
          onConfirm={handleApplyCrop}
        />
      )}
    </Layout>
  );
};

export default UserDetails;
