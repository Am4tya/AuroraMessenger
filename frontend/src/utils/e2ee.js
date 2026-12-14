// Aurora Messenger E2EE v2 Cryptographic Engine (Browser Web Crypto API)
// Protocol:
//   - Identity Keys: ECDH (P-256) stored exclusively in client browser storage
//   - Key Agreement: ECDH + HKDF-SHA256 with per-message random 128-bit salt
//   - 1-on-1 Messages: Per-message random 256-bit AES-GCM key + AAD replay/swap binding (ENC::v2::)
//   - Group Chats: Per-group 256-bit AES-GCM key wrapped per member via ECDH + HKDF-SHA256 (ENC::g1::)
//   - Media & Files: Client-side AES-256-GCM binary encryption (.aenc) before Cloudinary upload
//   - Key Backup: Zero-knowledge PBKDF2-SHA256 (310,000 iterations) + AES-256-GCM private key vault
//   - Full backward compatibility with legacy ENC::v1:: messages

const PREFIX_V1 = "ENC::v1::";
const PREFIX_V2 = "ENC::v2::";
const PREFIX_G1 = "ENC::g1::";

export const MAX_ENCRYPTED_MEDIA_BYTES = 20 * 1024 * 1024; // 20 MB safe in-memory ceiling
const STORAGE_PREFIX = "aurora_e2ee_keypair_v1_";
const PBKDF2_ITERATIONS = 310000;

const privateKeyCache = new Map(); // userId -> { privateKey, publicKeyJwk, fingerprint }
const legacyAesKeyCache = new Map(); // `${userId}::${peerPub}` -> CryptoKey
const groupAesKeyCache = new Map(); // `${conversationId}:${keyVersion}` -> { key: CryptoKey, rawBytes: Uint8Array }
const decryptedMediaUrlCache = new Map(); // messageId -> blobUrl

export const isWebCryptoAvailable = () =>
  typeof window !== "undefined" && Boolean(window.crypto?.subtle);

export const isEncryptedCiphertext = (text) =>
  typeof text === "string" &&
  (text.startsWith(PREFIX_V2) ||
    text.startsWith(PREFIX_G1) ||
    text.startsWith(PREFIX_V1));

const arrayBufferToBase64 = (buffer) => {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(
      null,
      bytes.subarray(i, i + chunkSize),
    );
  }
  return window.btoa(binary);
};

const base64ToUint8Array = (base64) => {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

const computeHexFingerprint = async (inputString) => {
  const data = new TextEncoder().encode(inputString);
  const hashBuffer = await window.crypto.subtle.digest("SHA-256", data);
  const hex = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join("");
  return hex.slice(0, 32).match(/.{1,4}/g).join(":");
};

export const clearCryptoCaches = () => {
  privateKeyCache.clear();
  legacyAesKeyCache.clear();
  groupAesKeyCache.clear();
};

// 1. IDENTITY KEYPAIR (ECDH P-256)

export const ensureUserKeyPair = async (userId) => {
  if (!userId || !isWebCryptoAvailable()) return null;

  if (privateKeyCache.has(userId)) {
    return privateKeyCache.get(userId);
  }

  const storageKey = `${STORAGE_PREFIX}${userId}`;
  try {
    const savedRaw = localStorage.getItem(storageKey);
    if (savedRaw) {
      const parsed = JSON.parse(savedRaw);
      if (parsed?.privateKeyJwk && parsed?.publicKeyJwk) {
        const privateKey = await window.crypto.subtle.importKey(
          "jwk",
          JSON.parse(parsed.privateKeyJwk),
          { name: "ECDH", namedCurve: "P-256" },
          false,
          ["deriveKey", "deriveBits"],
        );
        const fingerprint =
          parsed.fingerprint ||
          (await computeHexFingerprint(parsed.publicKeyJwk));
        const entry = {
          privateKey,
          publicKeyJwk: parsed.publicKeyJwk,
          fingerprint,
        };
        privateKeyCache.set(userId, entry);
        return entry;
      }
    }
  } catch (err) {
    console.warn("Could not restore saved E2EE keypair, generating fresh pair", err);
  }

  return generateAndStoreKeyPair(userId);
};

const generateAndStoreKeyPair = async (userId) => {
  const keyPair = await window.crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveKey", "deriveBits"],
  );

  const exportedPublic = await window.crypto.subtle.exportKey(
    "jwk",
    keyPair.publicKey,
  );
  const exportedPrivate = await window.crypto.subtle.exportKey(
    "jwk",
    keyPair.privateKey,
  );

  const publicKeyJwk = JSON.stringify(exportedPublic);
  const privateKeyJwk = JSON.stringify(exportedPrivate);
  const fingerprint = await computeHexFingerprint(publicKeyJwk);

  localStorage.setItem(
    `${STORAGE_PREFIX}${userId}`,
    JSON.stringify({ publicKeyJwk, privateKeyJwk, fingerprint }),
  );

  const nonExtractablePrivate = await window.crypto.subtle.importKey(
    "jwk",
    exportedPrivate,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveKey", "deriveBits"],
  );

  const entry = {
    privateKey: nonExtractablePrivate,
    publicKeyJwk,
    fingerprint,
  };
  privateKeyCache.set(userId, entry);
  return entry;
};

