import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import yazl from "yazl";
export function filesIn(directory) {
  return fs
    .readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? filesIn(path.join(directory, entry.name)).map(
            (file) => entry.name + "/" + file,
          )
        : [entry.name],
    );
}
export function sha256(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(file);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}
export async function zipDirectory(directory, destination, prefix = "") {
  const zip = new yazl.ZipFile();
  const finished = new Promise((resolve, reject) => {
    const output = fs.createWriteStream(destination);
    output.on("close", resolve);
    output.on("error", reject);
    zip.outputStream.on("error", reject).pipe(output);
  });
  for (const file of filesIn(directory))
    zip.addFile(path.join(directory, file), prefix + file, { compress: true });
  zip.end();
  await finished;
}
