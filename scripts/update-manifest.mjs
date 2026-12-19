// Usage: node scripts/update-manifest.mjs <version> <tag> <folder with the bundles> <notes file>
// Writes latest.json, the file the app's updater reads, for the bundles that were signed.
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [version, tag, dir, notesFile] = process.argv.slice(2);
const base = `https://github.com/CydoEntis/sweatshop-releases/releases/download/${tag}`;
const files = readdirSync(dir);
const signed = (suffix) => {
  const file = files.find((f) => f.endsWith(suffix));
  if (!file || !existsSync(join(dir, `${file}.sig`))) return undefined;
  return { url: `${base}/${encodeURIComponent(file)}`, signature: readFileSync(join(dir, `${file}.sig`), "utf8").trim() };
};

const platforms = {};
const add = (keys, entry) => entry && keys.forEach((k) => (platforms[k] = entry));
// A copy looks for its own kind of install first, then the plain key; the plain keys point at
// the installer kind that installs without asking for a password.
add(["windows-x86_64-nsis", "windows-x86_64"], signed("-setup.exe"));
add(["linux-x86_64-appimage", "linux-x86_64"], signed(".AppImage"));
add(["linux-x86_64-deb"], signed(".deb"));
if (!platforms["windows-x86_64"] || !platforms["linux-x86_64"]) {
  console.error(`a signed Windows or Linux update is missing: ${files.join(", ")}`);
  process.exit(1);
}
if (!platforms["linux-x86_64-deb"]) {
  // A .deb install would fall back to the AppImage entry, which it can't install: ship no .deb.
  for (const f of files.filter((f) => f.endsWith(".deb"))) rmSync(join(dir, f));
  console.log("no signed .deb, so this release has none");
}

const manifest = { version, notes: readFileSync(notesFile, "utf8").trim(), pub_date: new Date().toISOString(), platforms };
writeFileSync(join(dir, "latest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`latest.json for ${version}: ${Object.keys(platforms).join(", ")}`);
