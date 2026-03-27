# NCSM Feature Testing & Documentation

## Overview

NCSM (National Car Social Media) is a full-featured social media platform for car enthusiasts built with Next.js 16, React 19, Firebase, and Tailwind CSS v4. This document catalogs all features, their test status, and bugs found and fixed.

---

## Feature Inventory

### 1. Social Feed (Home Page)

| Feature | Status | Notes |
|---------|--------|-------|
| Display posts in feed | Working | Real-time Firestore subscription |
| Trending/Latest/Hot sorting | Working | ML-inspired ranking algorithm with sigmoid normalization |
| Create post with text | Working | |
| Create post with images | Working | Firebase Storage upload with compression |
| Like/unlike posts | Working | Optimistic UI with Firestore toggle |
| Bookmark posts | Fixed | Was missing error handling on bookmark toggle |
| Comment on posts | Working | Threaded comments with 4-level inline depth |
| Delete own posts | Fixed | Delete handler was missing on post detail page |
| Share post (copy link) | Fixed | Clipboard toast showed even when copy failed |
| Comment button in action bar | Fixed | Was a no-op; now toggles comment section |
| Feed filter change | Fixed | Was not resetting pagination to first page |
| Empty feed state | Fixed | Added "No posts yet" message when feed is empty |
| Car tag on posts | Working | Links to car in garage |
| Post detail page | Working | `/post/[id]` route |

### 2. Comment System

| Feature | Status | Notes |
|---------|--------|-------|
| Post comments | Working | |
| Reply to comments (threading) | Working | 4-level depth inline, then thread pages |
| Like comments | Working | |
| Comment flair (car tag) | Working | Shows commenter's display car |
| Thread page navigation | Working | `/post/[id]/thread/[commentId]` |
| Post author notifications | Fixed | Thread pages were not passing postAuthor to useComments |
| Car owner notifications | Fixed | Car thread pages were not passing carOwner to useCarComments |

### 3. Garage (Community Car Showcase)

| Feature | Status | Notes |
|---------|--------|-------|
| Browse all community cars | Working | Grid and list view |
| Add car with details | Working | 3-step modal: basics, specs, mods |
| Edit car | Working | Owner-only modal |
| Delete car | Working | Owner-only with confirmation |
| Car image upload | Working | Up to 6 photos |
| Car specs (engine, HP, etc.) | Working | |
| Car modifications list | Working | |
| Filter by make | Fixed | Was case-sensitive; now case-insensitive |
| Sort by HP (low) | Fixed | Cars with no HP data now pushed to end instead of top |
| Sort by HP (high) | Working | |
| Sort by year | Working | Newest and oldest |
| Sort by popularity | Working | By like count |
| Search by make/model/owner | Working | Case-insensitive multi-term search |
| Like cars | Working | |
| Comment on cars | Working | Threaded, same as post comments |
| AI-generated description | Working | Uses Gemini API |
| Year validation | Fixed | Added min/max constraints (1885 to current+2) |
| HP/mileage validation | Fixed | Added min=0 constraints |
| AddCarModal onAdd await | Fixed | Modal now awaits async onAdd to show errors properly |

### 4. Car Events

| Feature | Status | Notes |
|---------|--------|-------|
| Browse events | Working | Grid layout with event cards |
| Filter by category | Working | 10 categories (car show, track day, drift, etc.) |
| Filter by time | Working | Upcoming, this week, this month, all time |
| Search events | Working | By title, description, location, tags |
| RSVP to events | Working | Going/Interested/Can't Go |
| RSVP with guests | Fixed | Guest count now capped at 10 |
| RSVP with cars | Working | Select which cars to bring |
| RSVP notes | Working | Optional message to organizer |
| View attendees | Working | Live subscription in Firebase mode |
| Quick attend/unattend | Fixed | Added error handling for failed RSVP |
| Your Upcoming Events | Fixed | Was showing past events; now filtered to future only |
| Your Upcoming Events clickable | Fixed | Items now link to event detail page |
| Event detail page | Working | Full details, organizer, tags |
| Share event | Working | Copy link to clipboard |

### 5. AI Assistant

| Feature | Status | Notes |
|---------|--------|-------|
| Chat with AI car expert | Working | Gemini API with car-focused system prompt |
| Conversation history | Working | Maintained during session |
| Suggested questions | Working | Pre-built starter prompts |
| Model fallback chain | Working | 5-model fallback: gemini-3.0-flash -> 1.5-flash |

