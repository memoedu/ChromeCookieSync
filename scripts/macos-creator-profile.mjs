import { execFile } from "node:child_process";
import { lstat, realpath } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const chrome = "/Applications/Google Chrome.app";
const executable = `${chrome}/Contents/MacOS/Google Chrome`;
const requirement = 'identifier "com.google.Chrome" and anchor apple generic and certificate leaf[subject.OU] = "EQHXZ8M8AV"';

export async function startCreatorProfile(profile) {
  if (process.platform !== "darwin" || !path.isAbsolute(profile) || await realpath(profile) !== profile) {
    throw new Error("Expected a real absolute macOS Chrome profile directory.");
  }
  const directory = await lstat(profile);
  if (!directory.isDirectory() || directory.uid !== process.getuid() || (directory.mode & 0o077)) {
    throw new Error("The Chrome profile must be private and owned by the current user.");
  }

  const profileFlag = `--user-data-dir=${profile}`;
  const { stdout } = await run("/bin/ps", ["-ww", "-U", String(process.getuid()), "-o", "command="], { timeout: 5000 });
  const running = stdout.split("\n").some(command => command.startsWith(`${executable} `) &&
    (command.endsWith(` ${profileFlag}`) || command.includes(` ${profileFlag} `)));
  if (running) return "already-running";

  await run("/usr/bin/codesign", ["--verify", "--strict", "-R", `=${requirement}`, chrome], { timeout: 20_000 });
  await run("/usr/bin/open", ["-g", "-j", "-n", "-a", chrome, "--args", profileFlag,
    "--no-startup-window", "--no-first-run", "--no-default-browser-check", "--disable-sync"], { timeout: 10_000 });
  return "start-requested";
}
