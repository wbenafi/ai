// Run: node --test skills/convex-local/scripts/
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { sanitizeDocument, sanitizeSnapshotDir, stringifyConvexJson } from "./sanitize.mjs";

// Shape of a deployment's active schema (`_system/frontend/getSchemas`).
const field = (fieldType, optional = false) => ({ fieldType, optional });
const object = fields => ({ type: "object", value: fields });
const schema = {
  schemaValidation: true,
  tables: [
    {
      tableName: "productTypes",
      documentType: object({
        name: field({ type: "string" }),
        status: field({ type: "union", value: [{ type: "literal", value: "active" }, { type: "literal", value: "archived" }] }),
        fields: field({ type: "array", value: object({ id: field({ type: "string" }), label: field({ type: "string" }, true) }) }),
        createdAt: field({ type: "number" }),
      }),
    },
    { tableName: "stores", documentType: object({ slug: field({ type: "string" }), settings: field({ type: "record", keys: { type: "string" }, values: field({ type: "boolean" }) }) }) },
  ],
};
const productTypes = schema.tables[0].documentType;
const base = { _id: "abc", _creationTime: 1.5, name: "Textil", status: "active", fields: [{ id: "color" }], createdAt: 1795292371460 };

describe("sanitizeDocument", () => {
  it("keeps matching documents and system fields unchanged", () => {
    assert.deepEqual(sanitizeDocument(productTypes, base), { ok: true, value: base, dropped: [] });
  });

  it("drops fields another branch added, including inside arrays", () => {
    const result = sanitizeDocument(productTypes, { ...base, extra: 1, fields: [{ id: "color", primarySelection: true }] });
    assert.deepEqual(result, { ok: true, value: base, dropped: [".fields[0].primarySelection", ".extra"] });
  });

  it("skips documents missing required fields or with wrong types", () => {
    const missing = { ...base };
    delete missing.name;
    assert.deepEqual(sanitizeDocument(productTypes, missing), { ok: false, reason: ".name is required" });
    assert.equal(sanitizeDocument(productTypes, { ...base, status: "draft" }).ok, false);
  });
});

describe("stringifyConvexJson", () => {
  it("keeps integral floats as floats so import doesn't read them as int64", () => {
    assert.equal(stringifyConvexJson({ a: 1795292371460, b: 1.5, c: -0, d: [2], e: "x" }), '{"a":1795292371460.0,"b":1.5,"c":-0.0,"d":[2.0],"e":"x"}');
  });
});

describe("sanitizeSnapshotDir", () => {
  let dir;
  afterEach(() => dir && fs.rmSync(dir, { recursive: true, force: true }));

  it("fixes, skips and reports per table, leaving matching lines byte-for-byte", () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "convex-local-sanitize-"));
    const write = (file, lines) => {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), lines.join("\n") + "\n");
    };
    const untouched = '{"_id":"a","_creationTime":1.0,"name":"A","status":"active","fields":[],"createdAt":1.0}';
    write("productTypes/documents.jsonl", [
      untouched,
      '{"_id":"b","_creationTime":1.0,"name":"B","status":"active","fields":[{"id":"x","primarySelection":true}],"createdAt":2.0}',
      '{"_id":"c","_creationTime":1.0,"status":"active","fields":[],"createdAt":3.0}',
    ]);
    write("stores/documents.jsonl", ['{"_id":"s","_creationTime":1.0,"slug":"s","settings":{"a":true}}']);
    write("futureTable/documents.jsonl", ['{"_id":"f","_creationTime":1.0}']);
    write("_tables/documents.jsonl", ['{"name":"productTypes","id":1}', '{"name":"stores","id":2}', '{"name":"futureTable","id":3}']);
    write("_components/migrations/_tables/documents.jsonl", ['{"name":"migrations","id":1}']);

    const report = sanitizeSnapshotDir(dir, schema);

    assert.deepEqual(report.skippedTables, ["futureTable"]);
    assert.deepEqual(report.tables, [{ table: "productTypes", documents: 3, fixed: 1, skipped: 1, droppedFields: ["fields[].primarySelection"], firstSkipReason: ".name is required" }]);
    assert.deepEqual(fs.readFileSync(path.join(dir, "productTypes/documents.jsonl"), "utf8").split("\n"), [
      untouched,
      '{"_id":"b","_creationTime":1.0,"name":"B","status":"active","fields":[{"id":"x"}],"createdAt":2.0}',
      "",
    ]);
    assert.equal(fs.existsSync(path.join(dir, "futureTable")), false);
    assert.doesNotMatch(fs.readFileSync(path.join(dir, "_tables/documents.jsonl"), "utf8"), /futureTable/);
    assert.equal(fs.existsSync(path.join(dir, "_components/migrations/_tables/documents.jsonl")), true);
  });
});
