import React, { useEffect, useRef, useState } from "react";
import {
  FaCalendarAlt,
  FaCamera,
  FaCheck,
  FaMapMarkerAlt,
  FaMicrophone,
  FaPaperPlane,
  FaPlus,
  FaPoll,
  FaRedo,
  FaSearch,
  FaStop,
  FaTimes,
  FaTrash,
  FaUpload,
  FaUserCircle,
} from "react-icons/fa";

export const AURORA_STICKERS = [
  { emoji: "🚀", label: "On my way!", gradient: "from-indigo-500 to-violet-600" },
  { emoji: "🔥", label: "Let's go!", gradient: "from-orange-500 to-rose-500" },
  { emoji: "🎉", label: "Congrats!", gradient: "from-fuchsia-500 to-pink-500" },
  { emoji: "❤️", label: "Much love", gradient: "from-rose-500 to-red-600" },
  { emoji: "😂", label: "Too funny", gradient: "from-amber-400 to-orange-500" },
  { emoji: "✨", label: "Amazing!", gradient: "from-violet-500 to-teal-400" },
  { emoji: "👏", label: "Well done!", gradient: "from-emerald-500 to-teal-600" },
  { emoji: "☕", label: "Coffee?", gradient: "from-amber-600 to-yellow-500" },
  { emoji: "💡", label: "Great idea", gradient: "from-sky-500 to-indigo-500" },
  { emoji: "🙏", label: "Thank you!", gradient: "from-cyan-500 to-blue-600" },
  { emoji: "☀️", label: "Good morning", gradient: "from-yellow-400 to-orange-400" },
  { emoji: "🌙", label: "Good night", gradient: "from-indigo-700 to-slate-800" },
];

const ModalShell = ({ title, subtitle, icon: Icon, isDark, onClose, children }) => (
  <div
    onClick={onClose}
    className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
  >
    <div
      onClick={(e) => e.stopPropagation()}
      className={`w-full max-w-md rounded-3xl border shadow-2xl overflow-hidden ${
        isDark
          ? "bg-slate-900 border-slate-800 text-white"
          : "bg-white border-slate-200 text-slate-900"
      }`}
    >
      <div
        className={`px-5 py-4 border-b flex items-center justify-between ${
          isDark ? "border-slate-800" : "border-slate-100"
        }`}
      >
        <div className="flex items-center gap-2.5">
          {Icon && (
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center">
              <Icon className="w-4 h-4" />
            </div>
          )}
          <div>
            <h3 className="text-sm font-bold leading-tight">{title}</h3>
            {subtitle && <p className="text-[11px] opacity-60">{subtitle}</p>}
          </div>
        </div>
        <button
          onClick={onClose}
          className={`p-2 rounded-xl transition ${
            isDark ? "hover:bg-slate-800 text-slate-400" : "hover:bg-slate-100 text-slate-500"
          }`}
        >
          <FaTimes className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="p-5">{children}</div>
    </div>
  </div>
);

