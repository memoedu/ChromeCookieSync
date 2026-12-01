import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../extension/", import.meta.url));
const files = ["background.js", "live-sync.js", "sync-core.js"];
const domain = "bilibili.com";
const receiver = "http://127.0.0.1:43149";

export async function buildBilibiliExtension(output) {
  if (!output || !path.isAbsolute(output)) throw new Error("Use an absolute path to a new extension directory.");
  const manifest = JSON.parse(await readFile(path.join(source, "manifest.json"), "utf8"));
  manifest.name = "B 站创作中心本机授权";
  manifest.description = "把此专用资料中的 B 站登录态同步至本机上传器。";
  manifest.version = "1.1.1";
  // Chromium checks each cookie against the scheme implied by its Secure flag.
  manifest.host_permissions = [`https://*.${domain}/*`, `http://${domain}/*`, receiver + "/*"];
  delete manifest.action;
  await mkdir(output, { mode: 0o700 });
  for (const file of files) await copyFile(path.join(source, file), path.join(output, file));
  await writeFile(path.join(output, "scope.js"),
    `export const cookieDomain = ${JSON.stringify(domain)};\nexport const receiverOrigin = ${JSON.stringify(receiver)};\n`);
  await writeFile(path.join(output, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildBilibiliExtension(process.argv[2]);
}
