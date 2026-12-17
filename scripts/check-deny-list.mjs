// Refuses any name or host of a deny list in what this repository holds: the tracked files, their
// paths and, given a range, the commit messages and the author and committer of each commit.
//
// The list is a repository secret (TENANT_DENY_LIST), one entry a line. It is never printed: a hit is
// reported by place and by the entry's number, never by the entry or by the text that matched.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * @param {string | undefined} raw
 * @returns {string[]} the entries, lower-cased, without blanks and `#` comment lines
 */
export function parseDenyList(raw) {
  return (raw ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter((line) => line !== "" && !line.startsWith("#"));
}

/**
 * @param {string} text
 * @param {string[]} entries
 * @returns {{ line: number, entry: number }[]} the places a deny-list entry occurs, case-insensitively
 */
export function findHits(text, entries) {
  /** @type {{ line: number, entry: number }[]} */
  const hits = [];
  const lines = text.toLowerCase().split("\n");
  lines.forEach((line, i) => {
    entries.forEach((entry, n) => {
      if (line.includes(entry)) hits.push({ line: i + 1, entry: n + 1 });
    });
  });
  return hits;
}

/**
 * @param {string} cwd
 * @param {string[]} entries
 * @param {string | undefined} range a git revision range whose commits are read, or nothing
 * @returns {string[]} one line per hit, with no deny-list text in it
 */
export function scan(cwd, entries, range) {
  /** @type {string[]} */
  const problems = [];
  const git = (/** @type {string[]} */ args) =>
    execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 1 << 28 });

  const files = git(["ls-files", "-z"]).split("\0").filter(Boolean);
  files.forEach((file, index) => {
    // A path can hold an entry itself, so a hit never prints the path: it names the file by its number in
    // `git ls-files`, and the line.
    const place = `file number ${index + 1} of git ls-files`;
    for (const hit of findHits(file, entries)) {
      problems.push(`${place}: its path matches entry ${hit.entry}`);
    }
    const bytes = readFileSync(`${cwd}/${file}`);
    if (bytes.includes(0)) return; // binary
    for (const hit of findHits(bytes.toString("utf8"), entries)) {
      problems.push(`${place}, line ${hit.line}: matches entry ${hit.entry}`);
    }
  });

  if (range) {
    const log = git(["log", "--format=%H%x1f%an%x1f%ae%x1f%cn%x1f%ce%x1f%B%x1e", range]);
    for (const record of log.split("\x1e")) {
      const [sha, ...rest] = record.trim().split("\x1f");
      if (!sha) continue;
      for (const hit of findHits(rest.join("\n"), entries)) {
        problems.push(`commit ${sha.slice(0, 12)}: matches entry ${hit.entry}`);
      }
    }
  }
  return problems;
}

/** The range arrives as `--commits <range>`; an all-zero base (a new branch) is no range. */
function rangeFrom(/** @type {string[]} */ argv) {
  const i = argv.indexOf("--commits");
  const range = i === -1 ? undefined : argv[i + 1];
  if (range === undefined || /^0+\.\./.test(range)) return undefined;
  return range;
}

function main() {
  const entries = parseDenyList(process.env["TENANT_DENY_LIST"]);
  if (entries.length === 0) {
    console.error(
      "TENANT_DENY_LIST is empty or not set. The check fails rather than pass without its list: " +
        "an owner of the organisation sets it as a repository secret.",
    );
    process.exit(1);
  }
  const problems = scan(process.cwd(), entries, rangeFrom(process.argv.slice(2)));
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    console.error(`${problems.length} place(s) hold a name or host of the deny list.`);
    process.exit(1);
  }
  console.log(`Deny list: ${entries.length} entries, nothing found.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
