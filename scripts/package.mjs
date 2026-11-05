import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { packager } from "@electron/packager";
import { filesIn, sha256, zipDirectory } from "./archive.mjs";
import { removeInside } from "./files.mjs";
const root = path.resolve(import.meta.dirname, ".."),
  pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
if (process.platform !== "win32" || process.arch !== "x64")
  throw new Error("当前打包脚本用于 Windows x64");
const cache = path.join(root, ".cache/package"),
  release = path.join(root, "release");
fs.mkdirSync(cache, { recursive: true });
fs.mkdirSync(release, { recursive: true });
function run(args) {
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    env: process.env,
    stdio: "inherit",
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("打包步骤失败：" + args.join(" "));
}
run(["scripts/build-icons.cjs"]);
run([
  "--experimental-strip-types",
  "--test",
  "tests/learning.test.ts",
  "tests/records.test.ts",
  "tests/import.test.ts",
  "tests/storage.test.cjs",
]);
run(["node_modules/typescript/bin/tsc", "--noEmit"]);
run(["node_modules/vite/bin/vite.js", "build"]);
const electronVersion = JSON.parse(
  fs.readFileSync(
    path.join(root, "node_modules/electron/package.json"),
    "utf8",
  ),
).version;
const electronZipDir = path.join(cache, "electron");
fs.mkdirSync(electronZipDir, { recursive: true });
const electronZip = path.join(
  electronZipDir,
  `electron-v${electronVersion}-win32-x64.zip`,
);
if (!fs.existsSync(electronZip)) {
  console.log("缓存当前 Electron 运行时…");
  const temp = electronZip + ".tmp";
  await zipDirectory(path.join(root, "node_modules/electron/dist"), temp);
  fs.renameSync(temp, electronZip);
}
const stamp = new Date().toISOString().replace(/[:.]/g, "-"),
  stage = path.join(cache, "stage-" + stamp);
fs.mkdirSync(stage);
try {
  for (const directory of ["dist", "electron", "shared"])
    fs.cpSync(path.join(root, directory), path.join(stage, directory), {
      recursive: true,
    });
  fs.writeFileSync(
    path.join(stage, "package.json"),
    JSON.stringify({
      name: pkg.name,
      version: pkg.version,
      main: pkg.main,
      description: pkg.description,
    }),
  );
  const [appDir] = await packager({
    dir: stage,
    out: path.join(cache, "output-" + stamp),
    name: "word-lapace",
    executableName: "word-lapace",
    platform: "win32",
    arch: "x64",
    electronVersion,
    electronZipDir,
    icon: path.join(root, "build/app.ico"),
    asar: true,
    prune: false,
    overwrite: false,
    tmpdir: cache,
    win32metadata: {
      CompanyName: "word-lapace",
      ProductName: "word-lapace",
      FileDescription: "桌面单词学习、复习与测试",
    },
  });
  const manifest = {
    name: pkg.name,
    version: pkg.version,
    platform: "win32-x64",
    createdAt: new Date().toISOString(),
    files: [],
  };
  for (const file of filesIn(appDir))
    manifest.files.push({
      path: file,
      bytes: fs.statSync(path.join(appDir, file)).size,
      sha256: await sha256(path.join(appDir, file)),
    });
  fs.writeFileSync(
    path.join(appDir, "manifest.json"),
    JSON.stringify(manifest, null, 2),
  );
  const zipName = `word-lapace-${pkg.version}-win-x64-${stamp}.zip`,
    zip = path.join(release, zipName);
  const candidate = path.join(cache, zipName);
  await zipDirectory(appDir, candidate, "word-lapace/");
  run(["scripts/check-package.mjs", candidate]);
  fs.renameSync(candidate, zip);
  const result = {
    version: pkg.version,
    archive: zipName,
    bytes: fs.statSync(zip).size,
    sha256: await sha256(zip),
    createdAt: new Date().toISOString(),
    verified: true,
  };
  fs.writeFileSync(
    path.join(release, "latest-release.json"),
    JSON.stringify(result, null, 2),
  );
  fs.writeFileSync(zip + ".sha256", result.sha256 + "  " + zipName + "\n");
  removeInside(path.dirname(appDir), cache);
  console.log("打包完成：" + zip);
  console.log("SHA-256：" + result.sha256);
} finally {
  removeInside(stage, cache);
}
