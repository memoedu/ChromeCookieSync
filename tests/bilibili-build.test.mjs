import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildBilibiliExtension } from "../scripts/build-bilibili-extension.mjs";

test("Bilibili build supports both cookie schemes at the root while keeping the receiver local", async t => {
  const fixture = await mkdtemp(path.join(os.tmpdir(), "bilibili-extension-build-"));
  t.after(() => rm(fixture, { recursive: true }));
  const output = path.join(fixture, "extension");
  await buildBilibiliExtension(output);
  const manifest = JSON.parse(await readFile(path.join(output, "manifest.json"), "utf8"));
  assert.deepEqual(manifest.host_permissions, [
    "https://*.bilibili.com/*",
    "http://bilibili.com/*",
    "http://127.0.0.1:43149/*"
  ]);
  assert.equal(manifest.action, undefined);
});
