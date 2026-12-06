# NCSM - National Car Social Media

A modern car enthusiast social media platform built with Next.js, Firebase, and Google Gemini AI.

## Features

- **Social Feed** - Share posts about your cars, mods, and automotive adventures
- **Garage** - Browse and showcase community cars with detailed specs and modifications
- **Car Events** - Discover nearby car meets, shows, track days, and cruises
- **AI Assistant** - Chat with a Gemini-powered car expert for advice and identification
- **Google Auth** - Sign in securely with your Google account
- **Secure Data API** - Private data and writes use authenticated server routes. Approved event listings are available to visitors.
- **Dark/Light Mode** - Beautiful UI that adapts to your preference
- **Fully Responsive** - Works great on mobile, tablet, and desktop

## Tech Stack

- **Framework**: [Next.js 16](https://nextjs.org/) (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS v4
- **Auth**: Firebase Authentication (Google Sign-In)
- **Database**: Firebase Firestore
- **Server API**: Next.js API routes (`/api/db`) + Firebase Admin SDK
- **Storage**: Firebase Storage
- **AI**: Google Gemini Flash-Lite
- **Icons**: Lucide React
- **Animations**: Framer Motion + CSS
- **Deployment**: Firebase App Hosting

## Getting Started

### Prerequisites

- Node.js 22+
- npm
- A Firebase project
- A Google Gemini API key

### Setup

1. **Clone and install dependencies:**

```bash
git clone <your-repo-url>
cd ncsm
npm install
```

2. **Create `.env.local`** with your Firebase and Gemini configuration:

```env
# Firebase Configuration
NEXT_PUBLIC_FIREBASE_API_KEY=your_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your_project_id
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
NEXT_PUBLIC_FIREBASE_APP_ID=your_app_id

# Firebase Admin SDK (server-side API access)
FIREBASE_ADMIN_PROJECT_ID=your_project_id
FIREBASE_ADMIN_CLIENT_EMAIL=firebase-adminsdk-xxxxx@your_project.iam.gserviceaccount.com
FIREBASE_ADMIN_PRIVATE_KEY=\"-----BEGIN PRIVATE KEY-----\\n...\\n-----END PRIVATE KEY-----\\n\"

# Encrypted message PIN verifier (server-side only)
MESSAGE_PIN_PEPPER=your_base64_encoded_32_byte_secret

# Google Gemini API (server-side only)
GEMINI_API_KEY=your_gemini_key
# Optional preferred Gemini model (fallbacks are built in)
GEMINI_MODEL=gemini-3.5-flash-lite

# WebRTC (recommended for reliable calls in production)
NEXT_PUBLIC_WEBRTC_STUN_URLS=stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302
WEBRTC_TURN_URLS=turn:global.turn.provider.com:3478?transport=udp,turn:global.turn.provider.com:3478?transport=tcp
WEBRTC_TURN_USERNAME=your_turn_username
WEBRTC_TURN_CREDENTIAL=your_turn_password
```

3. **Set up Firebase:**
   - Go to [Firebase Console](https://console.firebase.google.com/)
   - Create a new project
   - Enable Authentication > Google Sign-In
   - Create a Firestore database
   - Enable Storage
   - Copy your config to `.env.local`
   - Generate a Service Account key and populate `FIREBASE_ADMIN_*` values for server API auth/DB access

4. **Get a Gemini API key:**
   - Go to [Google AI Studio](https://makersuite.google.com/app/apikey)
   - Create an API key
   - Add it to `.env.local`

5. **Run the development server:**

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to see the app.

### Encrypted message PIN

Create `MESSAGE_PIN_PEPPER` with `openssl rand -base64 32`. In Firebase App Hosting, set
the `MESSAGE_PIN_PEPPER` secret and grant the backend runtime access before deploying.
Keep the same secret across instances and deployments so enrolled PINs continue to verify.

Direct messages use standard text by default. Members can opt in from **Messages → PIN encryption**
or **Settings → Privacy → Message PIN encryption** with a four-digit PIN and a compatible WebAuthn PRF passkey.
New text is end-to-end encrypted when both participants have published message keys. Conversations with
a member who has never enabled encryption use standard text. Pre-PIN keys still work for encrypted
conversations and can be moved to PIN protection.
A correct PIN releases a server-held share. The browser needs the passkey secret as well
to decrypt the backed-up keys. The tenth consecutive wrong PIN deletes the active backup
and share and permanently disables account recovery of that key through NCSM. Recipients,
exported backups, and devices that held the old keys before migration may still have copies.
Enabling the PIN preserves the original storage format of earlier messages and image attachments.

### Voice/Video Calling (TURN)

For production-grade WebRTC reliability across carrier NATs and restrictive networks, configure a TURN provider and set:

- `WEBRTC_TURN_URLS`
- `WEBRTC_TURN_USERNAME`
- `WEBRTC_TURN_CREDENTIAL`

### Local Firebase emulators

Use the emulators to test sign-in, database writes, and uploads locally without a Firebase service account. The current Firebase CLI requires Java 21 or later. Start the emulators in one terminal:

```bash
npm run emulators
```

Start the app in another:

```bash
NEXT_PUBLIC_FIREBASE_USE_EMULATOR=true \
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
npm run dev
```

Open [http://localhost:3000/signin](http://localhost:3000/signin), select **Sign in (Auth Emulator)**, and create a test account in the popup. Gemini still needs a server-side API key.

### Demo Mode

Choose **Explore the demo** to browse sample content and try local interactions without an account. The browser remembers your choice until you exit the demo or sign in. Posting to the community, uploading shared photos, and using live AI or calls require a configured environment and an account.

## Security Model

- Client apps never connect directly to Firestore for app data.
- Authenticated database operations go through `/api/db`. The read-only `/api/events` route serves approved directory listings.
- `/api/db` verifies Firebase ID tokens with Firebase Admin SDK.
- Server operations enforce user ownership checks (e.g. user/profile/message/write operations).
- Authenticated database requests are rate-limited and use no-store responses.

## Bay Area event intake

NCSM collects organizer schedules and flyers, fills event fields with Gemini and queues drafts for one-click admin approval. See the [event intake guide](docs/event-intake.md) for source coverage, local preview commands and hosted setup.

## Deployment (Firebase App Hosting)

1. Install/login to Firebase CLI.
2. Select the correct project alias:

```bash
firebase use ncsm
```

3. Deploy Firestore/Storage rules:

```bash
firebase deploy --only firestore,storage
```

4. Deploy App Hosting (web app + API routes):

```bash
firebase deploy --only apphosting
```

## Project Structure

```
src/
├── app/                    # Next.js App Router pages
│   ├── page.tsx           # Home feed
│   ├── garage/            # Car showcase
│   ├── events/            # Car events
│   ├── profile/           # User profile
│   ├── ai-assistant/      # Gemini AI chat
│   ├── signin/            # Authentication
│   └── api/               # Server API routes (gemini, db, seed)
├── components/
│   ├── layout/            # Navbar, Sidebar, MobileNav
│   ├── feed/              # Post cards, create post
│   ├── garage/            # Car cards
│   └── events/            # Event cards
├── contexts/              # Auth and Theme providers
├── lib/                   # Firebase client/admin, API adapters, mock data
└── types/                 # TypeScript interfaces
```

## License

MIT