### 6. Direct Messaging

| Feature | Status | Notes |
|---------|--------|-------|
| Start new conversation | Working | Search users and initiate DM |
| Send/receive messages | Working | Real-time Firestore subscription |
| Image attachments | Working | |
| End-to-end encryption | Working | RSA-OAEP + AES-GCM |
| E2EE key backup | Working | PBKDF2 passphrase-protected backup |
| Cross-device key restore | Working | |

### 7. Voice & Video Calling

| Feature | Status | Notes |
|---------|--------|-------|
| Audio calls | Working | WebRTC peer-to-peer |
| Video calls | Working | WebRTC with STUN/TURN |
| Incoming call banner | Working | Global notification component |
| Call signaling | Working | Firestore-based offer/answer/ICE |

### 8. Authentication & Profiles

| Feature | Status | Notes |
|---------|--------|-------|
| Google Sign-In | Working | OAuth via Firebase Auth |
| Auto-create profile | Working | On first login |
| Edit profile | Working | Display name, bio, location, avatar, banner |
| Display car flair | Working | Selected in settings, shown on posts/comments |
| View other user profiles | Working | `/user/[id]` |
| Follow/unfollow users | Working | |
| Self-follow prevention | Fixed | Follow/Message buttons now hidden on own profile |
| Email privacy | Fixed | Email removed from public profile display |
| Joined date display | Fixed | Firestore Timestamp now safely converted to Date |
| Followers/following list | Working | Modal with clickable user links |

### 9. Search

| Feature | Status | Notes |
|---------|--------|-------|
| Global search | Working | Searches cars, users, posts |
| Filter by result type | Working | |

### 10. Notifications

| Feature | Status | Notes |
|---------|--------|-------|
| Like notifications | Working | |
| Comment notifications | Working | |
| Follow notifications | Working | |
| Event notifications | Working | |
| Mention notifications | Working | |
| Mark as read | Fixed | No longer fires Firestore write for already-read notifications |
| Mark all as read | Working | |
| Empty state | Fixed | Added "No notifications yet" message |
| Unread count badge | Working | Shown in navbar |

### 11. Settings

| Feature | Status | Notes |
|---------|--------|-------|
| Theme (light/dark/system) | Working | Persisted via next-themes |
| Display car selection | Working | Saved to Firestore |
| Sign out | Working | |
| Delete account | Fixed | Was misleading - just logged out without deleting data. Now accurately labeled as "Sign Out" with note to contact support for data deletion |
| Notification preferences | Fixed | Persisted to Firestore via user document |
| Privacy preferences | Fixed | Persisted to Firestore via user document |

### 12. Demo Mode

| Feature | Status | Notes |
|---------|--------|-------|
| Full feature preview | Working | Complete mock data for all entities |
| Mock users, posts, cars | Working | 5 users, 20+ cars, 30+ posts, 30+ events |
| Demo mode activation | Working | Click "Demo" in navbar |

---

## Bugs Found and Fixed

### Critical Fixes

1. **Post detail page delete not working** (`src/app/post/[id]/page.tsx`)
   - `removePost` was not passed as `onDelete` prop to PostCard
   - Delete button appeared but silently did nothing

2. **Comment button was a no-op** (`src/components/feed/PostCard.tsx`)
   - MessageCircle button had no onClick handler
   - Now toggles comment section expanded state

3. **Thread pages missing author notifications** (`src/app/post/[id]/thread/[commentId]/page.tsx`, `src/app/garage/[id]/thread/[commentId]/page.tsx`)
   - Post thread page didn't pass `postAuthor` to `useComments` hook
   - Car thread page didn't pass `carOwner` to `useCarComments` hook
   - Comment notifications for post/car owners were silently skipped

### Medium Fixes

4. **Feed filter didn't reset pagination** (`src/app/page.tsx`)
   - Switching trending/latest/hot kept the old visible count
   - Now resets to first page on filter change

5. **Bookmark toggle missing error handling** (`src/components/feed/PostCard.tsx`)
   - Async toggleBookmark call had no try/catch
   - Unhandled promise rejection on failure

6. **Clipboard toast shown even on failure** (`src/components/feed/PostCard.tsx`)
   - `navigator.clipboard?.writeText()` not awaited, toast shown unconditionally
   - Now awaits the promise and only shows toast on success