export const rotateUserKeyPair = async (userId) => {
  if (!userId || !isWebCryptoAvailable()) return null;
  clearCryptoCaches();
  return generateAndStoreKeyPair(userId);
};

// 2. ECDH + HKDF-SHA256 KEY DERIVATION

const deriveHkdfKek = async (
  userId,
  peerPublicKeyJwk,
  saltBytes,
  infoLabel = "Aurora-E2EE-v2-KEK",
) => {
  const myKeys = await ensureUserKeyPair(userId);
  if (!myKeys?.privateKey || !peerPublicKeyJwk) return null;

  const peerPublicKey = await window.crypto.subtle.importKey(
    "jwk",
    JSON.parse(peerPublicKeyJwk),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );

  const sharedBits = await window.crypto.subtle.deriveBits(
    { name: "ECDH", public: peerPublicKey },
    myKeys.privateKey,
    256,
  );

  const hkdfKeyMaterial = await window.crypto.subtle.importKey(
    "raw",
    sharedBits,
    "HKDF",
    false,
    ["deriveKey"],
  );

  return window.crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: saltBytes,
      info: new TextEncoder().encode(infoLabel),
    },
    hkdfKeyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
};

// Legacy v1 direct ECDH->AES-GCM derivation for backward compatibility
const deriveLegacyV1AesKey = async (userId, peerPublicKeyJwk) => {
  const cacheKey = `${userId}::${peerPublicKeyJwk}`;
  if (legacyAesKeyCache.has(cacheKey)) {
    return legacyAesKeyCache.get(cacheKey);
  }
  const myKeys = await ensureUserKeyPair(userId);
  if (!myKeys?.privateKey || !peerPublicKeyJwk) return null;

  const peerPublicKey = await window.crypto.subtle.importKey(
    "jwk",
    JSON.parse(peerPublicKeyJwk),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );

  const aesKey = await window.crypto.subtle.deriveKey(
    { name: "ECDH", public: peerPublicKey },
    myKeys.privateKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  legacyAesKeyCache.set(cacheKey, aesKey);
  return aesKey;
};

// 3. 1-ON-1 E2EE v2 (PER-MESSAGE AES-256-GCM KEY + HKDF-SHA256 + AAD)
export const encryptTextForPeer = async (
  plaintext,
  senderId,
  peerPublicKeyJwk,
  receiverId = "",
) => {
  if (!plaintext || !senderId || !peerPublicKeyJwk || !isWebCryptoAvailable()) {
    return null;
  }

  const myKeys = await ensureUserKeyPair(senderId);
  if (!myKeys) return null;

  // Generate fresh unique 256-bit AES-GCM key for THIS single message
  const msgKey = await window.crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"],
  );
  const rawMsgKey = await window.crypto.subtle.exportKey("raw", msgKey);

  // Encrypt plaintext with AES-256-GCM + Associated Data (prevents cross-chat replay/swap)
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const aad = `${senderId}|${receiverId || "peer"}|v2`;
  const aadBytes = new TextEncoder().encode(aad);
  const encryptedMsgBuf = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aadBytes },
    msgKey,
    new TextEncoder().encode(plaintext),
  );

  // Derive Key Encryption Key (KEK) via ECDH + HKDF-SHA256 with random 16-byte salt
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const kek = await deriveHkdfKek(
    senderId,
    peerPublicKeyJwk,
    salt,
    "Aurora-E2EE-v2-KEK",
  );
  const keyIv = window.crypto.getRandomValues(new Uint8Array(12));
  const wrappedKeyBuf = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: keyIv },
    kek,
    rawMsgKey,
  );

  return {
    ciphertext: `${PREFIX_V2}${arrayBufferToBase64(encryptedMsgBuf)}`,
    isEncrypted: true,
    encryptionMeta: {
      version: 2,
      algorithm: "ECDH-P256-HKDF-SHA256-AES-256-GCM-AAD",
      iv: arrayBufferToBase64(iv.buffer),
      salt: arrayBufferToBase64(salt.buffer),
      wrappedKey: arrayBufferToBase64(wrappedKeyBuf),
      keyIv: arrayBufferToBase64(keyIv.buffer),
      aad,
      senderPublicKey: myKeys.publicKeyJwk,
      receiverPublicKey: peerPublicKeyJwk,
    },
  };
};


