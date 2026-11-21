#!/usr/bin/env node
/**
 * convex-local: a private, self-hosted Convex backend (plus optional local S3
 * storage and app dev server) per git worktree, seeded with a read-only copy
 * of the project's cloud dev deployment. Several worktrees and agents can test
 * at once without touching the shared cloud dev deployment.
 *
 * Run from inside a project checkout:  node <skill>/scripts/convex-local.mjs <command>
 * Optional per-project config: convex-local.json (see references/config.md).
 * No dependencies beyond Node 20+, git, unzip/zip and the project's own `convex` package.
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sanitizeSnapshotDir } from "./lib/sanitize.mjs";
import { runS3Server } from "./lib/s3-server.mjs";

const PORT_BASE = 41000;
const SLOT_SIZE = 4; // Convex backend, HTTP actions (site), app, S3
const SLOT_COUNT = 500;
const SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const SNAPSHOTS_TO_KEEP = 3;
const SCRIPT = fileURLToPath(import.meta.url);

class UserError extends Error {}

const log = message => console.log(`[convex-local] ${message}`);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

function writePrivate(file, contents) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, contents, { mode: 0o600 });
}

const writeJson = (file, value) => writePrivate(file, JSON.stringify(value, null, 2) + "\n");

function git(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (result.status !== 0) throw new UserError("Run this from inside a git checkout or worktree of a Convex project.");
  return result.stdout.trim();
}

/** Minimal .env parser: KEY=value lines, optional quotes and `export `; anything else is ignored. */
function parseEnvFile(file) {
  const values = {};
  if (!file || !fs.existsSync(file)) return values;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.lastIndexOf(quote) > 0) value = value.slice(1, value.lastIndexOf(quote));
    else value = value.replace(/\s+#.*$/, "");
    values[match[1]] = value;
  }
  return values;
}

/** Single quotes keep values literal for dotenv; double quotes only when a value needs escapes. */
function serializeEnv(values) {
  const quote = value => (/['\n\r]/.test(value) ? JSON.stringify(value) : `'${value}'`);
  return Object.entries(values).map(([key, value]) => `${key}=${quote(value)}`).join("\n") + "\n";
}

/**
 * Replaces {name} with vars[name], {env.NAME} with the project env file's
 * value and {convexEnv.NAME} with the local deployment's env var (falling back
 * to the env file), e.g. to share a secret between the app and Convex.
 */
function render(value, vars, env, convexEnv = {}) {
  return value.replace(/\{(?:(env|convexEnv)\.)?([A-Za-z0-9_]+)\}/g, (match, source, name) => {
    if (source === "env") return env[name] ?? "";
    if (source === "convexEnv") return convexEnv[name] ?? env[name] ?? "";
    return name in vars ? String(vars[name]) : match;
  });
}

const renderObject = (object, vars, env, convexEnv) => Object.fromEntries(Object.entries(object ?? {}).map(([key, value]) => [key, render(String(value), vars, env, convexEnv)]));

function parseEnvList(output) {
  const values = {};
  for (const line of output.split("\n")) {
    const index = line.indexOf("=");
    if (index > 0) values[line.slice(0, index)] = line.slice(index + 1);
  }
  return values;
}

// ---------------------------------------------------------------------------
// Project context

function loadProject(cwd) {
  const root = git(cwd, ["rev-parse", "--show-toplevel"]);
  const mainCheckout = path.dirname(git(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"]));
  const config = readJson(path.join(root, "convex-local.json")) ?? {};
  const convexJson = readJson(path.join(root, "convex.json")) ?? {};
  const stateDir = path.join(root, ".convex-local");
  const envFileName = config.envFile ?? ".env.local";
  const envCandidates = [process.env.CONVEX_LOCAL_ENV_FILE, path.join(root, envFileName), path.join(mainCheckout, envFileName)];
  const hasNext = fs.existsSync(path.join(root, "node_modules", "next"));
  const app = config.app === false ? null : config.app ?? (hasNext ? {
    command: ["next", "dev", "--port", "{appPort}"],
    env: { NEXT_PUBLIC_CONVEX_URL: "{convexUrl}", NEXT_PUBLIC_CONVEX_SITE_URL: "{convexSiteUrl}" },
  } : null);
  return {
    root,
    mainCheckout,
    config,
    app,
    s3: config.s3 ?? null,
    convexDir: path.join(root, config.convexDir ?? convexJson.functions ?? "convex"),
    envFile: envCandidates.find(file => file && fs.existsSync(file)) ?? null,
    stateDir,
    dataDir: path.join(stateDir, "data"),
    logDir: path.join(stateDir, "logs"),
    statePath: path.join(stateDir, "state.json"),
    pidsPath: path.join(stateDir, "pids.json"),
    cliEnvPath: path.join(stateDir, "convex.env"),
    convexCli: path.join(root, "node_modules", "convex", "bin", "main.js"),
  };
}

const sharedDir = path.join(os.homedir(), ".cache", "convex-local");
const registryPath = path.join(sharedDir, "registry.json");

// ---------------------------------------------------------------------------
// Locking, registry and ports (shared by every project on this machine)

async function withLock(fn) {
  fs.mkdirSync(sharedDir, { recursive: true, mode: 0o700 });
  const lock = path.join(sharedDir, "lock");
  for (let attempt = 0; ; attempt++) {
    try {
      fs.mkdirSync(lock);
      break;
    } catch {
      const age = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > 30_000) fs.rmSync(lock, { recursive: true, force: true });
      if (attempt > 300) throw new UserError(`Timed out waiting for ${lock}.`);
      await sleep(100);
    }
  }
  try {
    return await fn();
  } finally {
    fs.rmSync(lock, { recursive: true, force: true });
  }
}

function portsForSlot(slot) {
  const convex = PORT_BASE + slot * SLOT_SIZE;
  return { convex, site: convex + 1, app: convex + 2, s3: convex + 3 };
}

function isPortFree(port) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });
}

