// Gera o HTML único de homologação a partir dos mesmos módulos do PWA.
const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");

// Incorpora o JavaScript sem compactar, mantendo comentários legíveis para revisão.
async function buildHtml() {
  const root = path.resolve(__dirname, "..");
  const result = await esbuild.build({
    entryPoints: [path.join(root, "src/main.js")],
    bundle: true,
    write: false,
    format: "iife",
    target: "es2020",
    minify: false,
    loader: { ".css": "empty" },
    define: { "import.meta.env.BASE_URL": '"./"' },
  });
  const js = result.outputFiles[0].text.replaceAll("</script>", "<\\/script>");
  const css = fs.readFileSync(path.join(root, "src/style.css"), "utf8");
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#13211d"><title>Contas em Dia v1.6.8 — Teste completo</title><style>${css}</style></head><body><div id="app"></div><script>${js}</script></body></html>`;
  fs.writeFileSync(
    path.join(root, "Contas-em-Dia-v1.6.8-Teste-Completo.html"),
    html,
  );
}

buildHtml().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
