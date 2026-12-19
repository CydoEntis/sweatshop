// Usage: node scripts/set-version.mjs <version>
// Writes one version into the three places that carry it: package.json, the Tauri config (what
// the updater compares) and Cargo.toml.
import { readFileSync, writeFileSync } from "node:fs";

const version = process.argv[2];
// Semver, with an optional numeric-dotted pre-release such as 0.2.1-nightly.202612190900.
if (!version || !/^\d+\.\d+\.\d+(-[0-9A-Za-z]+(\.[0-9A-Za-z]+)*)?$/.test(version)) {
  console.error(`not a version: ${version ?? "(none)"}`);
  process.exit(1);
}

const json = (path, edit) => {
  const data = JSON.parse(readFileSync(path, "utf8"));
  edit(data);
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
};
json("package.json", (d) => (d.version = version));
json("src-tauri/tauri.conf.json", (d) => (d.version = version));

const cargo = "src-tauri/Cargo.toml";
const toml = readFileSync(cargo, "utf8");
const next = toml.replace(/^(\[package\][^[]*?\nversion = )"[^"]*"/m, `$1"${version}"`);
if (next === toml && !toml.includes(`version = "${version}"`)) {
  console.error(`couldn't find the package version in ${cargo}`);
  process.exit(1);
}
writeFileSync(cargo, next);
console.log(`version ${version}`);