async function slotIsFree(slot) {
  for (const port of Object.values(portsForSlot(slot))) if (!(await isPortFree(port))) return false;
  return true;
}

/** Gives a worktree a stable slot of ports that no other registered worktree owns. */
function assignSlot(root) {
  return withLock(async () => {
    const registry = readJson(registryPath) ?? { version: 1, worktrees: {} };
    for (const worktree of Object.keys(registry.worktrees)) if (!fs.existsSync(worktree)) delete registry.worktrees[worktree];
    if (registry.worktrees[root]) return registry.worktrees[root].slot;
    const taken = new Set(Object.values(registry.worktrees).map(entry => entry.slot));
    const start = createHash("sha256").update(root).digest().readUInt32BE(0) % SLOT_COUNT;
    for (let offset = 0; offset < SLOT_COUNT; offset++) {
      const slot = (start + offset) % SLOT_COUNT;
      if (taken.has(slot) || !(await slotIsFree(slot))) continue;
      registry.worktrees[root] = { slot };
      writeJson(registryPath, registry);
      return slot;
    }
    throw new UserError(`No free port slot left. Remove stale entries from ${registryPath}.`);
  });
}

// ---------------------------------------------------------------------------
// Processes

function run(command, args, { env = process.env, quiet = true, cwd } = {}) {
  const result = spawnSync(command, args, { cwd, env, encoding: "utf8", stdio: ["ignore", quiet ? "pipe" : "inherit", quiet ? "pipe" : "inherit"], maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) {
    const detail = quiet ? `\n${(result.stderr || result.stdout || "").trim().slice(-2000)}` : "";
    throw new UserError(`Command failed: ${path.basename(command)} ${args.slice(0, 2).join(" ")}${detail}`);
  }
  return result;
}

function isAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** True only if the pid is alive and its command line still contains `marker` (guards against pid reuse). */
function isOurs(pid, marker) {
  if (!isAlive(pid)) return false;
  return spawnSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" }).stdout.includes(marker);
}

function spawnDetached(project, command, args, logName, env) {
  fs.mkdirSync(project.logDir, { recursive: true });
  const out = fs.openSync(path.join(project.logDir, logName), "w");
  const child = spawn(command, args, { cwd: project.root, env, detached: true, stdio: ["ignore", out, out] });
  fs.closeSync(out);
  child.unref();
  if (!child.pid) throw new UserError(`Could not start ${logName}.`);
  return child.pid;
}

async function stopPid(pid, marker, name) {
  if (!isOurs(pid, marker)) return;
  const signal = sig => {
    try {
      process.kill(-pid, sig);
    } catch {
      try {
        process.kill(pid, sig);
      } catch {
        // already gone
      }
    }
  };
  signal("SIGTERM");
  for (let i = 0; i < 50 && isAlive(pid); i++) await sleep(100);
  if (isAlive(pid)) signal("SIGKILL");
  log(`Stopped ${name} (pid ${pid}).`);
}

async function waitFor(check, timeoutMs, what, logFile) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await sleep(250);
  }
  throw new UserError(`${what} did not become ready in ${timeoutMs / 1000}s. See ${logFile}.`);
}

