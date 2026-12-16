# Aurora Messenger

**Aurora Messenger** is a full-stack, real-time, end-to-end encrypted (E2EE) web communication platform built as a Final Year Project using the **MERN stack (MongoDB, Express 5, React 19, Node.js)**, **Socket.IO**, **WebRTC (STUN + TURN)**, and the native browser **Web Crypto API**.

It combines zero-knowledge encrypted 1-on-1 and group messaging, encrypted file/media transfer, peer-to-peer HD voice & video calling with screen sharing, 24-hour stories, and an integrated multimodal AI assistant (**Aurora AI**) inside a single cohesive Progressive Web App (PWA).

---

## Table of Contents
1. [Project Overview & Objectives](#1-project-overview--objectives)
2. [System Architecture](#2-system-architecture)
3. [End-to-End Encryption (E2EE v2) Design](#3-end-to-end-encryption-e2ee-v2-design)
4. [WebRTC Calling & NAT Traversal (STUN + TURN)](#4-webrtc-calling--nat-traversal-stun--turn)
5. [Complete Feature Breakdown](#5-complete-feature-breakdown)
6. [Project Structure (Codebase Guide)](#6-project-structure-codebase-guide)
7. [API & Real-Time Event Overview](#7-api--real-time-event-overview)
8. [Tech Stack](#8-tech-stack)
9. [Local Setup & Running the Project](#9-local-setup--running-the-project)
10. [Reviewer Walkthrough (How to Evaluate Key Features)](#10-reviewer-walkthrough-how-to-evaluate-key-features)

---

## 1. Project Overview & Objectives

Modern messaging applications must balance **low-latency real-time interaction**, **strong cryptographic privacy**, and **reliable connectivity across restrictive networks**. Many student or prototype chat applications store plaintext messages directly in the database and rely only on basic STUN servers that fail behind symmetric NATs or campus firewalls.

**Aurora Messenger** addresses these challenges with four core engineering goals:
1. **Zero-Knowledge Client-Side Cryptography**: Encrypt 1-on-1 messages, group chats, and binary media attachments directly inside the browser using the standard **Web Crypto API** before data ever reaches the backend or cloud storage.
2. **Real-Time Rich Communication**: Deliver instant messaging, typing/voice-recording indicators, read receipts, View-Once ephemeral media, reactions, polls, events, and stories over persistent **Socket.IO** connections.
3. **Firewall-Resilient WebRTC Calling**: Support peer-to-peer voice/video calling and screen sharing backed by **dynamic STUN + ephemeral TURN relay credentials**, automatic ICE restart recovery, and live route telemetry (`P2P Direct` vs `TURN Relay`).
4. **Integrated AI Productivity**: Provide a dedicated multimodal AI workspace (**Aurora AI**) and in-chat message refinement while keeping normal user-to-user chats strictly end-to-end encrypted.

---

## 2. System Architecture

```mermaid
flowchart LR
    subgraph ClientA["Client Browser A (React 19 + Zustand)"]
        UIA["Aurora UI + PWA"]
        CryptoA["Web Crypto Engine<br/>(ECDH P-256 · HKDF · AES-256-GCM)"]
        WebRTCA["WebRTC PeerConnection<br/>(DTLS-SRTP Media)"]
    end

    subgraph ClientB["Client Browser B (React 19 + Zustand)"]
        UIB["Aurora UI + PWA"]
        CryptoB["Web Crypto Engine<br/>(ECDH P-256 · HKDF · AES-256-GCM)"]
        WebRTCB["WebRTC PeerConnection<br/>(DTLS-SRTP Media)"]
    end

    subgraph Server["Node.js + Express 5 Backend"]
        REST["REST API<br/>(/auth · /chats · /status · /ai)"]
        Socket["Socket.IO Server<br/>(Realtime Events + WebRTC Signaling)"]
    end

    subgraph External["External Services"]
        Mongo[("MongoDB Atlas<br/>Ciphertext, Metadata & Vaults")]
        Cloud["Cloudinary<br/>Encrypted .aenc Blobs & Media"]
        Twilio["Twilio Verify & NTS<br/>SMS OTP + Ephemeral TURN"]
        Mail["Nodemailer (SMTP)<br/>Email OTP"]
        Gemini["Google AI API<br/>Aurora AI Engine"]
    end

    UIA <--> CryptoA
    UIB <--> CryptoB
    CryptoA <-->|"Ciphertext + Wrapped Keys (HTTPS/WSS)"| REST
    CryptoB <-->|"Ciphertext + Wrapped Keys (HTTPS/WSS)"| REST
    UIA <-->|"Realtime Events & SDP/ICE"| Socket
    UIB <-->|"Realtime Events & SDP/ICE"| Socket

    WebRTCA <==>|"Encrypted Media (P2P Direct or TURN Relay)"| WebRTCB
    WebRTCA -.->|"ICE / TURN Relay"| Twilio
    WebRTCB -.->|"ICE / TURN Relay"| Twilio

    REST <--> Mongo
    Socket <--> Mongo
    REST <--> Cloud
    REST <--> Twilio
    REST <--> Mail
    REST <--> Gemini
```

### How Data Flows
- **Messaging**: Plaintext is encrypted on the sender's device (`frontend/src/utils/e2ee.js`) into an authenticated ciphertext payload (`ENC::v2::...` or `ENC::g1::...`). The Express API persists only the ciphertext and cryptographic metadata in MongoDB and broadcasts it to the recipient via Socket.IO. The recipient decrypts it locally in their browser.
- **Media & Voice Notes**: Files up to **20 MB** are encrypted in-memory into binary `.aenc` ciphertext blobs before upload to Cloudinary. Recipients download the encrypted blob and decrypt it locally into a temporary `Blob` URL.
- **Authentication**: Password + mandatory 6-digit OTP verification (Email via Nodemailer or SMS via Twilio Verify) issues an `HttpOnly` JWT cookie tied to a per-device `sessionId` and `tokenVersion`, enabling individual device revocation and Sign Out All Devices.

---

## 3. End-to-End Encryption (E2EE v2) Design

All cryptographic operations are implemented natively in [frontend/src/utils/e2ee.js](frontend/src/utils/e2ee.js) using `window.crypto.subtle` (hardware-accelerated browser Web Crypto API). **Private keys never leave the client device in plaintext.**

| Cryptographic Layer | Primitive / Standard | Parameters & Purpose |
|---|---|---|
| **Identity Keypair** | `ECDH` (Elliptic Curve Diffie-Hellman) | Curve **NIST P-256** (`secp256r1`). Public JWK stored in MongoDB; private JWK kept locally & imported as non-extractable in memory. |
| **Key Agreement / KDF** | `HKDF-SHA256` (RFC 5869) | Derives a 256-bit Key Encryption Key (`KEK`) from the 256-bit ECDH shared secret + fresh **128-bit random salt** + domain separation `info` label. |
| **1-on-1 Messages (`ENC::v2::`)** | Per-message `AES-256-GCM` + `AAD` | Hybrid envelope encryption: every single message gets its own random 256-bit AES key, random **96-bit IV**, **128-bit GCM auth tag**, and `AAD = "{senderId}\|{receiverId}\|v2"` to prevent cross-chat replay or swap attacks. |
| **Group Messages (`ENC::g1::`)** | Per-group `AES-256-GCM` + `AAD` | Each group generates a versioned 256-bit group AES key wrapped individually per member via `ECDH + HKDF-SHA256`. Messages bind `AAD = "group\|{conversationId}\|v1"`. |
| **Media & Files (`.aenc`)** | Binary `AES-256-GCM` | Encrypts photos, videos, voice notes, and documents (up to 20 MB) client-side with a unique 256-bit file key before uploading opaque bytes to Cloudinary. |
| **Cloud Key Recovery Vault** | `PBKDF2-SHA256` + `AES-256-GCM` | Zero-knowledge backup of the user's private key encrypted with a passphrase using **310,000 PBKDF2 iterations** (OWASP recommendation) + random 128-bit salt + 96-bit IV. |
| **MITM Verification** | `SHA-256` Safety Numbers | Deterministic 24-digit safety number computed from both users' sorted public keys so contacts can verify keys out-of-band. |

### Honest Security Boundaries
- **Protected by E2EE (Server cannot read)**: 1-on-1 message text, quoted reply previews, group message text, encrypted `.aenc` media/files (≤ 20 MB), private identity keys, and cloud key-backup vaults.
- **Encrypted in Transit (Not E2EE)**:
  - **Voice/Video Calls**: Protected peer-to-peer by mandatory WebRTC **DTLS-SRTP**.
  - **Aurora AI (`/ai`) & 1-Click Translation**: Prompts/text are sent to the backend/AI service for model inference.
  - **Routing Metadata**: Conversation IDs, participant IDs, timestamps, and online presence remain accessible to the server for routing and delivery (standard across WhatsApp/Signal-style architectures).

---

## 4. WebRTC Calling & NAT Traversal (STUN + TURN)

WebRTC signaling (`initiate_call`, `accept_call`, `reject_call`, `end_call`, `webrtc_offer`, `webrtc_answer`, `webrtc_ice_candidate`) is handled in [backend/services/video-call-events.js](backend/services/video-call-events.js) and [frontend/src/pages/VideoCall/VideoCallModel.jsx](frontend/src/pages/VideoCall/VideoCallModel.jsx).

- **Dynamic ICE/TURN Provisioning (`GET /api/chats/ice-servers`)**:
  1. **Custom TURN** (`TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL` in `backend/.env`) if configured.
  2. **Twilio Network Traversal Service (NTS)**: Automatically mints short-lived (1-hour TTL, cached 45 min) ephemeral TURN credentials over **UDP 3478**, **TCP 3478**, and **TCP 443** (for strict corporate/university firewalls).
  3. **Google STUN Fallback**: Ensures direct peer-to-peer negotiation always works even if TURN is unconfigured.
- **Automatic ICE Restart Recovery**: If `iceConnectionState` transitions to `failed`, the caller automatically triggers `createOffer({ iceRestart: true })` and renegotiates cleanly.
- **Live Route Telemetry**: Active calls inspect `RTCPeerConnection.getStats()` to display whether media is flowing via **`P2P Direct`** or **`TURN Relay`**.
- **Screen Sharing**: Uses `navigator.mediaDevices.getDisplayMedia()` + `RTCRtpSender.replaceTrack()` for seamless live switching between camera and screen without dropping the call.

---

## 5. Complete Feature Breakdown

### Real-Time Messaging
- **1-on-1 & Group Chats**: Create groups, upload/crop group photos and edit group name/description anytime, add more members (from friends or directory search) with automatic E2EE key wrapping, manage admins/members, leave groups, and `@mention` highlighting.
- **Persistent System Event Notices**: Centered timeline pills for group member additions/removals/leaves, group photo/name updates, disappearing timer changes, and group call start/end summaries.
- **View-Once Photos & Videos**: Toggle **`① View once`** before sending; once the recipient views and closes the media in the ephemeral viewer, `POST /api/chats/messages/:messageId/view-once` clears the URL in MongoDB and broadcasts `view_once_opened` so both sides immediately flip to **Opened**.
- **Custom Voice Note Waveform Player**: 28-bar clickable waveform scrubber, Play/Pause, live duration counter, **`1× / 1.5× / 2×`** speed selector, and live **`recording audio...`** status in the peer's header.
- **Rich Text, Spoilers & Link Previews**: Supports click-to-reveal **`||spoiler||`** pills, `**bold**`, `*italic*`, `~~strikethrough~~`, `` `inline code` ``, 1-click formatting toolbar (`T`), auto-linked URLs, and SSRF-protected **OpenGraph Link Preview Cards**.
- **Interactive Attachments**: Live **Polls** (real-time voting), **Events** (Going / Maybe RSVP), **Stickers**, **Contact Sharing**, **Drag-and-Drop** uploads, and **`Ctrl + V` screenshot paste**.
- **Message & Inbox Management**: Replies, Emoji Reactions, Edit, Delete, Pin (with top pinned banner), Star/Bookmark, Forward to multiple chats, Disappearing Messages (`Off` / `24h` / `7d` via MongoDB TTL index), Pin/Mute/Archive/Delete conversations, 1-Click Message Translation, Smart Replies, On-Device Local Chat Summarizer, and **On-Device Decrypted Chat Export** (`.TXT` / `.JSON`).

### Stories, Calls, AI & Account Security
- **24-Hour Stories**: Live gradient story rings directly on contact avatars, full-screen viewer, floating emoji reactions, and direct story replies.
- **Call History (`/calls`) & Group Calls**: Persistent log of 1-on-1 calls with 1-click redial, plus **N-way WebRTC Mesh Group Voice & Video Calls** (`GroupCallModal.jsx`) with responsive multi-participant video grids, screen sharing across all peers, and a live **"Group call in progress · Join"** banner.
- **Aurora AI (`/ai`)**: Multi-turn AI workspace with 5 specialized personas (*General, Code, Writer, Tutor, Translate*), multimodal screenshot/image Q&A, voice input & text-to-speech playback, per-model timeout + circuit-breaker failover, and in-chat AI draft polishing.
- **Account, Avatar Cropping & Session Management**: Password + OTP login, Forgot/Reset Password via OTP, Friend Requests & User Discovery, Block/Unblock contacts, Avatar Studio with an interactive **Circular Photo Cropper** (`AvatarCropModal.jsx` — pan, zoom, 90° rotate, `512×512` export), Active Device Sessions viewer with individual session revocation, and Sign Out All Devices.

---

## 6. Project Structure (Codebase Guide)

```text
AuroraMessagingApp/
├── README.md                          # Project documentation & reviewer guide
├── .gitignore                         # Excludes .env secrets, node_modules, build & uploads
├── backend/
│   ├── index.js                       # Express 5 + HTTP + Socket.IO server entry point
│   ├── .env.example                   # Required backend environment variable template
│   ├── config/
│   │   ├── dbConnect.js               # MongoDB Atlas connection via Mongoose
│   │   └── CloudinaryConfig.js        # Multer upload middleware & Cloudinary uploader
│   ├── middleware/
│   │   └── authMiddleware.js          # JWT HttpOnly cookie verification + session/tokenVersion check
│   ├── models/
│   │   ├── User.js                    # Users, friends, blocked list, publicKey, encryptedKeyBackup, sessions
│   │   ├── Conversation.js            # 1-on-1 & Group chats, encryptedGroupKeys, disappearing timer, prefs
│   │   ├── Message.js                 # Encrypted messages, view-once state, polls, events, call logs, TTL
│   │   ├── Status.js                  # 24-hour expiring stories, viewers & reactions
│   │   └── AiChat.js                  # Persistent Aurora AI conversation threads
│   ├── controllers/
│   │   ├── authController.js          # Auth, OTP, password reset, friends, sessions, E2EE keys & backup
│   │   ├── chatController.js          # Messaging, groups, view-once, link previews, ICE/TURN, calls, translate
│   │   ├── statusController.js        # Story creation, viewing, reactions & replies
│   │   └── aiController.js            # Aurora AI multi-turn chat, vision & in-chat draft polish
│   ├── routes/
│   │   ├── authRoute.js               # /api/auth/*
│   │   ├── chatRoute.js               # /api/chats/*
│   │   ├── statusRoute.js             # /api/status/*
│   │   └── aiRoute.js                 # /api/ai/*
│   └── services/
│       ├── socketService.js           # Socket.IO presence, typing/recording, reactions, read receipts
│       ├── video-call-events.js       # WebRTC signaling relay & persistent call logging
│       ├── emailService.js            # Nodemailer OTP email delivery
│       └── twilloService.js           # Twilio Verify SMS OTP delivery
└── frontend/
    ├── .env.example                   # Frontend API base URL template
    ├── public/                        # PWA manifest, Service Worker (sw.js), custom Aurora icons
    └── src/
        ├── App.js                     # Route definitions, global Socket.IO, Call Manager & Story Viewer
        ├── utils/
        │   ├── e2ee.js                # Full Web Crypto E2EE v2 engine (ECDH, HKDF, AES-GCM, PBKDF2, self-test)
        │   ├── auroraAI.js            # Local smart replies, local chat summarizer & language list
        │   └── callTones.js           # Web Audio API synthesized incoming ringtone & dial tone
        ├── store/                     # Zustand stores (chatStore, useUserStore, useFriendStore, videoCallStore, etc.)
        ├── services/                  # Axios API clients (with 401 interceptor) & Socket.IO client
        ├── components/
        │   ├── Sidebar.jsx            # Sleek 68px navigation rail with Lucide icons & tooltips
        │   ├── E2eeVisualizerModal.jsx# Interactive 5-stage live E2EE + 1-bit tamper attack visualizer
        │   ├── VoiceNotePlayer.jsx    # Custom 28-bar clickable waveform player with 1x/1.5x/2x speed
        │   ├── RichMessageText.jsx    # Spoilers (||...||), markdown formatting, links & OpenGraph cards
        │   ├── FindFriendsModal.jsx   # Friend search, discovery & request management
        │   └── UserDetails.jsx        # Profile management & Avatar Studio
        └── pages/
            ├── user-login/Login.jsx   # Editorial split-panel Sign In / Sign Up / OTP / Reset Password
            ├── chatSection/           # ChatList, ChatWindow, MessageBubble, AttachTray & Modals
            ├── VideoCall/             # VideoCallManager & VideoCallModel (WebRTC STUN/TURN + Screen Share)
            ├── AiSection/AuroraAi.jsx # Editorial Aurora AI workspace (5 personas, vision, voice)
            ├── CallsSection/Calls.jsx # Dedicated Call History & 1-click redial
            ├── StatusSection/         # 24-hour Stories feed & full-screen Story Preview
            └── SettingSection/        # Appearance, Privacy, Notifications, E2EE Security Center & Sessions
```

---

## 7. API & Real-Time Event Overview

### Main REST Route Groups
- **`/api/auth`**: Registration, password + OTP login, password reset, profile updates, friend requests/search, block/unblock, active sessions & revocation, E2EE public key sync, and zero-knowledge key backup vault (`GET/PUT /key-backup`).
- **`/api/chats`**: Send encrypted text/media/polls/events/stickers/contacts, fetch conversations & messages, create/update groups, sync wrapped group keys (`PUT /groups/:id/keys`), View-Once burn (`POST /messages/:id/view-once`), SSRF-safe OpenGraph link preview (`POST /link-preview`), WebRTC STUN/TURN ICE servers (`GET /ice-servers`), call history (`GET /calls`), pin/star/forward/edit/delete, disappearing timers, and translation.
- **`/api/status`**: Create stories, fetch active stories, mark viewed, react with emojis, reply to story, delete story.
- **`/api/ai`**: Multi-turn AI chat with optional image upload (`POST /chat`), thread history (`GET/DELETE /chats`), and in-chat draft polish (`POST /assist`).

### Key Socket.IO Real-Time Events
- **Messaging**: `receive_message`, `message_status_update`, `message_read`, `reaction_update`, `message_edited`, `message_deleted`, `message_pinned`, `view_once_opened`, `poll_updated`, `event_updated`, `group_updated`, `disappearing_updated`, `conversation_deleted`.
- **Presence & Activity**: `user_connected`, `user_status`, `typing_start`, `typing_stop`, `user_typing` (supports both `"typing"` and `"recording"` audio states).
- **WebRTC Signaling**: `initiate_call`, `incoming_call`, `accept_call`, `call_accepted`, `reject_call`, `call_rejected`, `end_call`, `call_ended`, `webrtc_offer`, `webrtc_answer`, `webrtc_ice_candidate`.

---

## 8. Tech Stack

| Category | Technologies |
|---|---|
| **Frontend** | React 19, TailwindCSS 3, DaisyUI, Zustand, Framer Motion, React Router 7, React Icons (Lucide), Emoji Picker React |
| **Cryptography** | Native Browser Web Crypto API (`ECDH P-256`, `HKDF-SHA256`, `AES-256-GCM`, `PBKDF2-SHA256`, `SHA-256`) |
| **Real-Time & Media** | Socket.IO 4, WebRTC (`RTCPeerConnection`, `DTLS-SRTP`, `getDisplayMedia`, STUN + TURN), Web Audio API |
| **Backend** | Node.js, Express 5, Mongoose (MongoDB Atlas), JSON Web Tokens (`HttpOnly` cookies), Multer |
| **Cloud / Integrations** | Cloudinary (media & `.aenc` storage), Twilio (Verify SMS OTP & NTS TURN Relay), Nodemailer (Email OTP), Google Gemini API |

---

## 9. Local Setup & Running the Project

### Prerequisites
- **Node.js** v18+ and **npm**
- A **MongoDB Atlas** (or local MongoDB) connection URI
- Optional service keys for full functionality: Cloudinary, Gmail App Password / Twilio (for OTP & TURN relay), and a Google AI Studio key (for Aurora AI cloud mode — falls back cleanly to local mode without a key)

### Step 1: Clone the Repository
```bash
git clone https://github.com/Am4tya/AuroraMessenger.git
cd AuroraMessenger
```

### Step 2: Configure & Start the Backend
```bash
cd backend
cp .env.example .env
# Edit backend/.env with your MongoDB URI, JWT_SECRET, and service credentials
npm install
npm start
```
The API and Socket.IO server run on `http://localhost:8000` (health check: `GET /api/health`).

### Step 3: Configure & Start the Frontend
```bash
cd frontend
cp .env.example .env
# Default REACT_APP_API_URL=http://localhost:8000
npm install
npm start
```
Open `http://localhost:3000` in your browser.

---

## 10. Reviewer Walkthrough (How to Evaluate Key Features)

1. **Test E2EE Live & Tamper Rejection**:
   - Open **Settings → Security & Account** and click **Run Self-Test** (executes a 5-step Web Crypto test including a 1-bit ciphertext tamper rejection proof), or launch the **Interactive Live E2EE Pipeline Visualizer** to encrypt any custom text step-by-step and toggle **Simulate 1-Bit Tamper Attack**.
   - Inside any chat, click the green **E2EE** badge in the header to view the 24-digit **Safety Number**, or hover any encrypted message → `⋯` → **Inspect Ciphertext** to see the exact `ENC::v2::` payload, IV, salt, and AAD stored in MongoDB.
2. **Test Rich Messaging**:
   - Click the **`T` (Format)** button in the chat composer to send `||spoiler||`, `**bold**`, or `` `code` `` text, paste a URL (e.g., `https://github.com`) to test **Rich Link Previews**, record a **Voice Note** (check the live `recording audio...` header and `1×/1.5×/2×` waveform playback), or attach a photo with **`① View once`** toggled on.
3. **Test WebRTC Calling & TURN Fallback**:
   - Start a voice or video call from the chat header, toggle **Screen Share**, and observe the live **`P2P Direct`** / **`TURN Relay`** connection badge in the call bar.
4. **Test Aurora AI**:
   - Open the **Aurora AI** tab (`/ai`) to switch across the 5 modes, paste a screenshot for vision analysis, or use the **sparkle rewrite icon** inside any regular chat composer to polish a draft message.