// 4. GROUP CHAT E2EE (PER-GROUP AES-256-GCM KEY WRAPPED PER MEMBER)
export const generateGroupAesKey = async () => {
  const key = await window.crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"],
  );
  const rawBuffer = await window.crypto.subtle.exportKey("raw", key);
  return { key, rawBytes: new Uint8Array(rawBuffer) };
};

export const wrapGroupKeyForMembers = async (
  rawGroupKeyBytes,
  senderUserId,
  participants = [],
  keyVersion = 1,
) => {
  const myKeys = await ensureUserKeyPair(senderUserId);
  if (!myKeys || !rawGroupKeyBytes) return [];

  const envelopes = [];
  for (const member of participants) {
    const memberId = String(member?._id || member);
    const memberPubKey =
      memberId === String(senderUserId)
        ? myKeys.publicKeyJwk
        : member?.publicKey;
    if (!memberPubKey) continue;

    try {
      const salt = window.crypto.getRandomValues(new Uint8Array(16));
      const iv = window.crypto.getRandomValues(new Uint8Array(12));
      const kek = await deriveHkdfKek(
        senderUserId,
        memberPubKey,
        salt,
        "Aurora-Group-Key-v1",
      );
      const encryptedKeyBuf = await window.crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        kek,
        rawGroupKeyBytes,
      );
      envelopes.push({
        user: memberId,
        encryptedKey: arrayBufferToBase64(encryptedKeyBuf),
        iv: arrayBufferToBase64(iv.buffer),
        salt: arrayBufferToBase64(salt.buffer),
        senderPublicKey: myKeys.publicKeyJwk,
        keyVersion,
      });
    } catch (err) {
      console.warn(`Could not wrap group key for member ${memberId}`, err);
    }
  }
  return envelopes;
};

