/**
 * Local S3-compatible storage (works for Cloudflare R2 code too) built on the
 * maintained s3rver fork. Adds what s3rver lacks:
 *
 * - public/private buckets: unsigned reads only for buckets marked public;
 *   everything else needs a valid signature (s3rver validates it);
 * - read-through fallback: a GET/HEAD for a missing key in a bucket with a
 *   `fallbackUrl` downloads `${fallbackUrl}/${key}` once (read-only) and stores
 *   it locally, so data copied from a cloud deployment keeps its files while
 *   new uploads stay local.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const S3RVER = "@20minutes/s3rver";
const S3RVER_VERSION = "4.0.4";

/** Uses the project's copy of the s3rver fork if it has one, else installs it once into the tool cache. */
export function resolveS3rver(projectRoot) {
  try {
    const projectRequire = createRequire(path.join(projectRoot, "package.json"));
    const pkg = projectRequire("s3rver/package.json");
    if (pkg.name === S3RVER) return projectRequire.resolve("s3rver");
  } catch {
    // not installed in the project
  }
  const toolsDir = path.join(os.homedir(), ".cache", "convex-local", "tools");
  const toolsRequire = createRequire(path.join(toolsDir, "package.json"));
  try {
    return toolsRequire.resolve("s3rver");
  } catch {
    fs.mkdirSync(toolsDir, { recursive: true });
    if (!fs.existsSync(path.join(toolsDir, "package.json"))) fs.writeFileSync(path.join(toolsDir, "package.json"), '{ "private": true }\n');
    console.log(`[convex-local] Installing ${S3RVER}@${S3RVER_VERSION} into ${toolsDir}...`);
    const result = spawnSync("npm", ["install", "--no-audit", "--no-fund", "--prefix", toolsDir, `s3rver@npm:${S3RVER}@${S3RVER_VERSION}`], { stdio: "inherit" });
    if (result.status !== 0) throw new Error(`Could not install ${S3RVER}.`);
    return toolsRequire.resolve("s3rver");
  }
}

const encodeKey = key => key.split("/").map(encodeURIComponent).join("/");

/**
 * @param {{ projectRoot: string, port: number, directory: string,
 *   buckets: { name: string, public?: boolean, fallbackUrl?: string }[],
 *   corsOrigins: string[] }} options
 */
export async function runS3Server({ projectRoot, port, directory, buckets, corsOrigins }) {
  const S3rver = createRequire(import.meta.url)(resolveS3rver(projectRoot));
  fs.mkdirSync(directory, { recursive: true });
  const origins = corsOrigins.map(origin => `<AllowedOrigin>${origin}</AllowedOrigin>`).join("");
  const cors = `<CORSConfiguration><CORSRule>${origins}<AllowedMethod>PUT</AllowedMethod><AllowedMethod>GET</AllowedMethod><AllowedMethod>HEAD</AllowedMethod><AllowedHeader>*</AllowedHeader><ExposeHeader>ETag</ExposeHeader></CORSRule></CORSConfiguration>`;
  const emulator = new S3rver({ directory, silent: true, vhostBuckets: false, configureBuckets: buckets.map(bucket => ({ name: bucket.name, configs: [cors] })) });
  await emulator.configureBuckets();
  const handle = emulator.callback();
  const fillToken = randomBytes(16).toString("hex");
  const filling = new Map();

  const objectExists = (bucket, key) => fs.existsSync(path.join(directory, bucket, `${key}._S3rver_object`));

  async function fill(bucket, key) {
    const source = `${bucket.fallbackUrl.replace(/\/$/, "")}/${encodeKey(key)}`;
    const response = await fetch(source);
    if (!response.ok) return;
    const headers = { "x-convex-local-fill": fillToken, "content-type": response.headers.get("content-type") ?? "application/octet-stream" };
    const cacheControl = response.headers.get("cache-control");
    if (cacheControl) headers["cache-control"] = cacheControl;
    await fetch(`http://127.0.0.1:${port}/${bucket.name}/${encodeKey(key)}`, { method: "PUT", headers, body: Buffer.from(await response.arrayBuffer()) });
    console.log(`[${new Date().toLocaleTimeString()}] Copied ${bucket.name}/${key} from ${bucket.fallbackUrl}`);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const [, bucketName = "", ...rest] = url.pathname.split("/");
      const key = decodeURIComponent(rest.join("/"));
      const bucket = buckets.find(candidate => candidate.name === bucketName);
      const signed = Boolean(req.headers.authorization) || url.searchParams.has("X-Amz-Signature");
      const internalFill = req.headers["x-convex-local-fill"] === fillToken;
      const read = req.method === "GET" || req.method === "HEAD";
      if (!signed && !internalFill && req.method !== "OPTIONS" && !(read && bucket?.public && key)) {
        res.writeHead(403);
        res.end("AccessDenied");
        return;
      }
      // A read of a missing key, or a CopyObject whose source is missing, fills from the fallback first.
      const copySource = typeof req.headers["x-amz-copy-source"] === "string" ? decodeURIComponent(req.headers["x-amz-copy-source"].split("?")[0]).replace(/^\//, "") : null;
      const [sourceBucketName, ...sourceKeyParts] = copySource ? copySource.split("/") : [];
      const target = copySource ? { bucket: buckets.find(candidate => candidate.name === sourceBucketName), key: sourceKeyParts.join("/") } : read ? { bucket, key } : null;
      if (target?.bucket?.fallbackUrl && target.key && !target.key.split("/").includes("..") && !objectExists(target.bucket.name, target.key)) {
        const id = `${target.bucket.name}/${target.key}`;
        if (!filling.has(id)) filling.set(id, fill(target.bucket, target.key).catch(() => {}).finally(() => filling.delete(id)));
        await filling.get(id);
      }
      handle(req, res);
    } catch (error) {
      res.writeHead(500);
      res.end(String(error));
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  console.log(`[${new Date().toLocaleTimeString()}] Local S3 on http://127.0.0.1:${port} (${buckets.map(bucket => bucket.name).join(", ")})`);
}
