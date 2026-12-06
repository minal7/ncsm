import { canonicalTipUrl } from "../../src/lib/server/events/tips";
import { prepareFlyer } from "../../src/lib/server/events/flyers";
import { readFeed, type Reader } from "./feeds";

type Account = { platform: "instagram" | "facebook"; id: string; name: string; token: string; username?: string; hashtag?: string; tagged?: boolean; facebookLogin?: boolean };
const bayHashtags = ["bayareacarmeets", "bayareacarmeet", "sanjosecarmeets", "norcalcarmeets", "bayareacarsandcoffee", "bayarealowriders"];

export function metaSourceId(account: Account) {
  return account.platform + "-" + (account.hashtag ? "hashtag-" + account.hashtag : account.tagged ? "tagged-" + account.id : account.username || account.id);
}

export const bayOrganizers = [
  ["cars_coffee_peninsula", "Cars & Coffee Peninsula"], ["sanjosechevys", "San Jose Classic Chevy Club"],
  ["ggcbmwcca", "BMW CCA Golden Gate Chapter"], ["pcaggr", "PCA Golden Gate Region"],
  ["sfrscca", "San Francisco Region SCCA"], ["lowridercouncil", "United Lowrider Council of San José"],
  ["southbayvisions", "South Bay Visions"], ["dave.carmeets", "Dave Car Meets"],
];

function graphVersion() {
  const version = process.env.EVENT_META_VERSION || "v27.0";
  if (!/^v\d+\.\d+$/.test(version)) throw new Error("Invalid Meta Graph API version");
  return version;
}

type AuthorizedPage = { id: string; name: string; access_token: string; instagram_business_account?: { id: string; username?: string } };

// Use the Page selected during Facebook Login. If more than one was authorized, require an explicit choice.
export async function readAuthorizedPage(token: string, selected?: string, read: Reader = readFeed): Promise<AuthorizedPage> {
  if (selected && !/^\d+$/.test(selected)) throw new Error("Invalid selected Facebook Page ID");
  const url = new URL("https://graph.facebook.com/" + graphVersion() + "/me/accounts");
  url.search = new URLSearchParams({ fields: "id,name,access_token,instagram_business_account{id,username}", limit: "100" }).toString();
  let result: AuthorizedPage | undefined;
  const cursors = new Set<string>();
  for (let page = 0; page < 100; page++) {
    const body = JSON.parse(await read(url, { Authorization: "Bearer " + token }));
    if (!Array.isArray(body.data)) throw new Error("Could not read the Facebook Pages authorized for NCSM");
    for (const account of body.data) {
      if (!/^\d+$/.test(account.id) || typeof account.name !== "string" || typeof account.access_token !== "string" || !account.access_token) continue;
      if (selected === account.id) return account;
      if (selected || result?.id === account.id) continue;
      if (result) throw new Error("Select the NCSM Facebook Page using EVENT_META_PAGE_ID");
      result = account;
    }
    if (!body.paging?.next) break;
    const after = body.paging.cursors?.after;
    if (typeof after !== "string" || !after || cursors.has(after) || page === 99) throw new Error("Could not finish reading the authorized Facebook Pages");
    cursors.add(after);
    url.searchParams.set("after", after);
  }
  if (!result) throw new Error("Authorize the NCSM Facebook Page with pages_show_list and pages_read_engagement");
  return result;
}

export async function metaAccounts(raw?: string, read: Reader = readFeed): Promise<Account[]> {
  let data: Account[] = [];
  try { if (raw) data = JSON.parse(raw); } catch { throw new Error("EVENT_META_ACCOUNTS must be a JSON array."); }
  if (!Array.isArray(data) || data.some(a => !a || !["instagram", "facebook"].includes(a.platform)
    || !/^\d+$/.test(a.id) || typeof a.name !== "string" || !a.name.trim() ||
    typeof a.token !== "string" || !a.token.trim() || (a.username && !/^[\w.]{1,30}$/.test(a.username)))) {
    throw new Error("Invalid account in EVENT_META_ACCOUNTS.");
  }
  let token = process.env.EVENT_IG_DISCOVERY_TOKEN, id = process.env.EVENT_IG_DISCOVERY_USER_ID;
  const userToken = process.env.EVENT_META_USER_TOKEN;
  if (userToken) {
    const page = await readAuthorizedPage(userToken, process.env.EVENT_META_PAGE_ID || undefined, read);
    data.push({ platform: "facebook", name: page.name, id: page.id, token: page.access_token });
    const account = page.instagram_business_account;
    if (account && /^\d+$/.test(account.id)) {
      data.push({ platform: "instagram", facebookLogin: true, id: account.id, name: account.username ? "Instagram @" + account.username : page.name, token: userToken });
      if (!token && !id) { token = userToken; id = account.id; }
    }
  }
  const hashtagSearch = process.env.EVENT_IG_HASHTAG_SEARCH === "true";
  const taggedMedia = process.env.EVENT_IG_TAGGED_MEDIA === "true";
  if (token || id || hashtagSearch || taggedMedia) {
    if (!token || !id || !/^\d+$/.test(id)) throw new Error("Set both Instagram Business Discovery credentials.");
    data.push(...bayOrganizers.map(([username, name]) => ({ platform: "instagram" as const, username, name, id, token })));
    if (hashtagSearch) data.push(...bayHashtags.map(hashtag => ({ platform: "instagram" as const, hashtag, name: "Instagram #" + hashtag, id, token })));
    if (taggedMedia) data.push({ platform: "instagram", tagged: true, name: "Tagged on Instagram", id, token });
  }
  return [...new Map(data.map(account => [metaSourceId(account), account])).values()];
}