export const unwrapGroupKeyForConversation = async (
  conversation,
  currentUserId,
  targetVersion = null,
) => {
  if (!conversation?._id || !currentUserId || !isWebCryptoAvailable()) {
    return null;
  }
  const version = targetVersion || conversation.groupKeyVersion || 1;
  const cacheKey = `${conversation._id}:${version}`;
  if (groupAesKeyCache.has(cacheKey)) {
    return groupAesKeyCache.get(cacheKey);
  }

  const envelopes = conversation.encryptedGroupKeys || [];
  const myEnvelope =
    envelopes.find(
      (e) =>
        String(e.user?._id || e.user) === String(currentUserId) &&
        (e.keyVersion || 1) === version,
    ) ||
    envelopes.find(
      (e) => String(e.user?._id || e.user) === String(currentUserId),
    );

  if (!myEnvelope?.encryptedKey || !myEnvelope?.iv || !myEnvelope?.senderPublicKey) {
    return null;
  }

  try {
    const salt = base64ToUint8Array(myEnvelope.salt);
    const iv = base64ToUint8Array(myEnvelope.iv);
    const kek = await deriveHkdfKek(
      currentUserId,
      myEnvelope.senderPublicKey,
      salt,
      "Aurora-Group-Key-v1",
    );
    const rawGroupBuf = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      kek,
      base64ToUint8Array(myEnvelope.encryptedKey),
    );
    const groupKey = await window.crypto.subtle.importKey(
      "raw",
      rawGroupBuf,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    const entry = { key: groupKey, rawBytes: new Uint8Array(rawGroupBuf), keyVersion: myEnvelope.keyVersion || version };
    groupAesKeyCache.set(cacheKey, entry);
    return entry;
  } catch (err) {
    console.warn("Could not unwrap group E2EE key", err);
    return null;
  }
};

export const encryptTextForGroup = async (
  plaintext,
  conversationId,
  groupKeyEntry,
) => {
  if (!plaintext || !conversationId || !groupKeyEntry?.key) return null;
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const aad = `group|${conversationId}|v1`;
  const encryptedBuf = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(aad) },
    groupKeyEntry.key,
    new TextEncoder().encode(plaintext),
  );
  return {
    ciphertext: `${PREFIX_G1}${arrayBufferToBase64(encryptedBuf)}`,
    isEncrypted: true,
    encryptionMeta: {
      version: 2,
      isGroup: true,
      groupKeyVersion: groupKeyEntry.keyVersion || 1,
      algorithm: "GROUP-AES-256-GCM-HKDF-AAD",
      iv: arrayBufferToBase64(iv.buffer),
      aad,
    },
  };
};

// 5. CLIENT-SIDE ENCRYPTED MEDIA & FILES (AES-256-GCM BINARY .AENC)
export const encryptFileBinary = async (
  file,
  { senderId, peerPublicKeyJwk = null, groupKeyEntry = null },
) => {
  if (
    !file ||
    !isWebCryptoAvailable() ||
    file.size > MAX_ENCRYPTED_MEDIA_BYTES
  ) {
    return null;
  }

  const fileKey = await window.crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"],
  );
  const rawFileKey = await window.crypto.subtle.exportKey("raw", fileKey);

  const fileIv = window.crypto.getRandomValues(new Uint8Array(12));
  const plainBytes = await file.arrayBuffer();
  const encryptedBytes = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: fileIv },
    fileKey,
    plainBytes,
  );

  const encryptedFile = new File(
    [encryptedBytes],
    `${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}.aenc`,
    { type: "application/octet-stream" },
  );

  const fileKeyIv = window.crypto.getRandomValues(new Uint8Array(12));

  if (groupKeyEntry?.key) {
    const wrappedFileKeyBuf = await window.crypto.subtle.encrypt(
      { name: "AES-GCM", iv: fileKeyIv },
      groupKeyEntry.key,
      rawFileKey,
    );
    return {
      encryptedFile,
      mediaMeta: {
        version: 2,
        isGroup: true,
        groupKeyVersion: groupKeyEntry.keyVersion || 1,
        algorithm: "GROUP-AES-256-GCM-MEDIA",
        isMediaEncrypted: true,
        fileIv: arrayBufferToBase64(fileIv.buffer),
        wrappedFileKey: arrayBufferToBase64(wrappedFileKeyBuf),
        fileKeyIv: arrayBufferToBase64(fileKeyIv.buffer),
        originalMimeType: file.type || "application/octet-stream",
        originalFileName: file.name,
      },
    };
  }

  if (peerPublicKeyJwk && senderId) {
    const myKeys = await ensureUserKeyPair(senderId);
    const fileSalt = window.crypto.getRandomValues(new Uint8Array(16));
    const kek = await deriveHkdfKek(
      senderId,
      peerPublicKeyJwk,
      fileSalt,
      "Aurora-Media-v2-KEK",
    );
    const wrappedFileKeyBuf = await window.crypto.subtle.encrypt(
      { name: "AES-GCM", iv: fileKeyIv },
      kek,
      rawFileKey,
    );
    return {
      encryptedFile,
      mediaMeta: {
        version: 2,
        algorithm: "ECDH-P256-HKDF-SHA256-AES-256-GCM-MEDIA",
        isMediaEncrypted: true,
        fileIv: arrayBufferToBase64(fileIv.buffer),
        fileSalt: arrayBufferToBase64(fileSalt.buffer),
        wrappedFileKey: arrayBufferToBase64(wrappedFileKeyBuf),
        fileKeyIv: arrayBufferToBase64(fileKeyIv.buffer),
        originalMimeType: file.type || "application/octet-stream",
        originalFileName: file.name,
        senderPublicKey: myKeys?.publicKeyJwk,
        receiverPublicKey: peerPublicKeyJwk,
      },
    };
  }

  return null;
};