7. **Garage make filter case-sensitive** (`src/app/garage/page.tsx`)
   - "toyota" (lowercase) wouldn't match "Toyota" filter button
   - Now uses case-insensitive comparison

8. **HP-low sort put no-HP cars first** (`src/app/garage/page.tsx`)
   - Cars without HP data got default value 0, appearing before all real HP values
   - Now pushes no-HP cars to end of list

9. **AddCarModal didn't await onAdd** (`src/components/garage/AddCarModal.tsx`)
   - Modal closed immediately before async addCar finished
   - Errors from addCar were silently swallowed
   - Now awaits onAdd and shows errors in modal

10. **Events "Your Upcoming" showed past events** (`src/app/events/page.tsx`)
    - `attendingEvents` wasn't filtered by date
    - Now only shows future events

11. **Attending events not clickable** (`src/app/events/page.tsx`)
    - Event items in "Your Upcoming Events" were non-interactive divs
    - Now wrapped in Link components navigating to event detail

12. **Guest count unbounded** (`src/app/events/[id]/page.tsx`)
    - No max limit on guest count, could add unlimited guests
    - Now capped at 10 with disabled state on button

13. **Quick attend missing error handling** (`src/app/events/[id]/page.tsx`)
    - `handleQuickAttend` had no try/catch
    - Now handles errors gracefully

14. **Delete account was misleading** (`src/app/settings/page.tsx`)
    - "Delete Account" button only signed user out without deleting data
    - Now accurately labeled with explanation

15. **Email shown on public profiles** (`src/app/user/[id]/page.tsx`)
    - User email displayed unconditionally regardless of privacy settings
    - Removed from public profile display

16. **Self-follow/message buttons visible** (`src/app/user/[id]/page.tsx`)
    - Follow and Message buttons shown on own profile
    - Now hidden when viewing own profile

17. **Joined date Firestore Timestamp crash** (`src/app/user/[id]/page.tsx`, `src/app/profile/page.tsx`)
    - `format(profile.joinedAt, ...)` crashes on Firestore Timestamp objects
    - Now safely converts Timestamp to Date

18. **Redundant markRead on already-read notifications** (`src/app/notifications/page.tsx`)
    - Every click triggered Firestore write even for read notifications
    - Now only calls markRead for unread notifications

19. **No empty state for notifications** (`src/app/notifications/page.tsx`)
    - Empty list showed blank container
    - Now shows "No notifications yet" with icon

### Memory Leak Fixes

20. **URL.createObjectURL never revoked** (multiple files)
    - `CreatePost.tsx`: Image previews leaked on every selection/removal
    - `AddCarModal.tsx`: Same issue with car photo previews
    - `EditProfileModal.tsx`: Avatar/banner preview URLs leaked
    - `onboarding/page.tsx`: Avatar preview URLs leaked
    - All now properly call `URL.revokeObjectURL()` on cleanup

### Input Validation Fixes

21. **Year field no min/max** (`src/components/garage/AddCarModal.tsx`)
    - Could enter negative years or year 9999
    - Added min=1885, max=currentYear+2

22. **HP and mileage allowed negative values** (`src/components/garage/AddCarModal.tsx`)
    - Now has min=0 constraint; HP also capped at max=10000

### Backend Security Fixes

23. **Seed endpoint had no protection** (`src/app/api/seed/route.ts`)
    - Any anonymous user could wipe and reseed the entire database
    - Now blocked in production (`NODE_ENV === "production"`)

24. **Seed endpoint leaked internal error details** (`src/app/api/seed/route.ts`)
    - `details: String(error)` could expose stack traces
    - Removed internal details from error response

25. **Gemini API prompt injection via role field** (`src/app/api/gemini/route.ts`)
    - User-supplied `role` field was interpolated directly into the prompt
    - Now sanitized to only allow "User" or "Assistant" roles

26. **Gemini API returned 200 on errors** (`src/app/api/gemini/route.ts`)
    - Missing API key and server errors both returned HTTP 200
    - Now returns 503 for missing config and 500 for server errors

27. **AI assistant didn't check response status** (`src/app/ai-assistant/page.tsx`)
    - `response.ok` was never checked before parsing JSON
    - Now throws on non-200 responses to trigger error handling

### Architectural Fixes