async function backendInstanceName(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/instance_name`);
    return response.ok ? (await response.text()).trim() : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Backend binary and state

function latestCachedBinary() {
  const dir = path.join(os.homedir(), ".cache", "convex", "binaries");
  if (!fs.existsSync(dir)) return undefined;
  return fs.readdirSync(dir).sort().reverse().map(version => path.join(dir, version, "convex-local-backend")).find(file => fs.existsSync(file));
}

async function downloadBinary() {
  const arch = { arm64: "aarch64", x64: "x86_64" }[process.arch];
  const platform = { darwin: "apple-darwin", linux: "unknown-linux-gnu" }[process.platform];
  if (!arch || !platform) throw new UserError(`Unsupported platform ${process.platform}/${process.arch}.`);
  const response = await fetch("https://version.convex.dev/v1/local_backend_version");
  if (!response.ok) throw new UserError(`Could not look up the Convex backend version (${response.status}).`);
  const { version } = await response.json();
  const dir = path.join(os.homedir(), ".cache", "convex", "binaries", version);
  log(`Downloading convex-local-backend ${version}...`);
  const zip = await fetch(`https://github.com/get-convex/convex-backend/releases/download/${version}/convex-local-backend-${arch}-${platform}.zip`);
  if (!zip.ok) throw new UserError(`Could not download the Convex backend (${zip.status}).`);
  fs.mkdirSync(dir, { recursive: true });
  const zipPath = path.join(dir, "download.zip");
  fs.writeFileSync(zipPath, Buffer.from(await zip.arrayBuffer()));
  run("unzip", ["-o", "-q", zipPath, "-d", dir]);
  fs.rmSync(zipPath);
  const binary = path.join(dir, "convex-local-backend");
  fs.chmodSync(binary, 0o755);
  return binary;
}

async function loadState(project) {
  const existing = readJson(project.statePath);
  if (existing) return existing;
  const slot = await assignSlot(project.root);
  const hash = createHash("sha256").update(project.root).digest("hex").slice(0, 10);
  const state = { version: 1, instanceName: `convex-local-${hash}`, instanceSecret: randomBytes(32).toString("hex"), slot };
  fs.mkdirSync(project.stateDir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(project.stateDir, ".gitignore"), "*\n");
  writeJson(project.statePath, state);
  return state;
}

/** Keeps the binary that created the database; a newer binary may not open it. */
async function resolveBinary(project, state) {
  if (process.env.CONVEX_LOCAL_BACKEND_BINARY) return process.env.CONVEX_LOCAL_BACKEND_BINARY;
  if (state.binaryPath && fs.existsSync(state.binaryPath)) return state.binaryPath;
  if (state.binaryPath) log(`The backend binary that created this database is gone (${state.binaryPath}). If start fails, run reset.`);
  state.binaryPath = latestCachedBinary() ?? (await downloadBinary());
  writeJson(project.statePath, state);
  return state.binaryPath;
}