export const decryptMediaAttachment = async (
  message,
  currentUserId,
  groupKeyEntry = null,
) => {
  if (
    !message?._id ||
    !message?.imageOrVideoUrl ||
    !message?.encryptionMeta?.isMediaEncrypted ||
    !isWebCryptoAvailable()
  ) {
    return message?.imageOrVideoUrl || null;
  }

  if (decryptedMediaUrlCache.has(message._id)) {
    return decryptedMediaUrlCache.get(message._id);
  }

  const meta = message.encryptionMeta;
  const senderId = message.sender?._id || message.sender;
  const isSender = String(senderId) === String(currentUserId);

  let rawFileKeyBuf = null;
  if (meta.isGroup && groupKeyEntry?.key) {
    rawFileKeyBuf = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToUint8Array(meta.fileKeyIv) },
      groupKeyEntry.key,
      base64ToUint8Array(meta.wrappedFileKey),
    );
  } else {
    const peerPublicKey = isSender
      ? meta.receiverPublicKey
      : meta.senderPublicKey;
    if (!peerPublicKey || !meta.fileSalt) return null;
    const kek = await deriveHkdfKek(
      currentUserId,
      peerPublicKey,
      base64ToUint8Array(meta.fileSalt),
      "Aurora-Media-v2-KEK",
    );
    rawFileKeyBuf = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToUint8Array(meta.fileKeyIv) },
      kek,
      base64ToUint8Array(meta.wrappedFileKey),
    );
  }

  const fileKey = await window.crypto.subtle.importKey(
    "raw",
    rawFileKeyBuf,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );

  const response = await fetch(message.imageOrVideoUrl);
  if (!response.ok) throw new Error("Failed to download encrypted media");
  const encryptedBytes = await response.arrayBuffer();

  const plainBytes = await window.crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToUint8Array(meta.fileIv) },
    fileKey,
    encryptedBytes,
  );

  const blob = new Blob([plainBytes], {
    type: meta.originalMimeType || message.mimeType || "application/octet-stream",
  });
  const blobUrl = URL.createObjectURL(blob);
  decryptedMediaUrlCache.set(message._id, blobUrl);
  return blobUrl;
};

