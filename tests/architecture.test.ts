import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { elementId, problems, REQUIRED } from "../scripts/check-architecture.mjs";

const said = { gives: "What it gives.", contract: "@acme/thing ^1.0.0", adopt: "packages/thing/ADOPT.md" };
const model = (thing: { tags?: string[]; metadata?: Record<string, string | string[]> }) => ({
  elements: {
    blocks: { id: "blocks", tags: [], metadata: {} },
    "blocks.thing": { id: "blocks.thing", ...thing },
  },
});

describe("check-architecture", () => {
  it("passes a block that says what it gives, its contract and how to take it into use", () => {
    expect(problems(model({ tags: ["block"], metadata: said }))).toEqual([]);
  });

  it.each(REQUIRED)("refuses a block without %s, naming the element and what is missing", (key) => {
    const metadata = Object.fromEntries(Object.entries(said).filter(([k]) => k !== key));
    expect(problems(model({ tags: ["block"], metadata }))).toEqual([
      `blocks/thing is tagged #block and is missing ${key}`,
    ]);
  });

  it("refuses a field left blank, and names every one that is missing", () => {
    expect(problems(model({ tags: ["block"], metadata: { gives: "  " } }))).toEqual([
      "blocks/thing is tagged #block and is missing gives, contract, adopt",
    ]);
    expect(problems(model({ tags: ["block"] }))).toHaveLength(1);
  });

  it("takes the first of a key written twice", () => {
    expect(problems(model({ tags: ["block"], metadata: { ...said, adopt: ["ADOPT.md", ""] } }))).toEqual([]);
    expect(problems(model({ tags: ["block"], metadata: { ...said, adopt: ["", "ADOPT.md"] } }))).toHaveLength(1);
  });

  it("leaves an element that is not a block, and a stub, alone", () => {
    expect(problems(model({}))).toEqual([]);
    expect(problems(model({ tags: ["block", "stub"] }))).toEqual([]);
  });

  it("refuses a model without the product's own element", () => {
    expect(problems({ elements: {} })).toEqual(["the model has no element named blocks, the product's own"]);
    expect(problems({})).toHaveLength(1);
  });

  it("names an element as the map does", () => {
    expect(elementId("blocks")).toBe("blocks");
    expect(elementId("blocks.mcp-connector")).toBe("blocks/mcp-connector");
    expect(elementId("someone")).toBe("blocks/someone");
  });

  it("exits 1 with the reason for an incomplete model, and 0 for a complete one", () => {
    const dir = mkdtempSync(join(tmpdir(), "architecture-"));
    try {
      const run = (metadata: Record<string, string>) => {
        const file = join(dir, "model.json");
        writeFileSync(file, JSON.stringify(model({ tags: ["block"], metadata })));
        return spawnSync(process.execPath, [join(import.meta.dirname, "..", "scripts", "check-architecture.mjs"), file], {
          encoding: "utf8",
        });
      };
      const refused = run({ gives: said.gives, contract: said.contract });
      expect(refused.status).toBe(1);
      expect(refused.stdout).toContain("::error::blocks/thing is tagged #block and is missing adopt");
      expect(run(said).status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