// ---------------------------------------------------------------------------
// Convex CLI targets. Each environment can reach only its own deployment: the
// CLI refuses to run when CONVEX_DEPLOYMENT and CONVEX_SELF_HOSTED_* are both
// set, and empty values stop it from loading the cloud CONVEX_DEPLOYMENT from
// .env.local (dotenv never overrides variables that are already set).

function localCliEnv(ports, key) {
  return { ...process.env, CONVEX_DEPLOYMENT: "", CONVEX_DEPLOY_KEY: "", CONVEX_SELF_HOSTED_URL: `http://127.0.0.1:${ports.convex}`, CONVEX_SELF_HOSTED_ADMIN_KEY: key };
}

function cloudDevDeployment(project) {
  const deployment = parseEnvFile(project.envFile).CONVEX_DEPLOYMENT ?? "";
  if (!deployment.startsWith("dev:")) {
    throw new UserError(`Refusing to copy data: CONVEX_DEPLOYMENT in ${project.envFile ?? ".env.local (not found)"} must be a cloud dev deployment (dev:...). Set CONVEX_LOCAL_ENV_FILE to the right file.`);
  }
  return deployment;
}

/** Runs one of the two read-only Convex CLI commands against the cloud dev deployment. */
function cloudReadOnly(project, args) {
  const allowed = (args[0] === "export" && args[1] === "--path") || (args[0] === "env" && args[1] === "list");
  if (!allowed) throw new Error(`Not a read-only cloud command: ${args.join(" ")}`);
  const env = { ...process.env, CONVEX_DEPLOYMENT: cloudDevDeployment(project), CONVEX_DEPLOY_KEY: "", CONVEX_SELF_HOSTED_URL: "", CONVEX_SELF_HOSTED_ADMIN_KEY: "" };
  return run(process.execPath, [project.convexCli, ...args], { env, cwd: project.root }).stdout;
}

/** Runs the Convex CLI on the local backend; restores .env.local if the CLI touched it. */
function localCli(project, env, args) {
  const envLocal = path.join(project.root, ".env.local");
  const read = () => (fs.existsSync(envLocal) ? fs.readFileSync(envLocal, "utf8") : null);
  const before = read();
  try {
    return run(process.execPath, [project.convexCli, ...args], { env, cwd: project.root });
  } finally {
    if (read() !== before) {
      if (before === null) fs.rmSync(envLocal, { force: true });
      else fs.writeFileSync(envLocal, before);
      log(`The Convex CLI changed ${envLocal}; restored it.`);
    }
  }
}

/**
 * `convex deploy` pushes without touching .env.local. (`convex dev` rewrites
 * the Convex URLs there and deletes CONVEX_DEPLOYMENT when it targets a
 * self-hosted backend.)
 */
const pushFunctions = (project, env) => localCli(project, env, ["deploy", "--typecheck", "disable", "--codegen", "disable"]);

async function activeSchema(ports, key) {
  const response = await fetch(`http://127.0.0.1:${ports.convex}/api/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Convex ${key}` },
    body: JSON.stringify({ path: "_system/frontend/getSchemas:default", args: {}, format: "json" }),
  });
  const result = await response.json();
  if (result.status !== "success") throw new UserError(`Could not read the active schema: ${JSON.stringify(result).slice(0, 300)}`);
  return result.value.active ? JSON.parse(result.value.active) : null;
}

// ---------------------------------------------------------------------------
// Cloud dev snapshot

