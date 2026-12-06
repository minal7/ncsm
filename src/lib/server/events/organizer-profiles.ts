export type Platform = "instagram" | "facebook";
export type OrganizerProfile = { platform: Platform; handle: string };
export type Reference = OrganizerProfile & { role: "host" | "repost" | "collaborator" | "tag" | "author" };

const reserved = new Set("about accounts ads api business contact developer developers dialog directory events explore friends gaming groups help home inbox instagram jobs login login.php marketplace media messages notifications pages people permalink.php p photo photo.php photos plugins policies privacy reels reel reels_tab search settings share sharer sharer.php stories story.php tags terms tv videos watch www".split(" "));
export function profile(platform: Platform, value: unknown): OrganizerProfile | undefined {
  if (typeof value !== "string" || (platform !== "instagram" && platform !== "facebook")) return;
  const name = value.trim().replace(/^@/, "").toLowerCase();
  if (!(platform === "instagram" ? /^[a-z0-9_][a-z0-9._]{0,29}$/ : /^[a-z0-9][a-z0-9._-]{1,65}$/).test(name) ||
      name.includes("..") || name.endsWith(".") || (platform === "facebook" && name.endsWith(".php")) || reserved.has(name)) return;
  return { platform, handle: name };
}

// Account-qualified post URLs identify the publisher. Plain Instagram shortcodes do not.
export function linkedProfile(raw: unknown, ownerOfPost = false): OrganizerProfile | undefined {
  if (typeof raw !== "string" || !URL.canParse(raw)) return;
  const url = new URL(raw);
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.port) return;
  const host = url.hostname.replace(/^(?:www|m)\./, "");
  const platform = host === "instagram.com" ? "instagram" : host === "facebook.com" ? "facebook" : null;
  if (!platform) return;
  const parts = url.pathname.split("/").filter(Boolean);
  if (platform === "facebook" && parts.length === 1 && parts[0] === "profile.php") {
    const id = url.searchParams.get("id");
    return id && /^\d+$/.test(id) ? profile(platform, id) : undefined;
  }
  if (platform === "facebook" && parts[0] === "pages" && parts.length === 3 && /^\d+$/.test(parts[2])) return profile(platform, parts[2]);
  if (parts.length === 1 || (ownerOfPost && parts.length === 3 && ["posts", "videos", "p", "reel"].includes(parts[1]))) return profile(platform, parts[0]);
}

export function printedProfiles(value: unknown): OrganizerProfile[] {
  if (!Array.isArray(value)) return [];
  const profiles: OrganizerProfile[] = [];
  for (const item of value.slice(0, 6)) {
    if (!item || (item.platform !== "instagram" && item.platform !== "facebook")) continue;
    const found = profile(item.platform, item.handle);
    if (found) profiles.push(found);
  }
  return profiles;
}
