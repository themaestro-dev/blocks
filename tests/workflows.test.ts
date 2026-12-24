import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

type Job = { "runs-on"?: unknown; environment?: unknown; steps?: { uses?: string; run?: string }[]; permissions?: Record<string, string> };
type Workflow = { on: unknown; permissions?: Record<string, string>; jobs: Record<string, Job> };

const dir = join(import.meta.dirname, "..", ".github", "workflows");
const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
const workflows = new Map<string, { text: string; doc: Workflow }>(
  files.map((f) => {
    const text = readFileSync(join(dir, f), "utf8");
    return [f, { text, doc: parse(text) as Workflow }];
  }),
);

describe("workflow files", () => {
  it("are there", () => {
    expect(files).toContain("checks.yml");
    expect(files).toContain("release.yml");
    expect(files).toContain("architecture.yml");
  });

  describe.each([...workflows])("%s", (_name, { text, doc }) => {
    it("runs every job on ubuntu-latest and names no self-hosted runner", () => {
      expect(text).not.toMatch(/self-hosted/i);
      for (const [job, def] of Object.entries(doc.jobs)) {
        expect(def["runs-on"], `job ${job}`).toBe("ubuntu-latest");
      }
    });

    it("pins every action to a commit", () => {
      for (const job of Object.values(doc.jobs)) {
        for (const step of job.steps ?? []) {
          if (step.uses) expect(step.uses).toMatch(/^[\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40}( #.*)?$/);
        }
      }
    });

    it("never runs on pull_request_target, so a fork's code never meets a secret", () => {
      expect(text).not.toMatch(/pull_request_target/);
    });
  });
});

describe("checks.yml", () => {
  const { doc, text } = workflows.get("checks.yml")!;

  it("runs on pull requests and on pushes to main, and on nothing that publishes", () => {
    const on = doc.on as Record<string, unknown>;
    expect(Object.keys(on).sort()).toEqual(["pull_request", "push"]);
    expect(on["push"]).toEqual({ branches: ["main"] });
  });

  it("holds the seven checks, each a job of its own", () => {
    expect(Object.keys(doc.jobs).sort()).toEqual([
      "audit",
      "deny-list",
      "gitleaks",
      "licenses",
      "lint",
      "test",
      "typecheck",
    ]);
  });

  it("can read the repository and write nothing", () => {
    expect(doc.permissions).toEqual({ contents: "read" });
    expect(text).not.toMatch(/id-token|packages:\s*write|contents:\s*write/);
  });

  it("skips the deny list for a fork's pull request, with a notice, and fails without its secret elsewhere", () => {
    expect(text).toMatch(/head\.repo\.fork/);
    expect(text).toMatch(/::notice::/);
    expect(text).toMatch(/TENANT_DENY_LIST/);
  });

  it("never publishes", () => {
    expect(text).not.toMatch(/npm publish|NPM_TOKEN/);
  });
});

describe("architecture.yml", () => {
  const { doc, text } = workflows.get("architecture.yml")!;

  it("checks the model on every pull request, whatever it changes, and on pushes to main", () => {
    const on = doc.on as Record<string, unknown>;
    expect(Object.keys(on).sort()).toEqual(["pull_request", "push"]);
    expect(on["pull_request"]).toBeNull();
    expect(on["push"]).toEqual({ branches: ["main"] });
  });

  it("validates the model and then checks its blocks, holding no secret and writing nothing", () => {
    const runs = (doc.jobs["architecture"]!.steps ?? []).map((s) => s.run ?? "");
    const at = (needle: RegExp) => runs.findIndex((r) => needle.test(r));
    expect(at(/likec4@\$LIKEC4" validate --max-warnings 0 architecture/)).toBeGreaterThan(-1);
    expect(at(/validate/)).toBeLessThan(at(/export json/));
    expect(at(/export json/)).toBeLessThan(at(/check-architecture\.mjs/));
    expect(text).toMatch(/LIKEC4: \d+\.\d+\.\d+\n/);
    expect(doc.permissions).toEqual({ contents: "read" });
    expect(text).not.toMatch(/secrets\./);
  });
});

describe("release.yml", () => {
  const { doc, text } = workflows.get("release.yml")!;

  it("runs on a pushed tag <package>@<version> and on nothing else", () => {
    const on = doc.on as Record<string, { tags?: string[] }>;
    expect(Object.keys(on)).toEqual(["push"]);
    expect(on["push"]).toEqual({ tags: ["*@*.*.*"] });
  });

  it("publishes with provenance, from a token held by name", () => {
    expect(text).toMatch(/npm publish[^\n]*--provenance/);
    expect(text).toMatch(/secrets\.NPM_TOKEN/);
    const release = doc.jobs["release"]!;
    expect(release.permissions).toEqual({ contents: "read", "id-token": "write" });
  });

  it("checks the tag against the package before it builds and publishes", () => {
    const runs = (doc.jobs["release"]!.steps ?? []).map((s) => s.run ?? "");
    const at = (needle: RegExp) => runs.findIndex((r) => needle.test(r));
    expect(at(/release-tag\.mjs/)).toBeGreaterThan(-1);
    expect(at(/release-tag\.mjs/)).toBeLessThan(at(/npm run build/));
    expect(at(/npm run build/)).toBeLessThan(at(/npm publish/));
    expect(at(/npm test|vitest/)).toBeLessThan(at(/npm publish/));
  });

  it("builds every package before it tests the tagged one, whose tests may import another", () => {
    const runs = (doc.jobs["release"]!.steps ?? []).map((s) => s.run ?? "");
    const build = runs.findIndex((r) => /npm run build/.test(r));
    expect(runs[build]).toBe("npm run build");
    expect(build).toBeLessThan(runs.findIndex((r) => /npm test|vitest/.test(r)));
    expect(runs.filter((r) => /npm publish/.test(r))).toHaveLength(1);
    expect(runs.find((r) => /npm publish/.test(r))).toMatch(/npm publish -w /);
  });

  it("publishes from the environment npm, whose secret the token is, so no other branch's workflow reads it", () => {
    const release = doc.jobs["release"]!;
    expect(release.environment).toBe("npm");
    const publishing = Object.entries(doc.jobs).filter(([, job]) =>
      (job.steps ?? []).some((step) => /npm\s+publish/.test(step.run ?? "")),
    );
    expect(publishing.map(([name]) => name)).toEqual(["release"]);
    expect(publishing.every(([, job]) => job.environment === "npm")).toBe(true);
  });

  it("keeps the check that the tag is on main", () => {
    expect(text).toMatch(/merge-base --is-ancestor[^\n]*origin\/main/);
  });

  it("is the only workflow that publishes, writes an id token or reaches the secrets", () => {
    const forbidden: [string, RegExp][] = [
      ["a publish", /\b(npm|yarn|pnpm)\s+(\S+\s+)*pub(lish)?\b/i],
      ["an id token", /id-token/],
      ["the token", /NPM_TOKEN|NODE_AUTH_TOKEN/],
      ["every permission", /write-all/],
      ["a dump of the secrets", /toJSON\s*\(\s*secrets/i],
      ["an indexed secret", /secrets\s*\[/],
      ["inherited secrets", /secrets:\s*inherit/],
    ];
    for (const [name, { text: other }] of workflows) {
      if (name === "release.yml") continue;
      for (const [what, pattern] of forbidden) {
        expect(other, `${name} holds ${what}`).not.toMatch(pattern);
      }
    }
  });

  it("is refused any other workflow that holds one of those, as the check itself would", () => {
    const sample = "run: npm   publish -w x\nrun: npm pub\npermissions: write-all\n${{ toJSON(secrets) }}\n${{ secrets['A'] }}";
    for (const pattern of [/\b(npm|yarn|pnpm)\s+(\S+\s+)*pub(lish)?\b/i, /write-all/, /toJSON\s*\(\s*secrets/i, /secrets\s*\[/]) {
      expect(sample).toMatch(pattern);
    }
  });
});