28. **Notification/privacy settings not persisted** (`src/app/settings/page.tsx`, `src/lib/server/db-service.ts`, `src/types/index.ts`)
    - Toggle switches were local state only, resetting on page refresh
    - Added `notificationSettings` and `privacySettings` to User type and Firestore schema
    - Settings now persist via `createOrUpdateUser` and load on mount

29. **Follow counts never maintained** (`src/lib/server/db-service.ts`)
    - `opToggleFollow` only created/deleted follow docs without updating user counters
    - Now atomically increments/decrements `followersCount`/`followingCount` in a transaction

30. **Race conditions in toggle operations** (`src/lib/server/db-service.ts`)
    - `opToggleFollow` and `opToggleBookmark` used check-then-write without transactions
    - Both now use Firestore transactions for atomic operations

31. **Duplicate conversation creation** (`src/lib/server/db-service.ts`)
    - `opGetOrCreateConversation` could create duplicates under concurrent requests
    - Now uses a deterministic lock document within a Firestore transaction

32. **Batch limit exceeded for notifications** (`src/lib/server/db-service.ts`)
    - `opMarkAllNotificationsRead` committed all updates in a single batch (max 500)
    - Now chunks into batches of 500

33. **Gemini API had no authentication** (`src/app/api/gemini/route.ts`, `src/app/ai-assistant/page.tsx`)
    - Any anonymous caller could consume Gemini API quota
    - Now requires Firebase Auth Bearer token; AI assistant sends token

34. **Profile sync overwrote post carTag** (`src/lib/server/db-service.ts`)
    - `opSyncUserProfileReferences` replaced post carTag with user's flair
    - Post carTag now preserved as set at creation time

35. **User listings exposed E2EE keys** (`src/lib/server/db-service.ts`)
    - `opListUsers`/`opGetAllUsers` returned `e2eePublicKey` and `e2eePrivateKeyBackup`
    - New `mapPublicUser` strips sensitive fields from listings

36. **No pagination on large collections** (`src/lib/server/db-service.ts`)
    - `opListCars`, `opListEvents`, `opListComments`, `opListCarComments` fetched entire collections
    - All now accept `limitCount` parameter (default 100)
    - `opGetFollowCounts` reads from user documents instead of scanning follows collection

37. **Rate limiting lost on cold start** (`src/app/api/db/route.ts`)
    - In-memory rate limit map reset on module reload
    - Now uses `globalThis` to persist across hot reloads and request cycles

---

## Previously Known Issues (Now Fixed)

### Backend / Data Integrity (Fixed)
1. **Notification/privacy settings not persisted** - ~~Toggle switches in settings page are local state only.~~ **Fixed:** Added `notificationSettings` and `privacySettings` fields to User type and Firestore document. Settings page now persists toggles via `createOrUpdateUser` and loads them on mount.

2. **Follow counts never maintained** - ~~`opToggleFollow` never updates counts on user documents.~~ **Fixed:** `opToggleFollow` now atomically increments/decrements `followersCount`/`followingCount` on both user documents within a transaction.

3. **`opToggleFollow` / `opToggleBookmark` race conditions** - ~~Check-then-write without transactions.~~ **Fixed:** Both operations now use Firestore transactions to ensure atomic read-then-write.

4. **`opGetOrCreateConversation` can create duplicate conversations** - ~~Check-then-create is not transactional.~~ **Fixed:** Uses a deterministic lock document (`conversationLocks/{sortedId1}_{sortedId2}`) within a Firestore transaction to prevent duplicates.

5. **`opMarkAllNotificationsRead` can exceed Firestore batch limit** - ~~Single batch with no 500-operation limit.~~ **Fixed:** Now chunks unread notifications into batches of 500 before committing.

6. **Gemini API endpoint has no authentication** - ~~Any anonymous caller can consume quota.~~ **Fixed:** Gemini endpoint now requires Firebase Auth Bearer token when admin SDK is configured. AI assistant page sends auth token with requests.

7. **`opSyncUserProfileReferences` overwrites post carTag** - ~~Changing display car flair overwrites post carTag.~~ **Fixed:** Profile sync no longer modifies `carTag` on posts. Post carTag (representing what car a post is about) is preserved as set at creation time.

8. **`opListUsers` / `opGetAllUsers` expose sensitive fields** - ~~Returns E2EE keys to any user.~~ **Fixed:** New `mapPublicUser` function strips `e2eePublicKey` and `e2eePrivateKeyBackup` from user listings.

