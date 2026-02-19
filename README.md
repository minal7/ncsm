# NCSM - National Car Social Media

A modern car enthusiast social media platform built with Next.js, Firebase, and Google Gemini AI.

## Features

- **Social Feed** - Share posts about your cars, mods, and automotive adventures
- **Garage** - Browse and showcase community cars with detailed specs and modifications
- **Car Events** - Discover nearby car meets, shows, track days, and cruises
- **AI Assistant** - Chat with a Gemini-powered car expert for advice and identification
- **Google Auth** - Sign in securely with your Google account
- **Dark/Light Mode** - Beautiful UI that adapts to your preference
- **Fully Responsive** - Works great on mobile, tablet, and desktop

## Tech Stack

- **Framework**: [Next.js 16](https://nextjs.org/) (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS v4
- **Auth**: Firebase Authentication (Google Sign-In)
- **Database**: Firebase Firestore
- **Storage**: Firebase Storage
- **AI**: Google Gemini 1.5 Flash
- **Icons**: Lucide React
- **Animations**: Framer Motion + CSS
- **Deployment**: Vercel

## Getting Started

### Prerequisites

- Node.js 18+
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

2. **Set up environment variables:**

```bash
cp .env.local.example .env.local
```

Edit `.env.local` with your credentials:

```env
# Firebase Configuration
NEXT_PUBLIC_FIREBASE_API_KEY=your_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your_project_id
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
NEXT_PUBLIC_FIREBASE_APP_ID=your_app_id

# Google Gemini API (server-side only)
GEMINI_API_KEY=your_gemini_key
# Optional preferred Gemini model (fallbacks are built in)
GEMINI_MODEL=gemini-3.0-flash

# WebRTC (recommended for reliable calls in production)
NEXT_PUBLIC_WEBRTC_STUN_URLS=stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302
NEXT_PUBLIC_WEBRTC_TURN_URLS=turn:global.turn.provider.com:3478?transport=udp,turn:global.turn.provider.com:3478?transport=tcp
NEXT_PUBLIC_WEBRTC_TURN_USERNAME=your_turn_username
NEXT_PUBLIC_WEBRTC_TURN_CREDENTIAL=your_turn_password
```

3. **Set up Firebase:**
   - Go to [Firebase Console](https://console.firebase.google.com/)
   - Create a new project
   - Enable Authentication > Google Sign-In
   - Create a Firestore database
   - Enable Storage
   - Copy your config to `.env.local`

4. **Get a Gemini API key:**
   - Go to [Google AI Studio](https://makersuite.google.com/app/apikey)
   - Create an API key
   - Add it to `.env.local`

5. **Run the development server:**

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to see the app.

### Voice/Video Calling (TURN)

For production-grade WebRTC reliability across carrier NATs and restrictive networks, configure a TURN provider and set:

- `NEXT_PUBLIC_WEBRTC_TURN_URLS`
- `NEXT_PUBLIC_WEBRTC_TURN_USERNAME`
- `NEXT_PUBLIC_WEBRTC_TURN_CREDENTIAL`

### Demo Mode

The app includes a Demo Mode that works without Firebase configuration, using mock data to showcase all features. Click "Demo" in the navbar to try it out.

## Deployment (Vercel)

1. Push your code to GitHub
2. Go to [Vercel](https://vercel.com/) and import your repository
3. Add your environment variables in the Vercel dashboard
4. Deploy!

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new)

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
│   └── api/gemini/        # AI API route
├── components/
│   ├── layout/            # Navbar, Sidebar, MobileNav
│   ├── feed/              # Post cards, create post
│   ├── garage/            # Car cards
│   └── events/            # Event cards
├── contexts/              # Auth and Theme providers
├── lib/                   # Firebase, Gemini, mock data
└── types/                 # TypeScript interfaces
```

## License

MIT