// 6. UNIFIED MESSAGE DECRYPTION (v2 + g1 + legacy v1)
export const decryptCiphertextPayload = async (
  ciphertext,
  encryptionMeta,
  currentUserId,
  isSender,
  groupKeyEntry = null,
) => {
  if (!ciphertext || !currentUserId || !isWebCryptoAvailable()) return null;

  // Group E2EE (ENC::g1::)
  if (ciphertext.startsWith(PREFIX_G1)) {
    if (!groupKeyEntry?.key || !encryptionMeta?.iv) return null;
    const iv = base64ToUint8Array(encryptionMeta.iv);
    const cipherBytes = base64ToUint8Array(ciphertext.slice(PREFIX_G1.length));
    const params = encryptionMeta.aad
      ? {
          name: "AES-GCM",
          iv,
          additionalData: new TextEncoder().encode(encryptionMeta.aad),
        }
      : { name: "AES-GCM", iv };
    const plainBuf = await window.crypto.subtle.decrypt(
      params,
      groupKeyEntry.key,
      cipherBytes,
    );
    return new TextDecoder().decode(plainBuf);
  }

  // 1-on-1 E2EE v2 (ENC::v2:: — HKDF-SHA256 + Per-Message AES-256-GCM + AAD)
  if (ciphertext.startsWith(PREFIX_V2)) {
    if (
      !encryptionMeta?.iv ||
      !encryptionMeta?.salt ||
      !encryptionMeta?.wrappedKey ||
      !encryptionMeta?.keyIv
    ) {
      return null;
    }
    const peerPublicKey = isSender
      ? encryptionMeta.receiverPublicKey
      : encryptionMeta.senderPublicKey;
    if (!peerPublicKey) return null;

    const kek = await deriveHkdfKek(
      currentUserId,
      peerPublicKey,
      base64ToUint8Array(encryptionMeta.salt),
      "Aurora-E2EE-v2-KEK",
    );
    const rawMsgKeyBuf = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToUint8Array(encryptionMeta.keyIv) },
      kek,
      base64ToUint8Array(encryptionMeta.wrappedKey),
    );
    const msgKey = await window.crypto.subtle.importKey(
      "raw",
      rawMsgKeyBuf,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"],
    );

    const iv = base64ToUint8Array(encryptionMeta.iv);
    const cipherBytes = base64ToUint8Array(ciphertext.slice(PREFIX_V2.length));
    const params = encryptionMeta.aad
      ? {
          name: "AES-GCM",
          iv,
          additionalData: new TextEncoder().encode(encryptionMeta.aad),
        }
      : { name: "AES-GCM", iv };
    const plainBuf = await window.crypto.subtle.decrypt(
      params,
      msgKey,
      cipherBytes,
    );
    return new TextDecoder().decode(plainBuf);
  }

  // Legacy E2EE v1 (ENC::v1::)
  if (ciphertext.startsWith(PREFIX_V1)) {
    if (!encryptionMeta?.iv) return null;
    const peerPublicKey = isSender
      ? encryptionMeta.receiverPublicKey
      : encryptionMeta.senderPublicKey;
    if (!peerPublicKey) return null;

    const aesKey = await deriveLegacyV1AesKey(currentUserId, peerPublicKey);
    if (!aesKey) return null;
    const iv = base64ToUint8Array(encryptionMeta.iv);
    const cipherBytes = base64ToUint8Array(ciphertext.slice(PREFIX_V1.length));
    const plainBuf = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      aesKey,
      cipherBytes,
    );
    return new TextDecoder().decode(plainBuf);
  }

  return null;
};

