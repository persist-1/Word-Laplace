const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../..");
const temp = path.join(root, ".runtime", "temp");
fs.mkdirSync(temp, { recursive: true });
const env = {
  ...process.env,
  TEMP: temp,
  TMP: temp,
  ELECTRON_CACHE: path.join(root, ".cache", "electron"),
};
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(require("electron"), [root], {
  cwd: root,
  env,
  stdio: "inherit",
  windowsHide: true,
});
child.on("exit", (code) => process.exit(code || 0));
