// Gera o HTML único e a distribuição offline, com a mesma fonte RC15.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const write = (name, contents) =>
  fs.writeFileSync(path.join(root, name), contents);
// Agrupa módulos ES do domínio dentro do escopo privado do HTML autônomo.
const { buildSync } = require("esbuild");
const domain = buildSync({
  absWorkingDir: root,
  entryPoints: ["src/domain/index.mjs"],
  bundle: true,
  format: "iife",
  globalName: "CED_DOMAIN",
  write: false,
  legalComments: "inline",
}).outputFiles[0].text;
const order = JSON.parse(read("src/ordem.json"));
const js =
  "(() => {\n" +
  domain +
  "const {cashDelta,reportedType,movementKinds}=CED_DOMAIN;\n" +
  order.map(read).join("\n") +
  "})();\n";
const template = read("index.html");
const css = read("src/styles/app.css") + "\n" + read("src/styles/palettes.css");
// A distribuição UMD é incorporada no mesmo arquivo para exportar offline.
const pdfLibrary = read("node_modules/jspdf/dist/jspdf.umd.min.js").replace(
  /<\/script/gi,
  "<\\/script",
);
const pdfFonts = Object.fromEntries(
  ["Regular", "Bold"].map((name) => [
    name,
    read("assets/pdf-fonts/" + name + ".base64").replace(/\s/g, ""),
  ]),
);
const html = template
  .replace("<!-- styles -->", () => "<style>" + css + "</style>")
  .replace(
    "<!-- script -->",
    () =>
      "<script>" +
      js +
      "</script><script>" +
      pdfLibrary +
      "</script><script>globalThis.cedPdfFonts=" +
      JSON.stringify(pdfFonts) +
      ";</script>",
  );
fs.mkdirSync(path.join(root, "dist/pwa"), { recursive: true });
write(
  "dist/Contas-em-Dia-v1.7.0-RC15-Homologacao.html",
  html.replace("<!-- manifest -->", ""),
);
const pwa = html.replace(
  "<!-- manifest -->",
  '<link rel="manifest" href="./manifest.webmanifest"><link rel="icon" href="./icon.svg">',
);
write("dist/pwa/index.html", pwa);
for (const name of fs.readdirSync(path.join(root, "public"))) {
  if (name !== "sw.js")
    fs.copyFileSync(
      path.join(root, "public", name),
      path.join(root, "dist/pwa", name),
    );
}
const digest = crypto
  .createHash("sha256")
  .update(pwa)
  .update(read("public/sw.js"));
for (const name of fs.readdirSync(path.join(root, "public")).sort()) {
  if (name !== "sw.js")
    digest.update(fs.readFileSync(path.join(root, "public", name)));
}
write(
  "dist/pwa/sw.js",
  read("public/sw.js").replace(
    "__BUILD_HASH__",
    digest.digest("hex").slice(0, 20),
  ),
);