/* 1. LIVE CAMERA SNAPSHOT MODAL */
export const CameraCaptureModal = ({ isDark, onClose, onCapture }) => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const [capturedUrl, setCapturedUrl] = useState(null);
  const [capturedFile, setCapturedFile] = useState(null);
  const [cameraError, setCameraError] = useState("");

  useEffect(() => {
    let active = true;
    const startCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: 1280, height: 720 },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (err) {
        setCameraError("Could not access camera. Check browser permissions.");
      }
    };
    if (!capturedUrl) {
      startCamera();
    }
    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [capturedUrl]);

  const handleSnap = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `aurora-snap-${Date.now()}.jpg`, {
        type: "image/jpeg",
      });
      setCapturedFile(file);
      setCapturedUrl(URL.createObjectURL(blob));
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    }, "image/jpeg", 0.9);
  };

  return (
    <ModalShell
      title="Aurora Camera"
      subtitle="Take a live photo to share"
      icon={FaCamera}
      isDark={isDark}
      onClose={onClose}
    >
      <canvas ref={canvasRef} className="hidden" />
      {cameraError ? (
        <div className="py-10 text-center text-xs text-rose-500">
          {cameraError}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl overflow-hidden bg-black aspect-video flex items-center justify-center">
            {capturedUrl ? (
              <img
                src={capturedUrl}
                alt="Snapshot"
                className="w-full h-full object-cover"
              />
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            )}
          </div>

          <div className="flex items-center justify-center gap-3">
            {!capturedUrl ? (
              <button
                onClick={handleSnap}
                className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-400 hover:to-pink-500 text-white text-sm font-semibold flex items-center gap-2 shadow-lg"
              >
                <FaCamera className="w-4 h-4" /> Capture Photo
              </button>
            ) : (
              <>
                <button
                  onClick={() => {
                    setCapturedUrl(null);
                    setCapturedFile(null);
                  }}
                  className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                    isDark
                      ? "bg-slate-800 text-slate-300"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  <FaRedo className="w-3 h-3" /> Retake
                </button>
                <button
                  onClick={() => {
                    if (capturedFile) onCapture(capturedFile, capturedUrl);
                    onClose();
                  }}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md"
                >
                  <FaPaperPlane className="w-3 h-3" /> Use Photo
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </ModalShell>
  );
};

/* 2. VOICE NOTE RECORDER / AUDIO UPLOAD MODAL */
export const AudioRecorderModal = ({ isDark, onClose, onSendAudio }) => {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioUrl, setAudioUrl] = useState(null);
  const [audioFile, setAudioFile] = useState(null);
  const [micError, setMicError] = useState("");
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const startRecording = async () => {
    setMicError("");
    setAudioUrl(null);
    setAudioFile(null);
    setSeconds(0);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const file = new File([blob], `aurora-voice-${Date.now()}.webm`, {
          type: "audio/webm",
        });
        setAudioFile(file);
        setAudioUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setRecording(true);
    } catch {
      setMicError("Could not access microphone. Check browser permissions.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const formatSecs = (s) =>
    `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  return (
    <ModalShell
      title="Voice Note & Audio"
      subtitle="Record a voice message or upload an audio clip"
      icon={FaMicrophone}
      isDark={isDark}
      onClose={onClose}
    >
      <div className="space-y-5">
        {micError && (
          <p className="text-xs text-rose-500 text-center">{micError}</p>
        )}

        <div className="flex flex-col items-center py-3">
          <button
            type="button"
            onClick={recording ? stopRecording : startRecording}
            className={`w-20 h-20 rounded-full flex items-center justify-center text-white shadow-xl transition transform hover:scale-105 ${
              recording
                ? "bg-rose-500 animate-pulse shadow-rose-500/40"
                : "bg-gradient-to-br from-amber-500 to-orange-500 shadow-amber-500/30"
            }`}
          >
            {recording ? (
              <FaStop className="w-7 h-7" />
            ) : (
              <FaMicrophone className="w-7 h-7" />
            )}
          </button>

          <p className="mt-3 text-sm font-semibold">
            {recording
              ? `Recording... ${formatSecs(seconds)}`
              : audioUrl
                ? "Voice note ready"
                : "Tap mic to record"}
          </p>
        </div>

        {audioUrl && (
          <audio src={audioUrl} controls className="w-full" />
        )}

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-500/15">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setAudioFile(f);
                setAudioUrl(URL.createObjectURL(f));
              }
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
              isDark
                ? "bg-slate-800 text-slate-300 hover:bg-slate-700"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <FaUpload className="w-3 h-3" /> Upload Audio
          </button>

          <button
            type="button"
            disabled={!audioFile || recording}
            onClick={() => {
              if (audioFile) onSendAudio(audioFile);
              onClose();
            }}
            className="px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
          >
            <FaPaperPlane className="w-3 h-3" /> Send Audio
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* 3. CREATE LIVE POLL MODAL */
export const CreatePollModal = ({ isDark, onClose, onCreatePoll }) => {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);

  const inputClass = `w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
    isDark
      ? "bg-slate-800 border-slate-700 text-white placeholder-slate-400"
      : "bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400"
  }`;

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || cleaned.length < 2) return;
    onCreatePoll({ question: question.trim(), options: cleaned });
    onClose();
  };

  return (
    <ModalShell
      title="Create a Poll"
      subtitle="Let everyone vote live in chat"
      icon={FaPoll}
      isDark={isDark}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs font-medium mb-1 opacity-80">
            Question
          </label>
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. Where should we meet tonight?"
            className={inputClass}
            required
          />
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium opacity-80">
            Options
          </label>
          {options.map((opt, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <input
                type="text"
                value={opt}
                onChange={(e) => {
                  const next = [...options];
                  next[idx] = e.target.value;
                  setOptions(next);
                }}
                placeholder={`Option ${idx + 1}`}
                className={inputClass}
                required={idx < 2}
              />
              {options.length > 2 && (
                <button
                  type="button"
                  onClick={() =>
                    setOptions(options.filter((_, i) => i !== idx))
                  }
                  className="p-2 text-rose-500 hover:bg-rose-500/10 rounded-lg"
                >
                  <FaTrash className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}

          {options.length < 5 && (
            <button
              type="button"
              onClick={() => setOptions([...options, ""])}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-500 hover:underline pt-1"
            >
              <FaPlus className="w-3 h-3" /> Add option
            </button>
          )}
        </div>

        <button
          type="submit"
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-sm font-semibold shadow-md"
        >
          Send Live Poll
        </button>
      </form>
    </ModalShell>
  );
};

/* 4. CREATE EVENT INVITE MODAL */
export const CreateEventModal = ({ isDark, onClose, onCreateEvent }) => {
  const [title, setTitle] = useState("");
  const [dateTime, setDateTime] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");

  const inputClass = `w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
    isDark
      ? "bg-slate-800 border-slate-700 text-white placeholder-slate-400"
      : "bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400"
  }`;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim() || !dateTime) return;
    onCreateEvent({
      title: title.trim(),
      dateTime,
      location: location.trim(),
      description: description.trim(),
    });
    onClose();
  };

  return (
    <ModalShell
      title="Schedule Event"
      subtitle="Share an invite with live Going / Maybe RSVP"
      icon={FaCalendarAlt}
      isDark={isDark}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs font-medium mb-1 opacity-80">
            Event Title
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Project Demo Review"
            className={inputClass}
            required
          />
        </div>

        <div>
          <label className="block text-xs font-medium mb-1 opacity-80">
            Date &amp; Time
          </label>
          <input
            type="datetime-local"
            value={dateTime}
            onChange={(e) => setDateTime(e.target.value)}
            className={inputClass}
            required
          />
        </div>

        <div>
          <label className="block text-xs font-medium mb-1 opacity-80">
            Location or Link (optional)
          </label>
          <div className="relative">
            <FaMapMarkerAlt className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Lab 3 or Google Meet link"
              className={`${inputClass} pl-10`}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1 opacity-80">
            Notes (optional)
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Add any quick details..."
            rows={2}
            className={inputClass}
          />
        </div>

        <button
          type="submit"
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-500 to-purple-600 text-white text-sm font-semibold shadow-md"
        >
          Send Event Invite
        </button>
      </form>
    </ModalShell>
  );
};

/* 5. SHARE CONTACT MODAL */
export const ShareContactModal = ({
  isDark,
  contacts = [],
  excludeUserId,
  onClose,
  onSelectContact,
}) => {
  const [search, setSearch] = useState("");
  const filtered = contacts.filter(
    (c) =>
      c._id !== excludeUserId &&
      (c.username?.toLowerCase().includes(search.toLowerCase()) ||
        c.email?.toLowerCase().includes(search.toLowerCase()) ||
        c.phoneNumber?.includes(search)),
  );

  return (
    <ModalShell
      title="Share a Contact"
      subtitle="Send a friend's Aurora card"
      icon={FaUserCircle}
      isDark={isDark}
      onClose={onClose}
    >
      <div className="space-y-3">
        <div className="relative">
          <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search your contacts..."
            className={`w-full pl-10 pr-4 py-2 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
              isDark
                ? "bg-slate-800 border-slate-700 text-white"
                : "bg-slate-50 border-slate-200 text-slate-900"
            }`}
          />
        </div>

        <div className="max-h-64 overflow-y-auto space-y-2">
          {filtered.length === 0 ? (
            <p className="text-xs opacity-60 text-center py-6">
              No contacts available to share.
            </p>
          ) : (
            filtered.map((person) => (
              <button
                key={person._id}
                type="button"
                onClick={() => {
                  onSelectContact(person);
                  onClose();
                }}
                className={`w-full p-2.5 rounded-2xl border flex items-center justify-between gap-3 text-left transition ${
                  isDark
                    ? "bg-slate-800/50 border-slate-800 hover:border-indigo-500/50"
                    : "bg-slate-50 border-slate-100 hover:border-indigo-300"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={person.profilePicture}
                    alt={person.username}
                    className="w-10 h-10 rounded-full object-cover"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">
                      {person.username}
                    </p>
                    <p className="text-xs opacity-60 truncate">
                      {person.email ||
                        (person.phoneNumber
                          ? `${person.phoneSuffix || ""} ${person.phoneNumber}`
                          : "Aurora Contact")}
                    </p>
                  </div>
                </div>
                <span className="p-2 rounded-xl bg-indigo-500/15 text-indigo-500">
                  <FaCheck className="w-3 h-3" />
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </ModalShell>
  );
};

/* 6. AURORA STICKER PACK MODAL */
export const StickerPickerModal = ({ isDark, onClose, onSelectSticker }) => (
  <ModalShell
    title="Aurora Stickers"
    subtitle="Tap any sticker to send instantly"
    isDark={isDark}
    onClose={onClose}
  >
    <div className="grid grid-cols-3 gap-2.5 max-h-72 overflow-y-auto">
      {AURORA_STICKERS.map((sticker, idx) => (
        <button
          key={idx}
          type="button"
          onClick={() => {
            onSelectSticker(sticker);
            onClose();
          }}
          className={`p-3 rounded-2xl bg-gradient-to-br ${sticker.gradient} text-white flex flex-col items-center justify-center shadow-md hover:scale-105 transition`}
        >
          <span className="text-3xl mb-1">{sticker.emoji}</span>
          <span className="text-[10px] font-bold tracking-tight">
            {sticker.label}
          </span>
        </button>
      ))}
    </div>
  </ModalShell>
);