type Media = { media_type?: string; media_url?: string; thumbnail_url?: string; media?: { image?: { src?: string } } };
type SocialPost = Media & { caption?: string; message?: string; permalink?: string; permalink_url?: string; username?: string;
  timestamp?: string | number; created_time?: string; children?: { data?: Media[] }; attachments?: { data?: (Media & { subattachments?: { data?: Media[] } })[] } };
type Page = { data: SocialPost[]; paging?: { next?: string; cursors?: { after?: string } } };

export async function readMeta(account: Account, now: Date, read: Reader = readFeed) {
  const ig = account.platform === "instagram", discovery = Boolean(account.username);
  const version = graphVersion();
  const host = ig && !account.facebookLogin && !discovery && !account.hashtag && !account.tagged ? "graph.instagram.com" : "graph.facebook.com";
  const base = "https://" + host + "/" + version + "/";
  const headers = { Authorization: "Bearer " + account.token };
  let path = account.id + (discovery ? "" : account.tagged ? "/tags" : ig ? "/media" : "/posts");
  if (account.hashtag) {
    const lookup = new URL("ig_hashtag_search", base);
    lookup.search = new URLSearchParams({ user_id: account.id, q: account.hashtag }).toString();
    const found = JSON.parse(await read(lookup, headers)).data;
    if (!Array.isArray(found)) throw new Error("Hashtag search is unavailable");
    if (!found.length) return [];
    if (!/^\d+$/.test(found[0]?.id)) throw new Error("Invalid hashtag identifier");
    path = found[0].id + "/recent_media";
  }
  const url = new URL(path, base);
  const mediaFields = "id,caption,permalink,timestamp,media_type,media_url,thumbnail_url,children{media_type,media_url,thumbnail_url}";
  const since = now.getTime() - 30 * 86400_000;
  if (!discovery) {
    const fields = account.hashtag ? "id,caption,permalink,timestamp,media_type,media_url,children{media_type,media_url}" :
      account.tagged ? mediaFields + ",username" : ig ? mediaFields : "id,message,permalink_url,created_time,attachments{media,subattachments{media}}";
    url.searchParams.set("fields", fields);
    url.searchParams.set("limit", "50");
  }
  if (!ig) url.searchParams.set("since", String(Math.floor(since / 1000)));
  if (account.hashtag) url.searchParams.set("user_id", account.id);
  const tips = [], cursors = new Set<string>(), seen = new Set<string>();
  let after = "";
  for (let page = 0; page < 100; page++) {
    if (discovery) url.searchParams.set("fields", "business_discovery.username(" + account.username + "){media.limit(25)" + (after ? ".after(" + after + ")" : "") + "{" + mediaFields + "}}");
    else if (after) url.searchParams.set("after", after);
    const response = JSON.parse(await read(url, headers));
    const body: Page = discovery ? response.business_discovery?.media : response;
    if (!Array.isArray(body?.data)) throw new Error("Account or media access unavailable");
    let allOlder = body.data.length > 0;
    const previousCount = seen.size;
    for (const post of body.data) {
      const timestamp = String((ig ? post.timestamp : post.created_time) || "");
      const published = /^\d{10}$/.test(timestamp) ? Number(timestamp) * 1000 : Date.parse(timestamp);
      if (!Number.isFinite(published) || published < since) continue;
      allOlder = false;
      const link = ig ? post.permalink : post.permalink_url;
      if (!link || seen.has(link)) continue;
      seen.add(link);
      const media = ig ? post.children?.data ?? [post] : (post.attachments?.data ?? []).flatMap(a => a.subattachments?.data ?? [a]);
      const imageUrls = media.map(m => ig ? m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url : m.media?.image?.src)
        .filter((s): s is string => Boolean(s)).slice(0, 4);
      tips.push({ url: canonicalTipUrl(link), notes: String((ig ? post.caption : post.message) || "").slice(0, 4000),
        imageUrls, postedAt: new Date(published), sourceName: account.tagged && post.username ? "Instagram @" + post.username : account.name, submittedBy: "feed:" + metaSourceId(account) });
    }
    const cursor = body.paging?.cursors?.after;
    if (!(account.tagged ? cursor : body.paging?.next) || allOlder) return tips;
    // Hashtag pagination can reuse the same after cursor while returning fresh media.
    if (!cursor || !/^[\w=+/-]+$/.test(cursor)) throw new Error("Unexpected Meta pagination cursor");
    if (cursors.has(cursor) && (!account.hashtag || previousCount === seen.size)) return tips;
    cursors.add(cursor);
    after = cursor;
  }
  throw new Error("Meta account exceeded 100 pages in 30 days");
}

// Only download media URLs supplied by Graph, and keep flyer images private in the moderation inbox.
export async function readSourceImage(raw: string, organizerHost?: string) {
  const url = new URL(raw);
  if (url.protocol !== "https:" || !(organizerHost ? url.hostname === organizerHost : /(^|\.)(fbcdn\.net|cdninstagram\.com|facebook\.com|fbsbx\.com|instagram\.com)$/.test(url.hostname))) throw new Error("Unexpected flyer media host");
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15_000) });
  if (!response.ok || !response.body) throw new Error("Flyer download failed");
  let bytes = 0;
  const chunks = [];
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    bytes += chunk.length;
    if (bytes > 8_000_000) throw new Error("Flyer exceeds 8 MB");
    chunks.push(chunk);
  }
  return prepareFlyer(Buffer.concat(chunks));
}
