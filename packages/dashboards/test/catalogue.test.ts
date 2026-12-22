import { describe, expect, it } from "vitest";
import { defineCatalogue } from "../src/index.js";
import { ledger, tags, type Loose } from "./fixtures.js";

const base = () => ({ ...tags() });
const make = (change: (q: Loose) => void) => {
  const q = base() as Loose;
  change(q);
  return () => defineCatalogue([q]);
};

describe("defineCatalogue", () => {
  it("holds the queries it is given, by name, and no function of anyone else's", () => {
    const catalogue = defineCatalogue([ledger(), tags()]);
    expect(catalogue.queries.map((q) => q.name)).toEqual(["ledger.by_period", "tags.count"]);
    expect(catalogue.get("tags.count")?.title).toBe("Tags");
    expect(catalogue.get("nope")).toBeUndefined();
    expect(Object.isFrozen(catalogue)).toBe(true);
  });

  it.each(["Tags", "1tags", "tags-count", "tags count", "", "_tags", "tags/count"])("throws, naming the query, for the name %j", (name) => {
    expect(make((q) => (q.name = name))).toThrow(JSON.stringify(name));
  });

  it("throws, naming the query, for a name given twice", () => {
    expect(() => defineCatalogue([tags(), tags()])).toThrow(/"tags\.count" is given twice/);
  });

  it("throws, naming the query and the column, for a column without a type", () => {
    expect(make((q) => delete q.columns[1].type)).toThrow(/column "n" of the query "tags\.count" has no type/);
    expect(make((q) => (q.columns[1].type = "money"))).toThrow(/"n".*"tags\.count"/);
  });

  it("throws for a column without a key or a title, or given twice", () => {
    expect(make((q) => delete q.columns[0].key)).toThrow(/no key/);
    expect(make((q) => delete q.columns[0].title)).toThrow(/no title/);
    expect(make((q) => (q.columns[1].key = "tag"))).toThrow(/"tag" twice/);
  });

  it("throws for a query with no title, no description or no column, or a kind that is not one of the eight", () => {
    expect(make((q) => (q.title = ""))).toThrow(/no title/);
    expect(make((q) => delete q.description)).toThrow(/no description/);
    expect(make((q) => (q.columns = []))).toThrow(/no column/);
    expect(make((q) => (q.kinds = ["pie"]))).toThrow(/kind/);
  });

  describe("a parameters schema that is not an object of scalar properties", () => {
    it.each([
      ["not an object", "x"],
      ["not of type object", { type: "array" }],
      ["with an object property", { type: "object", properties: { a: { type: "object" } } }],
      ["with an array property", { type: "object", properties: { a: { type: "array", items: { type: "string" } } } }],
      ["with a reference", { type: "object", properties: { a: { $ref: "#/x" } } }],
      ["with a branch", { type: "object", properties: { a: { oneOf: [{ type: "string" }] } } }],
      ["with an enumeration of objects", { type: "object", properties: { a: { enum: [{}] } } }],
      ["allowing additional properties", { type: "object", properties: {}, additionalProperties: true }],
      ["requiring what it does not name", { type: "object", properties: {}, required: ["a"] }],
      ["with a property that says nothing", { type: "object", properties: { a: {} } }],
      ["with a pattern that does not compile", { type: "object", properties: { a: { type: "string", pattern: "(" } } }],
    ])("%s", (_name, params) => {
      expect(make((q) => (q.params = params))).toThrow(/"tags\.count" cannot be offered/);
    });

    it("accepts scalars, enumerations and their bounds", () => {
      expect(
        make((q) => {
          q.params = {
            type: "object",
            properties: {
              a: { type: "string", maxLength: 10, pattern: "^[a-z]+$" },
              b: { type: "number", minimum: 0 },
              c: { type: "boolean", default: false },
              d: { enum: ["x", 1, true] },
            },
            required: ["a"],
            additionalProperties: false,
          };
        }),
      ).not.toThrow();
    });
  });
});