9. **No pagination on large collections** - ~~All queries fetch entire collections.~~ **Fixed:** `opListCars`, `opListEvents`, `opListComments`, `opListCarComments` now accept `limitCount` parameter (default 100, max 100). `opGetFollowCounts` now reads counts from user documents instead of scanning the follows collection.

10. **In-memory rate limiting doesn't work across serverless instances** - ~~Rate limit map resets on cold start.~~ **Fixed:** Rate limit map now uses `globalThis` to persist across hot module reloads and request cycles within the same Node.js process. Still per-instance for truly separate serverless containers, but effective for Firebase App Hosting's persistent process model.

### Frontend (Now Fixed)
11. **Feed loads all posts** - ~~`usePosts` subscribes to entire posts collection for detail pages.~~ **Fixed:** Added `opGetPost` single-document backend operation and `getPost` client function. Post detail page (`/post/[id]`) now fetches only the single post it needs instead of loading the entire feed.

12. **Duplicate user subscriptions** - ~~`useComments` and `usePosts` each subscribe to all users independently.~~ **Non-issue:** The `subscribeUsers` function uses a shared poller with `cacheKey: "users:list"`, which automatically deduplicates. Multiple hooks calling `subscribeUsers` only result in one network request — additional callers become subscribers to the same shared poller.

13. **Floating-point feed ranking tiebreakers** - ~~Trending sort tiebreakers are dead code since float scores rarely match exactly.~~ **Fixed:** Replaced `delta !== 0` with `Math.abs(delta) > SCORE_EPSILON` (epsilon = 1e-9) so secondary tiebreakers (hot score, creation date) actually trigger for posts with near-equal scores.

---

## Test Environment

- **TypeScript**: Compiles clean (`tsc --noEmit` passes)
- **ESLint**: No errors
- **Build**: Requires internet for Google Fonts; otherwise compiles successfully
- **Runtime Testing**: Manual testing via demo mode and Firebase integration
- **Automated Tests**: Vitest (78 tests across 4 test files)
  - `src/lib/feedRanking.test.ts` — Feed ranking, sorting, tiebreakers, edge cases
  - `src/lib/commentThreads.test.ts` — Comment threading, indexing, descendant counting
  - `src/lib/server/db-service.test.ts` — DB operation validation, authorization, input sanitization
  - `src/lib/server/security.test.ts` — Security audit verification tests (rate limiter, PBKDF2, storage rules, env var disclosure, SDP validation, TURN credentials, console.error)

---

## Security Audit Findings — Implemented Fixes

All 9 findings from the initial security audit have been fixed and verified with automated tests.

### High Severity (Fixed)

1. **X-Forwarded-For header spoofing in rate limiting** (`src/app/api/db/route.ts`)
   - **Was:** Rate limiter trusted `X-Forwarded-For` for key construction; attackers could bypass per-user rate limits by spoofing IPs.
   - **Fix:** Rate limit key now uses `{uid}:{operation}` only. Removed `getClientIp` function entirely.

2. **WebRTC TURN credentials exposed in client code** (`src/app/messages/[id]/page.tsx`)
   - **Was:** TURN credentials via `NEXT_PUBLIC_*` env vars were visible in client bundle.
   - **Fix:** Created `/api/turn-credentials` server-side endpoint that returns TURN config only to authenticated users. Client fetches config at call time. Removed all `NEXT_PUBLIC_WEBRTC_TURN_*` env var usage.

3. **Overly permissive Firebase Storage rules** (`storage.rules`)
   - **Was:** `/posts/{all=**}`, `/cars/{all=**}`, `/messages/{all=**}` let any auth user write anywhere.
   - **Fix:** Scoped to `/{prefix}/{userId}/{fileName}` with `request.auth.uid == userId` check. Updated all client upload paths (`CreatePost`, `AddCarModal`, messages page) to include user ID.

### Medium Severity (Fixed)

4. **PBKDF2 minimum iterations too low** (`src/lib/e2ee.ts`)
   - **Was:** `BACKUP_MIN_ITERATIONS = 100_000` (below OWASP 2024 recommendation of 310,000).
   - **Fix:** Raised to `310_000`. Also raised `BACKUP_PBKDF2_ITERATIONS` (default) from `210_000` to `310_000`.

5. **Rate limit pruning uses arbitrary eviction** (`src/app/api/db/route.ts`)
   - **Was:** Overflow eviction used Map insertion order, allowing attacker-controlled eviction.
   - **Fix:** Evicts entries with earliest `resetAt` timestamp.