function snapshot(project, refresh) {
  const deployment = cloudDevDeployment(project).slice("dev:".length);
  const dir = path.join(sharedDir, "snapshots", deployment);
  const cached = () => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(name => name.endsWith(".zip")).sort().reverse().map(name => path.join(dir, name)) : []);
  const latest = cached()[0];
  if (latest && !refresh && Date.now() - fs.statSync(latest).mtimeMs < SNAPSHOT_MAX_AGE_MS) {
    log(`Using cached snapshot of ${deployment} from ${path.basename(latest, ".zip")} (--refresh-snapshot for a new one).`);
    return latest;
  }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, "-")}.zip`);
  log(`Exporting a snapshot of cloud dev ${deployment} (read-only)...`);
  cloudReadOnly(project, ["export", "--path", file]);
  fs.chmodSync(file, 0o600);
  for (const old of cached().slice(SNAPSHOTS_TO_KEEP)) fs.rmSync(old);
  return file;
}

const cloudEnvVars = project => parseEnvList(cloudReadOnly(project, ["env", "list"]));

/** Copies the snapshot and fits it to the schema this worktree just pushed. */
function prepareImport(project, snapshotFile, schema) {
  const workDir = path.join(project.stateDir, "import");
  const out = path.join(project.stateDir, "import.zip");
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.rmSync(out, { force: true });
  fs.mkdirSync(workDir, { recursive: true, mode: 0o700 });
  run("unzip", ["-q", snapshotFile, "-d", workDir]);
  const report = schema ? sanitizeSnapshotDir(workDir, schema) : { tables: [], skippedTables: [] };
  run("zip", ["-q", "-r", out, "."], { cwd: workDir });
  fs.rmSync(workDir, { recursive: true, force: true });
  writeJson(path.join(project.stateDir, "import-report.json"), report);
  for (const table of report.tables) {
    const parts = [];
    if (table.fixed) parts.push(`${table.fixed} with fields not in this schema removed (${table.droppedFields.join(", ")})`);
    if (table.skipped) parts.push(`${table.skipped} skipped: ${table.firstSkipReason}`);
    log(`  ${table.table}: ${parts.join("; ")}`);
  }
  if (report.skippedTables.length) log(`  Tables not in this schema, skipped: ${report.skippedTables.join(", ")}`);
  if (!report.tables.length && !report.skippedTables.length) log("  The snapshot matches this worktree's schema.");
  return out;
}

// ---------------------------------------------------------------------------
// Commands

function templateVars(ports) {
  return {
    convexUrl: `http://127.0.0.1:${ports.convex}`,
    convexSiteUrl: `http://127.0.0.1:${ports.site}`,
    appPort: ports.app,
    appUrl: `http://localhost:${ports.app}`,
    s3Port: ports.s3,
    s3Endpoint: `http://127.0.0.1:${ports.s3}`,
  };
}

function parseOptions(args) {
  const known = new Set(["--refresh-snapshot", "--reseed", "--no-app", "--no-watch", "--no-s3"]);
  for (const arg of args) if (!known.has(arg)) throw new UserError(`Unknown option ${arg}. Run help.`);
  const has = flag => args.includes(flag);
  return { refreshSnapshot: has("--refresh-snapshot"), reseed: has("--reseed"), app: !has("--no-app"), watch: !has("--no-watch"), s3: !has("--no-s3") };
}

function resolveAppCommand(project, command) {
  const bin = path.join(project.root, "node_modules", ".bin", command);
  return fs.existsSync(bin) ? bin : command;
}

