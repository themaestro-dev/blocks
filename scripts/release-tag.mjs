// Reads a release tag `<package>@<version>` and checks it against the package it names: the package is a
// directory under packages/, its package.json is not private, and its version is the tag's. Prints
// `key=value` lines, which the release workflow appends to GITHUB_OUTPUT.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?(\+[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/;
const PACKAGE = /^[a-z0-9][a-z0-9-]*$/;

/**
 * @param {string} tag
 * @returns {{ pkg: string, version: string }}
 */
export function parseTag(tag) {
  const at = tag.lastIndexOf("@");
  if (at < 1) throw new Error(`Tag "${tag}" is not <package>@<version>.`);
  const pkg = tag.slice(0, at);
  const version = tag.slice(at + 1);
  if (!PACKAGE.test(pkg)) throw new Error(`Tag "${tag}": "${pkg}" is not a package directory name.`);
  if (!SEMVER.test(version)) throw new Error(`Tag "${tag}": "${version}" is not a semantic version.`);
  return { pkg, version };
}

/**
 * @param {string} tag
 * @param {string} root the repository's root
 * @returns {{ dir: string, name: string, version: string, distTag: string }}
 */
export function checkRelease(tag, root) {
  const { pkg, version } = parseTag(tag);
  const dir = `packages/${pkg}`;
  /** @type {{ name?: string, version?: string, private?: boolean }} */
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8"));
  } catch {
    throw new Error(`Tag "${tag}": there is no package at ${dir}.`);
  }
  if (manifest.private === true) throw new Error(`Tag "${tag}": ${dir} is private and is never published.`);
  if (manifest.version !== version) {
    throw new Error(
      `Tag "${tag}": the tag says ${version} but ${dir}/package.json says ${String(manifest.version)}.`,
    );
  }
  if (!manifest.name) throw new Error(`${dir}/package.json has no name.`);
  return { dir, name: manifest.name, version, distTag: version.includes("-") ? "next" : "latest" };
}

function main() {
  const tag = process.argv[2];
  if (!tag) {
    console.error("usage: release-tag.mjs <package>@<version>");
    process.exit(2);
  }
  try {
    const release = checkRelease(tag, process.cwd());
    for (const [key, value] of Object.entries(release)) console.log(`${key}=${value}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
