import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Parser } from "htmlparser2";
import { readFeed, type Reader } from "./feeds";
import { prepareFlyer } from "../../src/lib/server/events/flyers";

export const flyerPages = [{
  id: "san-jose-classic-chevys", name: "San Jose Classic Chevy Club",
  page: "https://www.sjclassicchevy.com/calendar", linkText: /flyer/i,
}];

// Follow only the organizer's labeled flyer links on this vetted calendar.
export async function findFlyers(source: typeof flyerPages[number], read: Reader = readFeed) {
  const html = await read(new URL(source.page));
  const links = new Set<string>();
  let href = "", label = "";
  const parser = new Parser({
    onopentag(tag, attrs) { if (tag === "a") { href = attrs.href || ""; label = ""; } },
    ontext(value) { if (href) label += value; },
    onclosetag(tag) {
      if (tag !== "a" || !href) return;
      if (source.linkText.test(label)) {
        const url = new URL(href, source.page);
        if (url.origin === new URL(source.page).origin && /\.pdf$/i.test(url.pathname)) links.add(url.href);
      }
      href = "";
    },
  });
  parser.end(html);
  if (!links.size) throw new Error("The organizer calendar no longer links to its flyer.");
  return [...links];
}

export async function readOrganizerPdf(url: string) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(25_000) });
  if (!response.ok || !response.body) throw new Error("Could not read the organizer flyer");
  const parts = [];
  let size = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > 20_000_000) throw new Error("Organizer flyer exceeds 20 MB");
    parts.push(chunk);
  }
  const file = Buffer.concat(parts);
  if (file.toString("ascii", 0, 5) !== "%PDF-") throw new Error("Expected a PDF flyer");
  const dir = await mkdtemp(join(tmpdir(), "ncsm-flyer-"));
  try {
    const pdf = join(dir, "flyer.pdf"), jpg = join(dir, "page.jpg");
    await writeFile(pdf, file);
    const run = promisify(execFile);
    if (process.platform === "darwin") {
      await run("sips", ["-s", "format", "jpeg", "-Z", "1600", pdf, "--out", jpg], { timeout: 30_000 });
    } else {
      await run("pdftoppm", ["-f", "1", "-l", "1", "-scale-to", "1600", "-jpeg", "-singlefile", pdf, join(dir, "page")], { timeout: 30_000 });
    }
    return prepareFlyer(await readFile(jpg));
  } finally { await rm(dir, { recursive: true, force: true }); }
}