async function start(project, options) {
  if (!fs.existsSync(project.convexCli)) throw new UserError(`The convex package is missing in ${project.root}. Install dependencies first (npm ci).`);
  const state = await loadState(project);
  const ports = portsForSlot(state.slot);
  const vars = templateVars(ports);
  const binary = await resolveBinary(project, state);
  const pids = readJson(project.pidsPath) ?? {};
  fs.mkdirSync(project.dataDir, { recursive: true, mode: 0o700 });

  // 1. Backend
  const running = await backendInstanceName(ports.convex);
  if (running === state.instanceName) {
    log(`Convex backend already running on port ${ports.convex}.`);
  } else {
    if (running !== null || !(await isPortFree(ports.convex)) || !(await isPortFree(ports.site))) {
      throw new UserError(`Port ${ports.convex} or ${ports.site} is used by another process: lsof -nP -iTCP:${ports.convex} -iTCP:${ports.site}`);
    }
    pids.backend = spawnDetached(project, binary, [
      "--interface", "127.0.0.1",
      "--port", String(ports.convex),
      "--site-proxy-port", String(ports.site),
      "--convex-origin", vars.convexUrl,
      "--convex-site", vars.convexSiteUrl,
      "--instance-name", state.instanceName,
      "--instance-secret", state.instanceSecret,
      "--local-storage", path.join(project.dataDir, "storage"),
      "--disable-beacon",
      path.join(project.dataDir, "convex.sqlite3"),
    ], "backend.log", { PATH: process.env.PATH, HOME: process.env.HOME });
    writeJson(project.pidsPath, pids);
    await waitFor(async () => (await backendInstanceName(ports.convex)) === state.instanceName, 60_000, "Convex backend", path.join(project.logDir, "backend.log"));
    log(`Convex backend running on port ${ports.convex}.`);
  }

  const key = run(binary, ["keygen", "admin-key", "--instance-name", state.instanceName, "--instance-secret", state.instanceSecret]).stdout.trim();
  const cliEnv = localCliEnv(ports, key);
  writePrivate(project.cliEnvPath, serializeEnv({ CONVEX_SELF_HOSTED_URL: vars.convexUrl, CONVEX_SELF_HOSTED_ADMIN_KEY: key }));

  // 2. Cloud dev env vars, this worktree's code, then the cloud dev data fitted to its schema.
  const seed = !state.seededAt || options.reseed;
  if (seed) {
    const envVars = cloudEnvVars(project);
    const tmp = path.join(project.stateDir, `cloud-env-${process.pid}.env`);
    writePrivate(tmp, serializeEnv(envVars));
    try {
      if (Object.keys(envVars).length) localCli(project, cliEnv, ["env", "set", "--from-file", tmp, "--force"]);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    log(`Copied ${Object.keys(envVars).length} Convex env vars from cloud dev${Object.keys(envVars).length ? `: ${Object.keys(envVars).join(", ")}` : ""}.`);
  }
  log("Pushing this worktree's Convex functions...");
  pushFunctions(project, cliEnv);
  if (seed) {
    const file = snapshot(project, options.refreshSnapshot);
    log("Fitting the snapshot to this worktree's schema...");
    const prepared = prepareImport(project, file, await activeSchema(ports, key));
    log("Importing (replaces all local data)...");
    localCli(project, cliEnv, ["import", "--replace-all", "--yes", prepared]);
    fs.rmSync(prepared, { force: true });
    Object.assign(state, { seededAt: new Date().toISOString(), snapshot: path.basename(file) });
    writeJson(project.statePath, state);
  }

  // 3. Watcher: pushes again on every change in the Convex directory.
  const watchMarker = `__watch ${project.root}`;
  if (options.watch && !isOurs(pids.watcher, watchMarker)) {
    pids.watcher = spawnDetached(project, process.execPath, [SCRIPT, "__watch", project.root], "convex-dev.log", cliEnv);
    writeJson(project.pidsPath, pids);
    log("Watching for Convex changes (logs: .convex-local/logs/convex-dev.log).");
  }

  // 4. Local S3 storage.
  const env = parseEnvFile(project.envFile);
  const s3 = project.s3 && options.s3;
  const s3Marker = `__s3 ${project.root}`;
  if (s3 && !isOurs(pids.s3, s3Marker)) {
    if (!(await isPortFree(ports.s3))) throw new UserError(`Port ${ports.s3} is used by another process.`);
    const s3Config = {
      projectRoot: project.root,
      port: ports.s3,
      directory: path.join(project.dataDir, "s3"),
      buckets: (project.s3.buckets ?? []).map(bucket => ({ name: render(bucket.name, vars, env), public: Boolean(bucket.public), fallbackUrl: bucket.fallbackUrl ? render(bucket.fallbackUrl, vars, env) || undefined : undefined })),
      corsOrigins: (project.s3.corsOrigins ?? ["{appUrl}"]).map(origin => render(origin, vars, env)),
    };
    writeJson(path.join(project.stateDir, "s3.json"), s3Config);
    pids.s3 = spawnDetached(project, process.execPath, [SCRIPT, "__s3", project.root], "s3.log", process.env);
    writeJson(project.pidsPath, pids);
    await waitFor(async () => !(await isPortFree(ports.s3)), 120_000, "Local S3", path.join(project.logDir, "s3.log"));
    log(`Local S3 running on port ${ports.s3}.`);
  }

  // 5. App dev server wired to this backend (and local S3).
  if (project.app && options.app) {
    const command = (project.app.command ?? []).map(part => render(part, vars, env));
    if (!command.length) throw new UserError("convex-local.json app.command is empty.");
    const executable = resolveAppCommand(project, command[0]);
    if (!isOurs(pids.app, executable)) {
      if (!(await isPortFree(ports.app))) throw new UserError(`Port ${ports.app} is used by another process.`);
      const convexEnv = JSON.stringify(project.app.env ?? {}).includes("{convexEnv.") ? parseEnvList(localCli(project, cliEnv, ["env", "list"]).stdout) : {};
      const appEnv = { ...process.env, ...env, CONVEX_DEPLOYMENT: "", PORT: String(ports.app), ...renderObject(project.app.env, vars, env, convexEnv), ...(s3 ? renderObject(project.s3.env, vars, env) : {}) };
      pids.app = spawnDetached(project, executable, command.slice(1), "app.log", appEnv);
      writeJson(project.pidsPath, pids);
      const readyUrl = `${vars.appUrl}${project.app.readyPath ?? "/"}`;
      await waitFor(() => fetch(readyUrl, { redirect: "manual" }).then(() => true, () => false), 180_000, "App dev server", path.join(project.logDir, "app.log"));
    }
  }

  await status(project);
}

async function stop(project) {
  const state = readJson(project.statePath);
  const pids = readJson(project.pidsPath) ?? {};
  if (project.app && pids.app) await stopPid(pids.app, resolveAppCommand(project, project.app.command?.[0] ?? ""), "app");
  await stopPid(pids.s3, `__s3 ${project.root}`, "local S3");
  await stopPid(pids.watcher, `__watch ${project.root}`, "Convex watcher");
  await stopPid(pids.backend, state?.instanceName ?? "convex-local-backend", "Convex backend");
  fs.rmSync(project.pidsPath, { force: true });
}

async function reset(project) {
  await stop(project);
  const state = readJson(project.statePath);
  for (const target of [project.dataDir, project.logDir, project.cliEnvPath, path.join(project.stateDir, "import-report.json"), path.join(project.stateDir, "s3.json")]) fs.rmSync(target, { recursive: true, force: true });
  if (state) {
    for (const field of ["seededAt", "snapshot", "binaryPath"]) delete state[field];
    state.instanceSecret = randomBytes(32).toString("hex");
    writeJson(project.statePath, state);
  }
  log("Local data deleted. The next start copies cloud dev again.");
}

async function status(project) {
  const state = readJson(project.statePath);
  if (!state) {
    log("Not set up in this worktree yet. Run start.");
    return;
  }
  const ports = portsForSlot(state.slot);
  const vars = templateVars(ports);
  const pids = readJson(project.pidsPath) ?? {};
  const line = (name, up, detail) => console.log(`  ${up ? "●" : "○"} ${name.padEnd(15)} ${detail}`);
  console.log(`\nconvex-local for ${project.root}`);
  line("Convex backend", (await backendInstanceName(ports.convex)) === state.instanceName, `${vars.convexUrl}  (HTTP actions: ${vars.convexSiteUrl})`);
  line("Convex watcher", isOurs(pids.watcher, `__watch ${project.root}`), ".convex-local/logs/convex-dev.log");
  if (project.s3) line("Local S3", isOurs(pids.s3, `__s3 ${project.root}`), vars.s3Endpoint);
  if (project.app) line("App", isOurs(pids.app, resolveAppCommand(project, project.app.command?.[0] ?? "")), vars.appUrl);
  console.log(`  Data: ${state.seededAt ? `copied from cloud dev (${state.snapshot}) on ${state.seededAt}` : "not copied yet"}\n`);
}

function convexPassthrough(project, args) {
  if (args[0] === "dev") throw new UserError("Use start: it pushes and watches without rewriting .env.local, which `convex dev` does for self-hosted backends.");
  const env = parseEnvFile(project.cliEnvPath);
  if (!env.CONVEX_SELF_HOSTED_URL) throw new UserError("Start the local backend first.");
  const result = spawnSync(process.execPath, [project.convexCli, ...args], { cwd: project.root, stdio: "inherit", env: { ...process.env, CONVEX_DEPLOYMENT: "", CONVEX_DEPLOY_KEY: "", ...env } });
  process.exitCode = result.status ?? 1;
}

/** Internal: runs detached from start; pushes on change and tails function logs. */
function watch(project) {
  const stamp = () => new Date().toLocaleTimeString();
  let running = false;
  let pending = false;
  let timer;
  const push = () => {
    if (running) {
      pending = true;
      return;
    }
    running = true;
    try {
      pushFunctions(project, process.env);
      console.log(`[${stamp()}] Pushed to the local backend.`);
    } catch (error) {
      console.log(`[${stamp()}] Push failed: ${error.message}`);
    } finally {
      running = false;
      if (pending) {
        pending = false;
        push();
      }
    }
  };
  fs.watch(project.convexDir, { recursive: true }, (_event, file) => {
    const name = String(file ?? "");
    if (name.startsWith("_generated") || /\.test\.[cm]?[jt]sx?$/.test(name)) return;
    clearTimeout(timer);
    timer = setTimeout(push, 300);
  });
  spawn(process.execPath, [project.convexCli, "logs"], { cwd: project.root, env: process.env, stdio: ["ignore", "inherit", "inherit"] });
  console.log(`[${stamp()}] Watching ${project.convexDir}.`);
}

const HELP = `convex-local: a private self-hosted Convex backend per git worktree.

Usage (from inside the project): node ${SCRIPT} <command>

  start [--no-app] [--no-watch] [--no-s3] [--reseed] [--refresh-snapshot]
            Start this worktree's backend, push its functions, watch for
            changes, and start local S3 and the app when configured. The first
            start (or --reseed) copies cloud dev data and env vars, read-only.
  stop      Stop everything this worktree started.
  status    Show ports, URLs and what is running.
  reset     Stop and delete this worktree's local data.
  convex …  Run a Convex CLI command against this worktree's backend.

Per-project settings: convex-local.json (see the skill's references/config.md).
`;

async function main() {
  const [command = "help", ...args] = process.argv.slice(2);
  if (command === "help" || command === "--help") return console.log(HELP);
  if (command === "__watch") return watch(loadProject(args[0]));
  if (command === "__s3") {
    const project = loadProject(args[0]);
    return runS3Server(readJson(path.join(project.stateDir, "s3.json")));
  }
  const project = loadProject(process.cwd());
  switch (command) {
    case "start": return start(project, parseOptions(args));
    case "stop": return stop(project);
    case "status": return status(project);
    case "reset": return reset(project);
    case "convex": return convexPassthrough(project, args);
    default: throw new UserError(`Unknown command ${command}.\n\n${HELP}`);
  }
}

main().catch(error => {
  console.error(error instanceof UserError ? `[convex-local] ${error.message}` : error);
  process.exitCode = 1;
});
