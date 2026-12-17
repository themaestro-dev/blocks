import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkRelease, namesThisRepository, parseTag } from "../scripts/release-tag.mjs";

function root(manifests: Record<string, object>): string {
  const dir = mkdtempSync(join(tmpdir(), "release-"));
  for (const [pkg, manifest] of Object.entries(manifests)) {
    mkdirSync(join(dir, "packages", pkg), { recursive: true });
    writeFileSync(join(dir, "packages", pkg, "package.json"), JSON.stringify(manifest));
  }
  return dir;
}

describe("parseTag", () => {
  it("reads <package>@<version>", () => {
    expect(parseTag("connector@1.2.3")).toEqual({ pkg: "connector", version: "1.2.3" });
    expect(parseTag("a-b@0.0.1-rc.1")).toEqual({ pkg: "a-b", version: "0.0.1-rc.1" });
  });
  it.each(["1.2.3", "@1.2.3", "connector@", "connector@1.2", "Connector@1.2.3", "../x@1.2.3", "a@b@1.2.3"])(
    "refuses %s",
    (tag) => {
      expect(() => parseTag(tag)).toThrow();
    },
  );
});

describe("checkRelease", () => {
  const manifest = {
    name: "@scope/connector",
    version: "1.2.3",
    repository: {
      type: "git",
      url: "git+https://github.com/themaestro-dev/blocks.git",
      directory: "packages/connector",
    },
  };

  it("accepts a tag whose version is the package's", () => {
    expect(checkRelease("connector@1.2.3", root({ connector: manifest }))).toEqual({
      dir: "packages/connector",
      name: "@scope/connector",
      version: "1.2.3",
      distTag: "latest",
    });
  });
  it("publishes a prerelease under next", () => {
    const pre = { ...manifest, version: "1.3.0-rc.1" };
    expect(checkRelease("connector@1.3.0-rc.1", root({ connector: pre })).distTag).toBe("next");
  });
  it("refuses a tag whose version differs from the package's", () => {
    expect(() => checkRelease("connector@1.2.4", root({ connector: manifest }))).toThrow(/says 1\.2\.3/);
  });
  it("refuses a package that does not exist", () => {
    expect(() => checkRelease("other@1.2.3", root({ connector: manifest }))).toThrow(/no package/);
  });
  it("refuses a private package", () => {
    expect(() => checkRelease("connector@1.2.3", root({ connector: { ...manifest, private: true } }))).toThrow(
      /private/,
    );
  });
  it("refuses a package with no repository, or another one", () => {
    const without: Record<string, unknown> = { ...manifest };
    delete without["repository"];
    expect(() => checkRelease("connector@1.2.3", root({ connector: without }))).toThrow(/repository/);
    const other = { ...manifest, repository: { type: "git", url: "git+https://github.com/someone/else.git" } };
    expect(() => checkRelease("connector@1.2.3", root({ connector: other }))).toThrow(/repository/);
  });
  it.each(["@scope/a\nb", "@scope/a b", "@scope/a=b", "Upper", "@/a", "a/b", "", "@scope/a\r"])(
    "refuses the name %j before anything is written to the output",
    (name) => {
      expect(() => checkRelease("connector@1.2.3", root({ connector: { ...manifest, name } }))).toThrow(/name/);
    },
  );
  it("refuses a name that is not a string", () => {
    expect(() => checkRelease("connector@1.2.3", root({ connector: { ...manifest, name: ["x"] } }))).toThrow(/name/);
  });
});

describe("namesThisRepository", () => {
  it.each([
    "git+https://github.com/themaestro-dev/blocks.git",
    "https://github.com/themaestro-dev/blocks",
    "https://github.com/Themaestro-Dev/Blocks/",
    "github:themaestro-dev/blocks",
    "git@github.com:themaestro-dev/blocks.git",
  ])("accepts %s", (url) => {
    expect(namesThisRepository(url)).toBe(true);
    expect(namesThisRepository({ type: "git", url })).toBe(true);
  });
  it.each([
    "https://github.com/themaestro-dev/blocks-fork",
    "https://github.com/other/blocks",
    "https://example.test/themaestro-dev/blocks",
    "https://github.com/themaestro-dev/blocks/extra",
    "",
  ])("refuses %s", (url) => {
    expect(namesThisRepository(url)).toBe(false);
  });
  it("refuses nothing, and a url that is not a string", () => {
    expect(namesThisRepository(undefined)).toBe(false);
    expect(namesThisRepository({ url: 3 })).toBe(false);
  });
});