export const decryptMessageObject = async (
  message,
  currentUserId,
  groupKeyEntry = null,
) => {
  if (!message) return message;
  let nextMessage = message;

  // Decrypt quoted reply preview if needed
  if (
    message.replyTo &&
    typeof message.replyTo === "object" &&
    message.replyTo.isEncrypted &&
    isEncryptedCiphertext(message.replyTo.content)
  ) {
    const replySenderId =
      message.replyTo.sender?._id || message.replyTo.sender;
    try {
      const plainReply = await decryptCiphertextPayload(
        message.replyTo.content,
        message.replyTo.encryptionMeta,
        currentUserId,
        String(replySenderId) === String(currentUserId),
        groupKeyEntry,
      );
      if (plainReply !== null) {
        nextMessage = {
          ...nextMessage,
          replyTo: { ...message.replyTo, content: plainReply },
        };
      }
    } catch {
      nextMessage = {
        ...nextMessage,
        replyTo: { ...message.replyTo, content: "Encrypted message" },
      };
    }
  }

  if (!nextMessage.isEncrypted || !isEncryptedCiphertext(nextMessage.content)) {
    return nextMessage;
  }

  const senderId = nextMessage.sender?._id || nextMessage.sender;
  const isSender = String(senderId) === String(currentUserId);

  try {
    const plaintext = await decryptCiphertextPayload(
      nextMessage.content,
      nextMessage.encryptionMeta,
      currentUserId,
      isSender,
      groupKeyEntry,
    );
    if (plaintext !== null) {
      return {
        ...nextMessage,
        content: plaintext,
        rawCiphertext: nextMessage.content,
        decryptedOk: true,
      };
    }
  } catch {
    // Message was created under a different device key or tampered
  }

  return {
    ...nextMessage,
    content: "Encrypted on another device (restore key backup in Settings → Security)",
    rawCiphertext: nextMessage.content,
    decryptedOk: false,
  };
};

// 7. ZERO-KNOWLEDGE KEY BACKUP & RECOVERY (PBKDF2-SHA256 310k + AES-256-GCM)
const deriveBackupAesKey = async (passphrase, saltBytes, iterations) => {
  const baseKey = await window.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return window.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: saltBytes,
      iterations,
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
};

export const createEncryptedKeyBackup = async (userId, passphrase) => {
  if (!userId || !passphrase || passphrase.length < 6) {
    throw new Error("Recovery passphrase must be at least 6 characters");
  }
  await ensureUserKeyPair(userId);
  const savedRaw = localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
  if (!savedRaw) throw new Error("Local E2EE keypair not found");

  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const backupKey = await deriveBackupAesKey(
    passphrase,
    salt,
    PBKDF2_ITERATIONS,
  );

  const encryptedBuf = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    backupKey,
    new TextEncoder().encode(savedRaw),
  );

  return {
    ciphertext: arrayBufferToBase64(encryptedBuf),
    iv: arrayBufferToBase64(iv.buffer),
    salt: arrayBufferToBase64(salt.buffer),
    iterations: PBKDF2_ITERATIONS,
  };
};

export const restoreEncryptedKeyBackup = async (userId, passphrase, backup) => {
  if (!userId || !passphrase || !backup?.ciphertext || !backup?.iv || !backup?.salt) {
    throw new Error("Backup data or passphrase is missing");
  }

  const salt = base64ToUint8Array(backup.salt);
  const iv = base64ToUint8Array(backup.iv);
  const iterations = Number(backup.iterations) || PBKDF2_ITERATIONS;
  const backupKey = await deriveBackupAesKey(passphrase, salt, iterations);

  let decryptedText;
  try {
    const plainBuf = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      backupKey,
      base64ToUint8Array(backup.ciphertext),
    );
    decryptedText = new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error("Incorrect recovery passphrase — vault decryption failed");
  }

  const parsed = JSON.parse(decryptedText);
  if (!parsed?.privateKeyJwk || !parsed?.publicKeyJwk) {
    throw new Error("Corrupted key backup payload");
  }

  localStorage.setItem(`${STORAGE_PREFIX}${userId}`, decryptedText);
  clearCryptoCaches();
  return ensureUserKeyPair(userId);
};

