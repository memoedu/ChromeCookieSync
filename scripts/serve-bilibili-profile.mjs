import http from "node:http";
import { lstat, mkdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { matchesDomain } from "../extension/sync-core.js";
import { startCreatorProfile } from "./macos-creator-profile.mjs";

const [releaseRoot, dataRoot, creatorProfile] = process.argv.slice(2);
if (process.platform !== "darwin" || ![releaseRoot, dataRoot].every(value => value && path.isAbsolute(value))) {
  throw new Error("Expected an installed reading runtime and a separate private data directory on macOS.");
}
await mkdir(dataRoot, { recursive: true, mode: 0o700 });
const directory = await lstat(dataRoot);
if (!directory.isDirectory() || directory.uid !== process.getuid() || (directory.mode & 0o077)) {
  throw new Error("The Bilibili credential directory must be private and owned by the current user.");
}

const moduleUrl = pathToFileURL(path.join(releaseRoot, "scripts/live-cookie-snapshot.mjs"));
const { LiveCookieSnapshot, COOKIE_STATUS_ENDPOINT, COOKIE_SNAPSHOT_ENDPOINT } = await import(moduleUrl);
const receiver = new LiveCookieSnapshot({ workflowRoot: dataRoot, dataRoot });
const limit = 256 * 1024;

function send(response, status, body, headers = {}) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
  response.end(body === undefined ? undefined : JSON.stringify(body));
}

async function receive(request, response) {
  if (request.url === COOKIE_STATUS_ENDPOINT && request.method === "GET") {
    receiver.refresh();
    return send(response, 200, { service: "local-ir-browser-highlight", schema: "local-ir.chrome-live-sync/v1",
      receiver_enabled: true, ...receiver.health() });
  }
  if (request.url !== COOKIE_SNAPSHOT_ENDPOINT) return send(response, 404, { error: "not_found" });
  const origin = request.headers.origin;
  try { receiver.validateOrigin(origin); }
  catch { return send(response, 403, { error: "cookie_sync_origin_not_allowed" }); }
  const cors = { "Access-Control-Allow-Origin": origin, "Vary": "Origin" };
  if (request.method === "OPTIONS") {
    if (request.headers["access-control-request-method"] !== "POST") return send(response, 405, undefined, cors);
    return send(response, 204, undefined, { ...cors, "Access-Control-Allow-Methods": "POST",
      "Access-Control-Allow-Headers": "Content-Type" });
  }
  if (request.method !== "POST") return send(response, 405, undefined, cors);
  if (request.headers["content-type"]?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    return send(response, 415, undefined, cors);
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > limit) return send(response, 413, { error: "snapshot_file_size_invalid" }, cors);
    chunks.push(chunk);
  }
  const snapshot = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!Array.isArray(snapshot.cookies) || snapshot.cookies.some(row => !matchesDomain(row?.domain, "bilibili.com"))) {
    return send(response, 400, { error: "cookie_sync_domain_not_allowed" }, cors);
  }
  return send(response, 200, await receiver.accept(snapshot, origin), cors);
}

const server = http.createServer((request, response) => {
  receive(request, response).catch(() => {
    if (!response.writableEnded) send(response, 400, { error: "cookie_sync_snapshot_rejected" });
  });
});
server.requestTimeout = 15_000;
server.listen(43149, "127.0.0.1", () => {
  if (!creatorProfile) return;
  startCreatorProfile(creatorProfile).then(status => console.log(`creator-profile: ${status}`),
    () => console.error("creator-profile: startup failed; receiver remains available"));
});
