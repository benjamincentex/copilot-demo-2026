// Writes public/listing-dates.json: the day each line of public/listings.js last changed, from git history.
// Run `npm run listing-dates` after committing listing edits. If it is forgotten, the sitemap simply leaves
// the date off the edited listings (the fingerprint no longer matches), so it never shows a wrong date.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { parseListingLine, slugify, fingerprint } from "../src/seo.js";

if (execFileSync("git", ["rev-parse", "--is-shallow-repository"], { encoding: "utf8" }).trim() === "true") throw new Error("Needs full git history: run git fetch --unshallow first.");
const blame = execFileSync("git", ["blame", "--line-porcelain", "HEAD", "--", "public/listings.js"], { encoding: "utf8", maxBuffer: 1e8 });
const out = {};
let time = 0;
for (const row of blame.split("\n")) {
  if (row.startsWith("author-time ")) time = Number(row.slice(12));
  if (!row.startsWith("\t")) continue;
  const line = row.slice(1), x = parseListingLine(line);
  if (x && x.n && !x.test) out[slugify(x.n)] = [new Date(time * 1000).toISOString().slice(0, 10), fingerprint(line)];
}
writeFileSync("public/listing-dates.json", "{\n" + Object.keys(out).sort().map((k) => `${JSON.stringify(k)}:${JSON.stringify(out[k])}`).join(",\n") + "\n}\n");
console.log(Object.keys(out).length, "listing dates written");
