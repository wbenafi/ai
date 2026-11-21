/**
 * Fits a Convex snapshot export to a schema before it is imported into a local
 * backend. A shared cloud dev deployment often holds fields or tables written
 * by other branches. Extra object fields are dropped; documents that still
 * don't match (missing required fields, wrong types) and tables missing from
 * the schema are skipped. Everything removed is reported.
 *
 * The schema is the JSON a Convex deployment returns for its active schema:
 * { tables: [{ tableName, documentType }], schemaValidation }.
 */
import fs from "node:fs";
import path from "node:path";

const isPlainObject = value => typeof value === "object" && value !== null && !Array.isArray(value);
const encoded = (value, key) => isPlainObject(value) && Object.keys(value).length === 1 && key in value;
const fail = (at, expected) => ({ ok: false, reason: `${at || "document"} is not ${expected}` });

function check(validator, value, at, topLevel = false) {
  const pass = () => ({ ok: true, value, dropped: [] });
  switch (validator.type) {
    case "any":
      return pass();
    case "null":
      return value === null ? pass() : fail(at, "null");
    case "string":
    case "id":
      return typeof value === "string" ? pass() : fail(at, validator.type);
    case "boolean":
      return typeof value === "boolean" ? pass() : fail(at, "a boolean");
    case "number":
      return typeof value === "number" || encoded(value, "$float") ? pass() : fail(at, "a number");
    case "bigint":
      return typeof value === "number" || typeof value === "string" || encoded(value, "$integer") ? pass() : fail(at, "an int64");
    case "bytes":
      return typeof value === "string" || encoded(value, "$bytes") ? pass() : fail(at, "bytes");
    case "literal":
      return value === validator.value ? pass() : fail(at, JSON.stringify(validator.value));
    case "array": {
      if (!Array.isArray(value)) return fail(at, "an array");
      const out = [];
      const dropped = [];
      for (const [index, item] of value.entries()) {
        const result = check(validator.value, item, `${at}[${index}]`);
        if (!result.ok) return result;
        out.push(result.value);
        dropped.push(...result.dropped);
      }
      return { ok: true, value: out, dropped };
    }
    case "record": {
      if (!isPlainObject(value) || !validator.values) return fail(at, "a record");
      const out = {};
      const dropped = [];
      for (const [key, item] of Object.entries(value)) {
        const result = check(validator.values.fieldType, item, `${at}.${key}`);
        if (!result.ok) return result;
        out[key] = result.value;
        dropped.push(...result.dropped);
      }
      return { ok: true, value: out, dropped };
    }
    case "object": {
      if (!isPlainObject(value)) return fail(at, "an object");
      const fields = validator.value;
      const out = {};
      const dropped = [];
      for (const [key, item] of Object.entries(value)) {
        const field = fields[key];
        if (!field) {
          if (topLevel && key.startsWith("_")) out[key] = item;
          else dropped.push(`${at}.${key}`);
          continue;
        }
        const result = check(field.fieldType, item, `${at}.${key}`);
        if (!result.ok) return result;
        out[key] = result.value;
        dropped.push(...result.dropped);
      }
      for (const [key, field] of Object.entries(fields)) {
        if (!field.optional && !(key in value)) return { ok: false, reason: `${at}.${key} is required` };
      }
      return { ok: true, value: out, dropped };
    }
    case "union": {
      let best;
      for (const member of validator.value) {
        const result = check(member, value, at, topLevel);
        if (result.ok && (!best || !best.ok || result.dropped.length < best.dropped.length)) best = result;
        best ??= result;
      }
      return best ?? fail(at, "any union member");
    }
    default:
      return fail(at, `a supported type (${validator.type})`);
  }
}

/** Checks one exported document against its table validator, dropping unknown fields. */
export function sanitizeDocument(documentType, document) {
  return check(documentType, document, "", true);
}

/**
 * JSON with float64 formatting kept: Convex snapshot exports write every float
 * with a decimal point (`1795292371460.0`) and read integers without one as
 * int64, so `JSON.stringify` alone would change field types on import.
 */
export function stringifyConvexJson(value) {
  if (typeof value === "number") {
    const text = Object.is(value, -0) ? "-0" : String(value);
    return Number.isInteger(value) && !/e/i.test(text) ? `${text}.0` : text;
  }
  if (Array.isArray(value)) return `[${value.map(stringifyConvexJson).join(",")}]`;
  if (isPlainObject(value)) {
    return `{${Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}:${stringifyConvexJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

const normalizePath = field => field.replace(/\[\d+\]/g, "[]").replace(/^\./, "");

/**
 * Rewrites an unzipped snapshot directory in place so every root-level table
 * matches `schema`. Component data (`_components/`) and file storage are left
 * untouched. Lines that already match are kept byte-for-byte.
 */
export function sanitizeSnapshotDir(dir, schema) {
  const tables = new Map(schema.tables.map(table => [table.tableName, table.documentType]));
  const report = { tables: [], skippedTables: [] };
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith("_")) continue;
    const documentsPath = path.join(dir, entry.name, "documents.jsonl");
    if (!fs.existsSync(documentsPath)) continue;
    const documentType = tables.get(entry.name);
    if (!documentType) {
      if (schema.schemaValidation) {
        fs.rmSync(path.join(dir, entry.name), { recursive: true });
        report.skippedTables.push(entry.name);
      }
      continue;
    }
    const table = { table: entry.name, documents: 0, fixed: 0, skipped: 0, droppedFields: [] };
    const dropped = new Set();
    const kept = [];
    for (const line of fs.readFileSync(documentsPath, "utf8").split("\n")) {
      if (!line.trim()) continue;
      table.documents++;
      const result = sanitizeDocument(documentType, JSON.parse(line));
      if (!result.ok) {
        table.skipped++;
        table.firstSkipReason ??= result.reason;
        continue;
      }
      if (result.dropped.length === 0) {
        kept.push(line);
        continue;
      }
      table.fixed++;
      result.dropped.forEach(field => dropped.add(normalizePath(field)));
      kept.push(stringifyConvexJson(result.value));
    }
    table.droppedFields = [...dropped].sort();
    if (table.fixed > 0 || table.skipped > 0) {
      fs.writeFileSync(documentsPath, kept.length > 0 ? kept.join("\n") + "\n" : "");
      report.tables.push(table);
    }
  }
  const tableList = path.join(dir, "_tables", "documents.jsonl");
  if (report.skippedTables.length > 0 && fs.existsSync(tableList)) {
    const skipped = new Set(report.skippedTables);
    const lines = fs.readFileSync(tableList, "utf8").split("\n").filter(line => line.trim() && !skipped.has(JSON.parse(line).name));
    fs.writeFileSync(tableList, lines.join("\n") + "\n");
  }
  return report;
}
