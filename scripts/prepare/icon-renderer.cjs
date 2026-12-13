const { app, BrowserWindow } = require("electron");
const fs = require("node:fs"),
  path = require("node:path");
const themeSecondary = require("../../shared/theme-secondary.json");
const themePrimary = require("../../shared/theme-primary.json");
const themeIds = Object.keys(themeSecondary);
function stripes(palette) {
  const stops = themeIds.map((id, index) => {
    if (!palette[id]) throw new Error(`Missing icon theme color: ${id}`);
    const start = (index / themeIds.length) * 100;
    const end = ((index + 1) / themeIds.length) * 100;
    return `${palette[id]} ${start}% ${end}%`;
  });
  return `linear-gradient(135deg, ${stops.join(", ")})`;
}
const root = path.resolve(__dirname, "../.."),
  profile = path.join(root, ".cache/icons/profile");
fs.mkdirSync(profile, { recursive: true });
app.setPath("userData", profile);
app.setPath("sessionData", profile);
app
  .whenReady()
  .then(async () => {
    const font = fs
      .readFileSync(
        path.join(
          root,
          "node_modules/@fontsource/dm-serif-display/files/dm-serif-display-latin-400-normal.woff2",
        ),
      )
      .toString("base64");
    const win = new BrowserWindow({
      show: false,
      width: 512,
      height: 512,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      webPreferences: { backgroundThrottling: false },
    });
    await win.loadURL(
      "data:text/html;charset=utf-8," +
        encodeURIComponent(
          `<style>
            @font-face { font-family: mark; src: url(data:font/woff2;base64,${font}); }
            * { box-sizing: border-box; }
            html, body { margin: 0; width: 512px; height: 512px; overflow: hidden; background: transparent; }
            .mark {
              width: 512px;
              height: 512px;
              border-radius: 128px;
              overflow: hidden;
              background: ${stripes(themeSecondary)};
            }
            .glyph {
              width: 512px;
              height: 512px;
              background: ${stripes(themePrimary)};
              background-clip: text;
              -webkit-background-clip: text;
              color: transparent;
              -webkit-text-stroke: 14px #f1f3eb;
              paint-order: stroke fill;
              display: flex;
              align-items: center;
              justify-content: center;
              font: 410px/1 mark, serif;
              letter-spacing: -32px;
              padding: 0 32px 43px 0;
            }
          </style><div class="mark"><span class="glyph">W.</span></div>`,
        ),
    );
    await win.webContents.executeJavaScript(
      "document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))",
    );
    const image = await win.capturePage();
    fs.mkdirSync(path.join(root, "build"), { recursive: true });
    fs.writeFileSync(path.join(root, "public/app-icon.png"), image.toPNG());
    fs.writeFileSync(
      path.join(root, "public/tray.png"),
      image.resize({ width: 32, height: 32, quality: "best" }).toPNG(),
    );
    const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256],
      header = Buffer.alloc(6 + sizes.length * 16),
      images = [];
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(sizes.length, 4);
    let offset = header.length;
    sizes.forEach((size, i) => {
      const png = image
          .resize({ width: size, height: size, quality: "best" })
          .toPNG(),
        entry = 6 + i * 16;
      header[entry] = header[entry + 1] = size === 256 ? 0 : size;
      header.writeUInt16LE(1, entry + 4);
      header.writeUInt16LE(32, entry + 6);
      header.writeUInt32LE(png.length, entry + 8);
      header.writeUInt32LE(offset, entry + 12);
      offset += png.length;
      images.push(png);
    });
    fs.writeFileSync(
      path.join(root, "build/app.ico"),
      Buffer.concat([header, ...images]),
    );
    console.log("W. application and tray icons generated.");
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
