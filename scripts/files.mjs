import fs from "node:fs";
import path from "node:path";
export function removeInside(target, base) {
  if (!fs.existsSync(target)) return;
  const realBase = fs.realpathSync(base),
    realTarget = fs.realpathSync(target),
    relative = path.relative(realBase, realTarget);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative))
    throw new Error("Refusing to remove outside workspace staging directory");
  fs.rmSync(realTarget, { recursive: true, force: true });
}
export function copyDirectory(source, destination) {
  fs.cpSync(source, destination, {
    recursive: true,
    errorOnExist: true,
    force: false,
  });
}
