import React, { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  FaArrowDown,
  FaCheckCircle,
  FaDatabase,
  FaExclamationTriangle,
  FaKey,
  FaLock,
  FaPlay,
  FaShieldAlt,
  FaTimes,
  FaUnlockAlt,
} from "react-icons/fa";

const toBase64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return window.btoa(bin);
};

const toShortHex = (buf, byteLimit = 12) =>
  Array.from(new Uint8Array(buf).slice(0, byteLimit))
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join(":");

const E2eeVisualizerModal = ({ isDark, onClose }) => {
  const [sampleText, setSampleText] = useState(
    "Hello Aurora! This message is end-to-end encrypted.",
  );
  const [simulateTamper, setSimulateTamper] = useState(false);
  const [running, setRunning] = useState(false);
  const [trace, setTrace] = useState(null);

  const runLivePipeline = useCallback(
    async (textInput, tamperFlag) => {
      const plaintext = (textInput || "").trim() || "Hello Aurora!";
      if (!window.crypto?.subtle) return;

      setRunning(true);
      const tStart = performance.now();
      try {
        // Stage 1: Plaintext -> UTF-8 bytes
        const plainBytes = new TextEncoder().encode(plaintext);

        // Stage 2: ECDH P-256 + HKDF-SHA256 Key Agreement
        const tKey0 = performance.now();
        const alice = await window.crypto.subtle.generateKey(
          { name: "ECDH", namedCurve: "P-256" },
          true,
          ["deriveBits"],
        );
        const bob = await window.crypto.subtle.generateKey(
          { name: "ECDH", namedCurve: "P-256" },
          true,
          ["deriveBits"],
        );
        const salt = window.crypto.getRandomValues(new Uint8Array(16));
        const info = new TextEncoder().encode("Aurora-E2EE-v2-KEK");

        const deriveKek = async (priv, pub) => {
          const bits = await window.crypto.subtle.deriveBits(
            { name: "ECDH", public: pub },
            priv,
            256,
          );
          const mat = await window.crypto.subtle.importKey(
            "raw",
            bits,
            "HKDF",
            false,
            ["deriveKey"],
          );
          return {
            bits,
            kek: await window.crypto.subtle.deriveKey(
              { name: "HKDF", hash: "SHA-256", salt, info },
              mat,
              { name: "AES-GCM", length: 256 },
              false,
              ["encrypt", "decrypt"],
            ),
          };
        };

        const { bits: sharedBits, kek: aliceKek } = await deriveKek(
          alice.privateKey,
          bob.publicKey,
        );
        const { kek: bobKek } = await deriveKek(bob.privateKey, alice.publicKey);

        // Per-message random 256-bit AES-GCM Message Key
        const msgKey = await window.crypto.subtle.generateKey(
          { name: "AES-GCM", length: 256 },
          true,
          ["encrypt", "decrypt"],
        );
        const rawMsgKey = await window.crypto.subtle.exportKey("raw", msgKey);
        const keyMs = (performance.now() - tKey0).toFixed(2);

        // Stage 3: AES-256-GCM + AAD Encryption + Key Wrapping
        const tEnc0 = performance.now();
        const iv = window.crypto.getRandomValues(new Uint8Array(12));
        const keyIv = window.crypto.getRandomValues(new Uint8Array(12));
        const aadStr = "alice_id|bob_id|v2";
        const aadBytes = new TextEncoder().encode(aadStr);

        const cipherBuf = await window.crypto.subtle.encrypt(
          { name: "AES-GCM", iv, additionalData: aadBytes },
          msgKey,
          plainBytes,
        );
        const wrappedKeyBuf = await window.crypto.subtle.encrypt(
          { name: "AES-GCM", iv: keyIv },
          aliceKek,
          rawMsgKey,
        );
        const encMs = (performance.now() - tEnc0).toFixed(2);

        // Stage 4: Optional 1-Bit Tamper Attack in MongoDB / Network
        const wireBytes = new Uint8Array(cipherBuf);
        if (tamperFlag && wireBytes.length > 0) {
          wireBytes[0] ^= 0x01; // flip 1 bit!
        }
        const storedPayload = `ENC::v2::${toBase64(wireBytes.buffer)}`;

        // Stage 5: Receiver Unwrap + Authenticated Decryption
        const tDec0 = performance.now();
        let decryptedText = null;
        let tamperBlocked = false;
        let errorReason = null;

        try {
          const unwrappedRawKey = await window.crypto.subtle.decrypt(
            { name: "AES-GCM", iv: keyIv },
            bobKek,
            wrappedKeyBuf,
          );
          const bobMsgKey = await window.crypto.subtle.importKey(
            "raw",
            unwrappedRawKey,
            { name: "AES-GCM", length: 256 },
            false,
            ["decrypt"],
          );
          const decryptedBuf = await window.crypto.subtle.decrypt(
            { name: "AES-GCM", iv, additionalData: aadBytes },
            bobMsgKey,
            wireBytes,
          );
          decryptedText = new TextDecoder().decode(decryptedBuf);
        } catch (err) {
          tamperBlocked = true;
          errorReason =
            err?.name === "OperationError"
              ? "OperationError: AES-256-GCM 128-bit authentication tag verification failed!"
              : err?.message || "Decryption rejected";
        }
        const decMs = (performance.now() - tDec0).toFixed(2);

        setTrace({
          plaintext,
          plainByteLen: plainBytes.byteLength,
          sharedSecretHex: toShortHex(sharedBits, 10),
          saltBase64: toBase64(salt.buffer),
          ivBase64: toBase64(iv.buffer),
          aadStr,
          wrappedKeyPreview: `${toBase64(wrappedKeyBuf).slice(0, 36)}...`,
          storedPayload,
          cipherByteLen: wireBytes.byteLength,
          tampered: tamperFlag,
          tamperBlocked,
          errorReason,
          decryptedText,
          keyMs,
          encMs,
          decMs,
          totalMs: (performance.now() - tStart).toFixed(2),
        });
      } finally {
        setRunning(false);
      }
    },
    [],
  );

  useEffect(() => {
    runLivePipeline(sampleText, simulateTamper);
    // Run initial trace on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleTamper = () => {
    const next = !simulateTamper;
    setSimulateTamper(next);
    runLivePipeline(sampleText, next);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[90] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-2xl max-h-[90dvh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? "bg-slate-900 border-slate-800 text-slate-100"
            : "bg-white border-slate-200 text-slate-900"
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${
            isDark ? "border-slate-800" : "border-slate-200"
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/20">
              <FaShieldAlt className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base leading-tight">
                Live E2EE Pipeline Visualizer
              </h3>
              <p className="text-xs opacity-65">
                Real browser Web Crypto API · ECDH P-256 + HKDF-SHA256 +
                AES-256-GCM + AAD
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-2 rounded-xl ${
              isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
            }`}
          >
            <FaTimes className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Input Controls */}
        <div
          className={`px-5 py-3.5 border-b space-y-2.5 ${
            isDark
              ? "bg-slate-950/50 border-slate-800"
              : "bg-slate-50 border-slate-200"
          }`}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runLivePipeline(sampleText, simulateTamper);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={sampleText}
              onChange={(e) => setSampleText(e.target.value)}
              placeholder="Type any secret message to trace encryption..."
              className={`flex-1 min-w-0 px-3.5 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                isDark
                  ? "bg-slate-900 border-slate-700 text-white"
                  : "bg-white border-slate-200 text-slate-900"
              }`}
            />
            <button
              type="submit"
              disabled={running}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm shrink-0"
            >
              <FaPlay className="w-2.5 h-2.5" />
              {running ? "Running..." : "Trace Live"}
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={handleToggleTamper}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1.5 border transition ${
                simulateTamper
                  ? "bg-rose-500/20 border-rose-500 text-rose-400"
                  : isDark
                    ? "bg-slate-900 border-slate-700 text-slate-300 hover:border-rose-500/60"
                    : "bg-white border-slate-200 text-slate-700 hover:border-rose-400"
              }`}
            >
              <FaExclamationTriangle className="w-3 h-3" />
              {simulateTamper
                ? "1-Bit Tamper Attack: ACTIVE (Click to restore)"
                : "Simulate 1-Bit Ciphertext Tamper Attack"}
            </button>

            {trace && (
              <span className="text-[11px] font-mono opacity-70">
                Total round-trip: <strong>{trace.totalMs} ms</strong>
              </span>
            )}
          </div>
        </div>

        {/* 5-Stage Visual Pipeline */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {trace && (
            <>
              {/* Stage 1: Sender Plaintext */}
              <div
                className={`p-3.5 rounded-2xl border ${
                  isDark
                    ? "bg-slate-800/60 border-slate-700"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold mb-1">
                  <span className="text-indigo-400">
                    1. Sender Browser (Plaintext)
                  </span>
                  <span className="font-mono text-[10px] opacity-60">
                    {trace.plainByteLen} bytes UTF-8
                  </span>
                </div>
                <p className="text-xs font-medium break-words">
                  &ldquo;{trace.plaintext}&rdquo;
                </p>
              </div>

              <div className="flex justify-center opacity-40">
                <FaArrowDown className="w-3 h-3" />
              </div>

              {/* Stage 2: ECDH + HKDF */}
              <div
                className={`p-3.5 rounded-2xl border ${
                  isDark
                    ? "bg-indigo-950/35 border-indigo-500/30"
                    : "bg-indigo-50/70 border-indigo-200"
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                  <span className="text-indigo-400 flex items-center gap-1.5">
                    <FaKey className="w-3 h-3" /> 2. ECDH (P-256) + HKDF-SHA256
                  </span>
                  <span className="font-mono text-[10px] opacity-70">
                    {trace.keyMs} ms
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-[10px]">
                  <p className="truncate">
                    <span className="opacity-60">ECDH Secret: </span>
                    {trace.sharedSecretHex}...
                  </p>
                  <p className="truncate">
                    <span className="opacity-60">HKDF Salt: </span>
                    {trace.saltBase64}
                  </p>
                </div>
              </div>

              <div className="flex justify-center opacity-40">
                <FaArrowDown className="w-3 h-3" />
              </div>

              {/* Stage 3: AES-256-GCM + AAD */}
              <div
                className={`p-3.5 rounded-2xl border ${
                  isDark
                    ? "bg-emerald-950/30 border-emerald-500/30"
                    : "bg-emerald-50/70 border-emerald-200"
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                  <span className="text-emerald-500 flex items-center gap-1.5">
                    <FaLock className="w-3 h-3" /> 3. Per-Message AES-256-GCM +
                    AAD
                  </span>
                  <span className="font-mono text-[10px] opacity-70">
                    {trace.encMs} ms
                  </span>
                </div>
                <div className="space-y-1 font-mono text-[10px] break-all">
                  <p>
                    <span className="opacity-60">96-bit IV: </span>
                    {trace.ivBase64} ·{" "}
                    <span className="opacity-60">AAD: </span>
                    {trace.aadStr}
                  </p>
                  <p>
                    <span className="opacity-60">Wrapped Msg Key: </span>
                    {trace.wrappedKeyPreview}
                  </p>
                </div>
              </div>

              <div className="flex justify-center opacity-40">
                <FaArrowDown className="w-3 h-3" />
              </div>

              {/* Stage 4: MongoDB / Server View */}
              <div
                className={`p-3.5 rounded-2xl border ${
                  trace.tampered
                    ? "bg-rose-950/40 border-rose-500/60"
                    : isDark
                      ? "bg-slate-950 border-slate-700"
                      : "bg-slate-900 text-slate-100 border-slate-800"
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                  <span
                    className={`flex items-center gap-1.5 ${
                      trace.tampered ? "text-rose-400" : "text-amber-400"
                    }`}
                  >
                    <FaDatabase className="w-3 h-3" /> 4. Stored in MongoDB
                    (Zero Plaintext)
                  </span>
                  <span className="font-mono text-[10px] opacity-70">
                    {trace.cipherByteLen} bytes + 16B GCM tag
                  </span>
                </div>
                <p className="font-mono text-[10px] break-all text-emerald-300">
                  {trace.storedPayload}
                </p>
                {trace.tampered && (
                  <p className="mt-1.5 text-[11px] font-semibold text-rose-400">
                    ⚠ Attacker flipped 1 bit in byte[0] of stored ciphertext!
                  </p>
                )}
              </div>

              <div className="flex justify-center opacity-40">
                <FaArrowDown className="w-3 h-3" />
              </div>

              {/* Stage 5: Receiver Decryption Result */}
              <div
                className={`p-3.5 rounded-2xl border ${
                  trace.tamperBlocked
                    ? "bg-rose-500/15 border-rose-500 text-rose-400"
                    : isDark
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : "bg-emerald-50 border-emerald-300 text-emerald-800"
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold mb-1">
                  <span className="flex items-center gap-1.5">
                    {trace.tamperBlocked ? (
                      <>
                        <FaExclamationTriangle className="w-3.5 h-3.5" /> 5.
                        Receiver Blocked Tampered Payload!
                      </>
                    ) : (
                      <>
                        <FaUnlockAlt className="w-3.5 h-3.5" /> 5. Receiver
                        Browser Decrypted &amp; Verified
                      </>
                    )}
                  </span>
                  <span className="font-mono text-[10px] opacity-80">
                    {trace.decMs} ms
                  </span>
                </div>
                {trace.tamperBlocked ? (
                  <p className="text-xs font-mono">{trace.errorReason}</p>
                ) : (
                  <p className="text-xs font-semibold flex items-center gap-1.5">
                    <FaCheckCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>&ldquo;{trace.decryptedText}&rdquo;</span>
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
};

export default E2eeVisualizerModal;
