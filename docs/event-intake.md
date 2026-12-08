# California event intake

The importer checks organizer calendars, venue pages, flyers and connected social accounts. A signed-in member can also open **Events → Share a meet**, choose or paste a screenshot, and tap **Send to NCSM**. The screenshot alone is enough. NCSM uses its existing Gemini service to fill the title, organizer, venue, local date and time, category and description.

The daily publisher posts ready imports from the active region to `/events` at 15:17 UTC, with matching reports credited on one listing. Members can RSVP and show cars from their garage. An event admin can also publish a ready draft early through **Events → Review submissions**. Community submissions go through admin review. Member-uploaded screenshots stay in the admin inbox.

## What gets collected

| Source | How it reaches the inbox |
| --- | --- |
| [Ryvve](https://www.ryvve.app/events-feed#terms) | Read the California feeds for this weekend and next weekend, retain listings from the active region, and include Ryvve’s credit and event links. Check supported publisher flyers against the listed city and date. |
| [Golden Gate BMW](https://www.ggcbmwcca.org/events/), [Golden Gate Porsche Club](https://www.pca-ggr.org/social/) and [Silicon Valley Motor Club](https://www.siliconvalleymotorclub.com/calendar) | Read the organizers’ calendars and expand announced recurring dates over the next 180 days. |
| [Cars & Coffee Peninsula](https://breakerscaferedwoodcity.com/events.html) | Read the dates and hours printed by the host venue in Redwood City. |
| [NorCal Car Culture](https://norcalcarculture.com/) | Read the published monthly calendars in one WordPress request per scan. Import the printed dates in Pacific time and credit the source month. Conflicting dates or flyer addresses stay under **Awaiting details**. |
| [San Jose Classic Chevy Club](https://www.sjclassicchevy.com/calendar) | Follow the club’s labeled PDF flyer links, render the first page and send the image through the same parser. |
| Public Instagram and Facebook announcements | Read organizer-published Instagram galleries, and follow original social announcements linked by local clubs and entries in the active region in the weekend feed. Fetch the original post preview and flyer where available. The daily reader starts with eight Instagram accounts and four Facebook Pages, then rotates additional public organizer accounts into the scans. |
| [Bay Area Car Meets](https://gram.social/dave.carmeets) | Subscribe to the publisher’s public Pixelfed feed. Its posts include local organizers’ flyers, captions and publication dates. Each listing credits the source where NCSM found it. |
| Community flyers | Accept a screenshot of an announcement members saw elsewhere. A bare social link outside the connected sources stays in the inbox until a screenshot, caption or matching connected post supplies the details. |

The Bay Area setting covers nine counties. The California setting covers the whole state. NCSM leaves an undisclosed meetup address blank. An unreadable date, a conflicting flyer or a missing city stays under **Awaiting details**. Source edits return to review, explicit cancellations disable RSVPs, and past or invite-only flyers are excluded. Reports with the same start instant and confirmed physical venue share an event, its source links and its RSVP list. Date-only reports also need a matching title. Previous event links open the combined listing. [Bay Area geography](https://census.bayareametro.gov/cities-counties)

## Run locally

Use Node 22 and install dependencies with `npm ci`. Preview the feeds with `npm run events:sync`. Narrow a preview to one source with `npm run events:sync -- --source cars-coffee-peninsula`.

To check existing imported events for duplicates, set `GOOGLE_CLOUD_PROJECT` and run `npx tsx scripts/events/reconcile-occurrences.ts`. Adding `--write` indexes the existing events and combines matching listings under their oldest public link. Running the preview again shows any remaining duplicate groups.

Start the existing Firebase emulators with `npm run emulators`. To populate the local review queue, run the following in a second shell with the app’s server-side `GEMINI_API_KEY` available.

```sh
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_ADMIN_PROJECT_ID=ncsm-dev \
  npm run events:sync -- --write
```

When running the worker outside GitHub, the PDF reader uses macOS `sips` or Linux `pdftoppm` from `poppler-utils`. Each write run records source outcomes, new drafts, unchanged occurrences, withdrawals and parser retries in `eventSyncRuns`. Counts describe source records and can include two reports of the same meet. Failed sources are retried on the next run. Each run also recovers up to 100 due parser jobs.

## Activate the hosted pilot

1. Release the app and the indexes in `firestore.indexes.json` to the intended Firebase project. The web app uses its existing App Hosting `GEMINI_API_KEY` secret. Approvals and original uploads require a Firebase ID token with the `eventAdmin` or `admin` custom claim.
2. Put the **Import car events** workflow on the repository’s default branch. Configure GitHub Actions variables `EVENT_SYNC_PROJECT` (Firebase project ID), `EVENT_SYNC_PROVIDER` (full workload identity provider resource) and `EVENT_SYNC_ACCOUNT` (service account email). Allow the repository’s workflow to impersonate that account. It needs Firestore read/write access and Secret Manager access to the project’s existing `GEMINI_API_KEY` secret. [Google’s GitHub authentication setup](https://github.com/google-github-actions/auth), [Secret Manager action](https://github.com/google-github-actions/get-secretmanager-secrets)
3. Public flyer feeds, organizer galleries and social link discovery run automatically. Configure the account reader below for organizers who post solely on Instagram or Facebook.
4. Cloud Scheduler job `ncsm-event-import` in `us-central1` starts the Cloud Build in `scripts/events/cloud-build.json` every three hours at minute 17 UTC. It checks out the current main branch and reads `GEMINI_API_KEY` and `EVENT_SOCIAL_APIFY_TOKEN` from the production project’s Secret Manager. Daily publication is due at 15:17 UTC. A later run catches up if the morning job missed its slot. To publish immediately, run **Actions → Import car events → Run workflow** with **Publish ready imported events after the scan** enabled. The worker records the build ID and publication totals in `eventSyncRuns`, and successful daily publication in `eventPublicationDays`.

The event detail page opens the full-size image. NCSM serves published public-feed flyers and credited organizer photos. When a source supplies no usable image, NCSM renders a labeled event cover with the title, city and date. A full-resolution flyer linked to the same Facebook event can supply show hours the preview omitted. Registration and setup times stay separate from show hours.

For a new event admin, run this once from a trusted shell with Firebase Admin credentials for the selected project. Use the administrator’s existing Firebase Auth UID. Refresh the sign-in session afterward to pick up the claim.

```sh
EVENT_ADMIN_UID='replace-with-uid' GOOGLE_CLOUD_PROJECT='replace-with-project' node --input-type=module <<'NODE'
import { applicationDefault, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
initializeApp({ projectId: process.env.GOOGLE_CLOUD_PROJECT, credential: applicationDefault() })
const auth = getAuth()
const user = await auth.getUser(process.env.EVENT_ADMIN_UID)
await auth.setCustomUserClaims(user.uid, { ...user.customClaims, eventAdmin: true })
NODE
```

### Connect social sources

The Bay Area pilot can monitor other organizers without an NCSM Facebook Page. The three-hour worker reads the [Bay Area Car Meets Atom feed](https://gram.social/users/dave.carmeets.atom), the [SpeedSF](https://www.speedsf.com/) and [Silicon Valley Motor Club](https://www.siliconvalleymotorclub.com/) Instagram galleries, and public announcement links from the weekend feed and [Cruisin’ North](https://cruisinnorth.com/). It uses [Microlink previews](https://microlink.io/docs/api/getting-started/overview) for individual public permalinks, up to four due links per run. The worker records unavailable links and retries transient failures. The daily publication run picks up ready imports.

Configure the repository Actions secret `EVENT_SOCIAL_APIFY_TOKEN` with resource-specific Run and List runs access to the three public readers and their default run storages. The daily provider limits are $0.05 for Instagram account posts, $0.02 for Instagram discovery and $0.07 for Facebook. Each reader reserves its inputs in Firestore before starting, so a retry can resume the same dataset. [Instagram Post Scraper](https://apify.com/apify/instagram-post-scraper), [Instagram Scraper](https://apify.com/apify/instagram-scraper), [Facebook Posts Scraper](https://apify.com/apify/facebook-posts-scraper)

The importer follows host credits, public account tags, coauthors and repost sources on confirmed event announcements in the active region. The flyer parser also reads organizer handles printed in the image. A photo tag or ordinary mention needs evidence from two different events and publishers. The worker also checks social profiles linked by known local clubs. Profiles retain a source link in `eventOrganizerAccounts`. Unconfirmed or out-of-area events do not establish local organizers.

Instagram discovery checks two rotating regional hashtags and up to two additional credited accounts per day. The account readers reserve up to four additional Instagram profiles and two additional Facebook Pages. They rotate candidates based on past checks and reserve room for accounts already seen posting local events. Evidence ages out after 60 days.

Each daily `eventSocialRuns` record stores the requested accounts and a separate outcome per account. If Facebook identifies a requested Page as unavailable, the importer records the attempt and continues processing the other Pages. Discovered Pages become eligible for another attempt after seven days. An empty result, older posts, a provider error and a missing response each have their own status.

Once all three primary readers have finished, the worker checks their receipts against the provider's billable counts and prices. The initial charge can lag behind the results. A supplementary Facebook scan can check two previously unscanned accounts with the confirmed remainder of the same $0.14 daily budget.

When two pending posts from the same organizer agree on title, start time and street address but give different cities, the worker checks both addresses. If both resolve to the same street position and municipality, the approval queue groups the reports and retains both original posts. [U.S. Census Geocoder](https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html)

The following Meta Graph options are additional sources for accounts that authorize the app.

For NCSM’s own linked accounts, authorize the NCSM Facebook Page using the project’s Meta app and save the long-lived Facebook user token as the GitHub Actions secret `EVENT_META_USER_TOKEN`. The worker retrieves that Page’s access token and linked professional Instagram account automatically. If several Pages were authorized, set the repository variable `EVENT_META_PAGE_ID` to the intended Page’s numeric ID. Reading NCSM’s own posts requires `pages_show_list`, `pages_read_engagement` and `instagram_basic`. To fetch flyers from other professional organizers, also grant `instagram_manage_insights` on the Facebook user token. The importer uses that permission to read their public media. Meta lists additional requirements when the Page role comes from Business Manager. [Meta’s setup guide](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/get-started), [Business Discovery permissions](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/business_discovery)

For public professional Instagram accounts, configure `EVENT_IG_DISCOVERY_USER_ID` as a GitHub Actions variable and `EVENT_IG_DISCOVERY_TOKEN` as a secret. Use the Instagram professional account ID and an authorized Facebook Login token for Business Discovery. The eight initial handles are in `scripts/events/meta.ts`, including Cars & Coffee Peninsula, South Bay Visions and Dave Car Meets. The Meta app needs the access level and permissions for its chosen product and audience. A handle that Meta cannot read appears as a source failure for that organizer. [Instagram Business Discovery](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/business-discovery)

For additional discovery through an approved Meta connection, set `EVENT_IG_HASHTAG_SEARCH=true` after Meta approves Instagram Public Content Access and the required permission. Each run checks public posts from the past 24 hours under six terms including `#bayareacarmeets`, `#sanjosecarmeets` and `#bayarealowriders`. Set `EVENT_IG_TAGGED_MEDIA=true` when the same account has the tagged-media permissions. A host can then tag NCSM directly in the flyer photo when posting. The worker reads the image through Meta and prepares the draft without a website submission. [Hashtag search and access requirements](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/hashtag-search), [Tagged media permissions](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/tags)

For accounts that authorize NCSM directly, store the JSON array below as the `EVENT_META_ACCOUNTS` GitHub Actions secret. Use an Instagram Login token for a professional Instagram account or a Facebook Page access token with access to that Page’s posts. The worker reads their last 30 days of posts. Renew the tokens when they expire. A member can share a screenshot when a public event announcement appears only in a private group, a Story or an unmonitored account. [Instagram professional account setup](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started), [Facebook Page posts](https://developers.facebook.com/docs/graph-api/reference/page/posts/)

```json
[
  { "platform": "instagram", "id": "123456789", "name": "Organizer name", "token": "authorized-token" },
  { "platform": "facebook", "id": "987654321", "name": "Club page", "token": "page-token" }
]
```

## Grow beyond the pilot

Use `npm run events:sync -- --region california` to preview statewide coverage, then `--region west-coast` to include Oregon and Washington. Set `scripts/events/active-region.json` for the scheduled worker and `NCSM_EVENT_REGION` in both GitHub Actions and App Hosting when widening the live directory. California also checks Sacramento Valley and Los Angeles club calendars, regional hashtags, and organizer links from sites including South OC Cars and Coffee and Cars and Coffee LA. The default is `bay-area`. Add club feeds in `scripts/events/clubs.json` and Instagram organizers in `scripts/events/meta.ts`.

For a coverage check, compare approved distinct events for a weekend with the public announcements from a sample of local organizers. Track which organizers and counties are represented, which events surfaced only through a flyer, which sources failed and which drafts are still waiting on details. Feed volume alone cannot establish how many independent meets the directory missed.