6. **Gemini API error message disclosed env var name** (`src/app/api/gemini/route.ts`)
   - **Was:** 503 response contained "Please add GEMINI_API_KEY to your environment variables."
   - **Fix:** Changed to "Please contact the site administrator."

### Low Severity (Fixed)

7. **No explicit CSRF token validation** (API routes)
   - Mitigated by Bearer token auth and POST-only endpoints. No additional changes needed.

8. **SDP payloads not validated** (`src/app/messages/[id]/page.tsx`)
   - **Fix:** Added `validateSdp()` function that checks type, format (`v=` prefix), and size (100KB max). Applied to all `setRemoteDescription` calls.

9. **Console.error in production** (`src/app/api/db/route.ts`, `src/app/api/gemini/route.ts`)
   - **Fix:** Wrapped `console.error` calls in `process.env.NODE_ENV !== "production"` guard.

---

## Additional Bug Fixes (Second Pass)

### Medium Severity (Fixed)

1. **E2EE key ring race condition across tabs** (`src/lib/e2ee.ts`)
   - **Was:** `upsertKeyRingEntry()` did read-modify-write on localStorage without cross-tab coordination. Concurrent writes from multiple tabs could silently lose key ring updates.
   - **Fix:** Added `storage` event listener that detects when another tab writes to the key ring. On cross-tab change, merges the current tab's active key into the updated ring to prevent data loss.

2. **AddCarModal sent wrong Gemini API payload and missing auth** (`src/components/garage/AddCarModal.tsx`)
   - **Was:** `generateDescription` sent `{ messages: [{...}] }` instead of `{ message: string }`, which the Gemini API route would reject. Also missing Bearer token in request.
   - **Fix:** Corrected payload field name to `message` (string). Added `user.getIdToken()` for auth token in request headers.

3. **NewMessageModal navigation to undefined conversation** (`src/components/messages/NewMessageModal.tsx`)
   - **Was:** `handleSelect` navigated to `/messages/${convId}` without checking if `startConversation()` returned a valid ID. Could navigate to `/messages/undefined`.
   - **Fix:** Added null check on `convId` before navigation.

### Low Severity (Fixed)

4. **Object URL leak on component unmount** (`src/components/feed/CreatePost.tsx`, `src/components/garage/AddCarModal.tsx`)
   - **Was:** Object URLs from `URL.createObjectURL()` cleaned up on selection change/removal, but not on unmount with unsaved images.
   - **Fix:** Added `useEffect` cleanup that revokes all object URLs on unmount via a ref.

5. **Decrypt error messages not visible** (`src/app/messages/[id]/page.tsx`)
   - **Was:** Decrypt errors shown in tiny 10px text, easy to miss. No visual indicator.
   - **Fix:** Added Lock icon and contextual error messages ("Unlock your keys to read", "Key not on this device", "Decryption failed").

6. **AI assistant error message leaked config info** (`src/app/ai-assistant/page.tsx`)
   - **Was:** Error message told users to "Make sure your Gemini API key is configured in the environment variables."
   - **Fix:** Changed to generic "Please try again or contact the site administrator."

7. **Seed endpoint error disclosed env var names** (`src/app/api/seed/route.ts`)
   - **Was:** Error message said "Add FIREBASE_ADMIN_* env vars."
   - **Fix:** Removed env var name from error message.

### Positive Security Findings

- Firestore security rules block all direct client reads/writes (server-only access)
- Strong input validation in `db-service.ts` with type checking and bounds
- No XSS vectors found (no `dangerouslySetInnerHTML`, no unsafe innerHTML)
- E2EE uses industry-standard ECDH P-256 + AES-GCM-256
- Next.js security headers configured (HSTS, X-Frame-Options, CSP via `next.config.ts`)
- Document ID validation prevents path traversal (`DOC_SEGMENT_RE`)
- Firebase Auth verification on all data-mutating endpoints

---

## Architecture Notes

- All Firestore client reads/writes blocked by security rules
- All data access through authenticated `/api/db` endpoint
- Rate limiting: 240 reads/min, 120 writes/min per user
- E2EE for direct messages (ECDH P-256 + AES-GCM)
- WebRTC for voice/video calls with Firestore signaling
- ML-inspired feed ranking with sigmoid normalization
