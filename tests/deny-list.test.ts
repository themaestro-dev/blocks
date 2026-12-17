import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findHits, parseDenyList, scan } from "../scripts/check-deny-list.mjs";

function repo(files: Record<string, string>, message = "A change"): string {
  const dir = mkdtempSync(join(tmpdir(), "deny-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  git("config", "user.name", "a-person");
  git("config", "user.email", "a-person@users.noreply.example");
  git("config", "commit.gpgsign", "false");
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  git("add", "-A");
  git("commit", "-q", "-m", message);
  return dir;
}

describe("parseDenyList", () => {
  it("keeps the entries, lower-cased, without blanks or comments", () => {
    expect(parseDenyList("Acme-Corp\n\n# a note\r\n acme.example \n")).toEqual(["acme-corp", "acme.example"]);
  });
  it("reads nothing as no entries", () => {
    expect(parseDenyList(undefined)).toEqual([]);
    expect(parseDenyList("\n \n")).toEqual([]);
  });
});

describe("findHits", () => {
  it("finds an entry in any case, by line and by the entry's number", () => {
    expect(findHits("one\nA visit to ACME-Corp today\n", ["nothing", "acme-corp"])).toEqual([
      { line: 2, entry: 2 },
    ]);
  });
  it("finds a host", () => {
    expect(findHits("see https://app.acme.example/x", ["acme.example"])).toEqual([{ line: 1, entry: 1 }]);
  });
});

describe("scan", () => {
  const entries = ["acme-corp", "acme.example"];

  it("passes a clean repository", () => {
    expect(scan(repo({ "a.txt": "nothing to see\n" }), entries, undefined)).toEqual([]);
  });

  it("finds an entry in a file, and never reports the entry's text", () => {
    const problems = scan(repo({ "a.txt": "ok\nthis is Acme-Corp's\n" }), entries, undefined);
    expect(problems).toEqual(["file number 1 of git ls-files, line 2: matches entry 1"]);
    expect(problems.join("\n")).not.toMatch(/acme/i);
  });

  it("finds an entry in a path, and never prints the path", () => {
    const problems = scan(repo({ "acme.example.txt": "x\n" }), entries, undefined);
    expect(problems).toEqual(["file number 1 of git ls-files: its path matches entry 2"]);
    expect(problems.join("\n")).not.toMatch(/acme/i);
  });

  it("never prints the path of a file whose path and content both match", () => {
    const problems = scan(repo({ "acme-corp.txt": "acme-corp\n" }), entries, undefined);
    expect(problems).toHaveLength(2);
    expect(problems.join("\n")).not.toMatch(/acme/i);
  });

  it("finds an entry in a commit message and in an author, in a range", () => {
    const dir = repo({ "a.txt": "x\n" }, "Work for acme-corp");
    const problems = scan(dir, entries, "HEAD~0..HEAD");
    expect(problems).toEqual([]); // an empty range reads no commit
    const all = scan(dir, entries, "HEAD");
    expect(all).toHaveLength(1);
    expect(all[0]).toMatch(/^commit [0-9a-f]{12}: matches entry 1$/);
  });

  it("skips binary files", () => {
    const dir = mkdtempSync(join(tmpdir(), "deny-"));
    execFileSync("git", ["init", "-q"], { cwd: dir });
    writeFileSync(join(dir, "b.bin"), Buffer.from([0, 1, 2, ...Buffer.from("acme-corp")]));
    execFileSync("git", ["add", "-A"], { cwd: dir });
    expect(scan(dir, entries, undefined)).toEqual([]);
  });
});