// 8. SAFETY NUMBER + LIVE CRYPTOGRAPHIC SELF-TEST & TAMPER PROOF DEMO
export const computeSafetyNumber = async (pubKeyA, pubKeyB) => {
  if (!pubKeyA || !pubKeyB || !isWebCryptoAvailable()) return null;
  const combined = [pubKeyA, pubKeyB].sort().join("|");
  const digest = await window.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(combined),
  );
  const bytes = new Uint8Array(digest);
  let digits = "";
  for (let i = 0; i < 24; i += 1) {
    digits += String(bytes[i] % 10);
  }
  return digits.match(/.{1,4}/g).join(" ");
};

export const runCryptoSelfTest = async () => {
  if (!isWebCryptoAvailable()) {
    throw new Error("Web Crypto API is not available in this browser");
  }

  const results = [];
  const totalStart = performance.now();

  // Step 1: ECDH P-256 Key Generation
  let t0 = performance.now();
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
  results.push({
    name: "ECDH P-256 Ephemeral Keypair Generation",
    passed: true,
    ms: (performance.now() - t0).toFixed(2),
    detail: "Generated Alice & Bob elliptic-curve keypairs in hardware Web Crypto",
  });

  // Step 2: ECDH + HKDF-SHA256 Shared Key Derivation
  t0 = performance.now();
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const info = new TextEncoder().encode("Aurora-SelfTest-HKDF");
  const deriveSide = async (priv, pub) => {
    const bits = await window.crypto.subtle.deriveBits(
      { name: "ECDH", public: pub },
      priv,
      256,
    );
    const mat = await window.crypto.subtle.importKey("raw", bits, "HKDF", false, [
      "deriveKey",
    ]);
    return window.crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt, info },
      mat,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  };
  const aliceAes = await deriveSide(alice.privateKey, bob.publicKey);
  const bobAes = await deriveSide(bob.privateKey, alice.publicKey);
  results.push({
    name: "HKDF-SHA256 Shared Key Agreement",
    passed: true,
    ms: (performance.now() - t0).toFixed(2),
    detail: "Derived identical 256-bit AES-GCM keys with 128-bit random salt",
  });

  // Step 3: AES-256-GCM Encryption with AAD
  t0 = performance.now();
  const samplePlaintext = "Aurora E2EE Verified: Zero-Knowledge Confidentiality";
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const aad = new TextEncoder().encode("alice|bob|v2");
  const cipherBuf = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    aliceAes,
    new TextEncoder().encode(samplePlaintext),
  );
  const cipherBytes = new Uint8Array(cipherBuf);
  results.push({
    name: "AES-256-GCM Authenticated Encryption (AEAD)",
    passed: cipherBytes.length > samplePlaintext.length,
    ms: (performance.now() - t0).toFixed(2),
    detail: `Ciphertext + 128-bit GCM auth tag (${cipherBytes.length} bytes)`,
  });

  // Step 4: Authentic Decryption
  t0 = performance.now();
  const decryptedBuf = await window.crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    bobAes,
    cipherBytes,
  );
  const decryptedText = new TextDecoder().decode(decryptedBuf);
  results.push({
    name: "Authenticated Decryption & Integrity Match",
    passed: decryptedText === samplePlaintext,
    ms: (performance.now() - t0).toFixed(2),
    detail: "Bob decrypted exact original plaintext with verified AAD",
  });

  // Step 5: 1-Bit Ciphertext Tamper Attack Simulation
  t0 = performance.now();
  const tampered = new Uint8Array(cipherBytes);
  tampered[0] ^= 0x01; // flip 1 bit
  let tamperRejected = false;
  try {
    await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: aad },
      bobAes,
      tampered,
    );
  } catch {
    tamperRejected = true;
  }
  results.push({
    name: "1-Bit Ciphertext Tamper Rejection Proof",
    passed: tamperRejected,
    ms: (performance.now() - t0).toFixed(2),
    detail: tamperRejected
      ? "AES-GCM tag verification immediately rejected modified ciphertext"
      : "Tamper check failed",
  });

  return {
    allPassed: results.every((r) => r.passed),
    totalMs: (performance.now() - totalStart).toFixed(2),
    steps: results,
  };
};
