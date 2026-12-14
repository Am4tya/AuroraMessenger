import React, { useEffect, useMemo, useRef, useState } from "react";
import { LuPause, LuPlay } from "react-icons/lu";

const SPEEDS = [1, 1.5, 2];
const BAR_COUNT = 28;

// Deterministic, organic-looking waveform heights seeded by message ID
const buildWaveformBars = (seedStr = "") => {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i += 1) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars = [];
  for (let i = 0; i < BAR_COUNT; i += 1) {
    hash ^= (i + 1) * 2654435761;
    hash = Math.imul(hash, 1597334677);
    const norm = ((hash >>> 0) % 100) / 100;
    // Envelope so edges taper naturally like real speech
    const pos = i / (BAR_COUNT - 1);
    const env = 0.55 + 0.45 * Math.sin(pos * Math.PI);
    const heightPct = Math.round((24 + norm * 72) * env);
    bars.push(Math.max(20, Math.min(100, heightPct)));
  }
  return bars;
};

const formatAudioTime = (secs) => {
  if (!Number.isFinite(secs) || secs < 0) return "0:00";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
};

const VoiceNotePlayer = ({
  src,
  seed = "voice",
  isUserMessage = false,
  isDark = false,
}) => {
  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIdx, setSpeedIdx] = useState(0);

  const bars = useMemo(() => buildWaveformBars(String(seed || "voice")), [seed]);
  const playbackRate = SPEEDS[speedIdx];

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;

    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration !== Infinity) {
        setDuration(audio.duration);
      }
    };
    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime || 0);
      if (
        (!duration || duration === 0) &&
        Number.isFinite(audio.duration) &&
        audio.duration !== Infinity
      ) {
        setDuration(audio.duration);
      }
    };
    const onEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };
    const onPause = () => setIsPlaying(false);
    const onPlay = () => setIsPlaying(true);

    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("durationchange", onLoaded);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("play", onPlay);

    return () => {
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("durationchange", onLoaded);
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("play", onPlay);
    };
  }, [src, duration]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !src) return;
    if (isPlaying) {
      audio.pause();
    } else {
      audio.play().catch(() => {
        setIsPlaying(false);
      });
    }
  };

  const handleSeek = (barIdx) => {
    const audio = audioRef.current;
    if (!audio || !duration || !Number.isFinite(duration)) return;
    const ratio = (barIdx + 0.5) / BAR_COUNT;
    const nextTime = Math.max(0, Math.min(duration, ratio * duration));
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const cycleSpeed = () => {
    setSpeedIdx((prev) => (prev + 1) % SPEEDS.length);
  };

  const progress =
    duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const activeBars = Math.round(progress * BAR_COUNT);

  return (
    <div className="flex items-center gap-2.5 min-w-[232px] sm:min-w-[260px] py-0.5 select-none">
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />

      {/* Play / Pause Button */}
      <button
        type="button"
        onClick={togglePlay}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition active:scale-95 ${
          isUserMessage
            ? "bg-white/20 hover:bg-white/30 text-white"
            : isDark
              ? "bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300"
              : "bg-indigo-50 hover:bg-indigo-100 text-indigo-600"
        }`}
        title={isPlaying ? "Pause voice note" : "Play voice note"}
      >
        {isPlaying ? (
          <LuPause className="w-4 h-4 fill-current" />
        ) : (
          <LuPlay className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>

      {/* Waveform + Timer */}
      <div className="flex-1 min-w-0">
        <div
          className="h-7 flex items-center gap-[2.5px] cursor-pointer"
          role="slider"
          aria-label="Voice note progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
        >
          {bars.map((heightPct, idx) => {
            const played = idx < activeBars;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleSeek(idx)}
                style={{ height: `${heightPct}%` }}
                className={`flex-1 min-w-[2.5px] rounded-full transition-all duration-150 ${
                  played
                    ? isUserMessage
                      ? "bg-white"
                      : "bg-indigo-500"
                    : isUserMessage
                      ? "bg-white/35 hover:bg-white/55"
                      : isDark
                        ? "bg-slate-600 hover:bg-slate-500"
                        : "bg-slate-300 hover:bg-slate-400"
                }`}
                aria-label={`Seek to ${Math.round(((idx + 1) / BAR_COUNT) * 100)}%`}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between mt-1">
          <span
            className={`text-[10.5px] font-mono tabular-nums ${
              isUserMessage
                ? "text-white/80"
                : isDark
                  ? "text-slate-400"
                  : "text-slate-500"
            }`}
          >
            {isPlaying || currentTime > 0
              ? `${formatAudioTime(currentTime)} / ${formatAudioTime(duration)}`
              : duration > 0
                ? formatAudioTime(duration)
                : "Voice note"}
          </span>

          <button
            type="button"
            onClick={cycleSpeed}
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums transition ${
              isUserMessage
                ? "bg-white/15 hover:bg-white/25 text-white"
                : isDark
                  ? "bg-slate-700/80 hover:bg-slate-700 text-slate-200"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-700"
            }`}
            title="Change playback speed"
          >
            {playbackRate}×
          </button>
        </div>
      </div>
    </div>
  );
};

export default VoiceNotePlayer;
