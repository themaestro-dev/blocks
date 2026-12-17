import { describe, expect, it } from "vitest";
import { blockName } from "../src/index.js";

describe("example", () => {
  it("names itself", () => {
    expect(blockName()).toBe("example");
  });
});
