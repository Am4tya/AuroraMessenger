# Aurora Messenger

**Aurora Messenger** is a full-stack, real-time, end-to-end encrypted (E2EE) web messaging, voice/video calling, stories, and AI assistant platform built with the **MERN stack**, **Socket.IO**, **WebRTC (STUN + TURN)**, and the browser **Web Crypto API**.

---

## Core Features

### Security & End-to-End Encryption (E2EE v2)
- **Zero-Knowledge Web Crypto Engine** (`frontend/src/utils/e2ee.js`):
  - **Identity Keys**: `ECDH (NIST P-256)` keypairs generated and stored exclusively on the client device.
  - **1-on-1 Messages (`ENC::v2::`)**: Hybrid envelope encryption using a unique per-message **256-bit `AES-GCM`** key, **96-bit random IV**, **Additional Authenticated Data (`AAD`)** replay/swap binding, and **ECDH + HKDF-SHA256** key wrapping with a random 128-bit salt.
  - **Group Chats (`ENC::g1::`)**: Per-group 256-bit `AES-GCM` key wrapped individually per participant via `ECDH + HKDF-SHA256`.
  - **Encrypted Media & Files (`.aenc`)**: Binary attachments (images, videos, voice notes, documents up to 20 MB) encrypted client-side with `AES-256-GCM` before upload.
  - **Zero-Knowledge Key Vault**: Passphrase-encrypted cloud key backup using **`PBKDF2-SHA256` (310,000 iterations)** + `AES-256-GCM`.
  - **Verification & Tamper Proof**: 24-digit Safety Numbers (`SHA-256`), live Ciphertext Inspector, 5-step Web Crypto self-test, and an interactive **Live E2EE Pipeline Visualizer** with 1-bit tamper attack simulation.
- **Hardened Sessions**: `HttpOnly` JWT cookies, per-device session tracking, individual device revocation, and Sign Out All Devices.

### Real-Time Messaging
- 1-on-1 & Group Chats (`@mentions`, admin controls, member management, shared media drawer).
- **View-Once Photos & Videos** (burn-after-reading with real-time Socket.IO sync).
- **Custom Voice Note Waveform Player** with click-to-seek, **`1× / 1.5× / 2×`** speed control, and live **`recording audio...`** indicator.
- **Spoiler Text (`||secret||`)**, inline formatting (`**bold**`, `*italic*`, `~~strike~~`, `` `code` ``), clickable links, and SSRF-protected **Rich OpenGraph Link Previews**.
- Interactive **Polls**, **Events (RSVP)**, **Stickers**, **Contact Sharing**, **Reactions**, **Replies**, **Pin / Star / Forward / Edit / Delete**, **Disappearing Messages (`24h` / `7d`)**, **1-Click Translation**, and **On-Device Chat Export (`.TXT` / `.JSON`)**.

### Voice & Video Calling (WebRTC)
- Peer-to-peer **HD Voice & Video Calls** encrypted with WebRTC `DTLS-SRTP`.
- **Dynamic STUN + Ephemeral TURN Relay** (`GET /api/chats/ice-servers` via Twilio NTS or custom TURN env vars) with automatic ICE restart recovery and a live **`P2P Direct` / `TURN Relay`** connection badge.
- **1-Click Screen Sharing**, synthesized ringtone/dial tones, and dedicated **Call History** with 1-click redial.

### Stories & Aurora AI
- **24-Hour Stories**: Live story rings on contact avatars, full-screen viewer, floating emoji reactions, and story replies.
- **Aurora AI (`/ai`)**: Multi-turn AI workspace with 5 specialized modes (*General, Code, Writer, Tutor, Translate*), multimodal screenshot/image understanding, voice input/read-aloud, and in-chat message refinement.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, TailwindCSS, DaisyUI, Zustand, Framer Motion, Web Crypto API, WebRTC, Socket.IO Client |
| **Backend** | Node.js, Express 5, MongoDB (Mongoose), Socket.IO, JWT (`HttpOnly` Cookies), Multer |
| **Services** | Cloudinary (encrypted & standard media storage), Twilio (SMS OTP & NTS TURN relay), Nodemailer (Email OTP), Google Gemini API |

---

## Local Setup

### 1. Clone the repository
```bash
git clone <your-repo-url>
cd AuroraMessagingApp
```

### 2. Configure & run Backend
```bash
cd backend
cp .env.example .env
# Fill in your MongoDB URI, JWT secret, Cloudinary, Email/Twilio & AI keys in backend/.env
npm install
npm start
```

### 3. Configure & run Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000) in your browser.
