import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { supportsPwaOrigin } from "../src/core/pwa.js";

// Impede registro inválido em arquivos locais e HTTP fora de localhost.
test("PWA só é suportado em HTTPS ou localhost", () => {
  assert.equal(
    supportsPwaOrigin({
      protocol: "https:",
      hostname: "app.exemplo",
      origin: "https://app.exemplo",
    }),
    true,
  );
  assert.equal(
    supportsPwaOrigin({
      protocol: "http:",
      hostname: "localhost",
      origin: "http://localhost",
    }),
    true,
  );
  assert.equal(
    supportsPwaOrigin({
      protocol: "http:",
      hostname: "192.168.0.2",
      origin: "http://192.168.0.2",
    }),
    false,
  );
  assert.equal(
    supportsPwaOrigin({ protocol: "content:", hostname: "", origin: "null" }),
    false,
  );
});

// Evita que os endereços absolutos que quebram hospedagens em subpastas voltem.
test("manifesto e service worker usam caminhos relativos ao PWA", () => {
  const manifest = JSON.parse(
    fs.readFileSync(new URL("../public/manifest.webmanifest", import.meta.url)),
  );
  const worker = fs.readFileSync(
    new URL("../public/sw.js", import.meta.url),
    "utf8",
  );
  const html = fs.readFileSync(
    new URL("../index.html", import.meta.url),
    "utf8",
  );
  const main = fs.readFileSync(
    new URL("../src/main.js", import.meta.url),
    "utf8",
  );

  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.icons[0].src, "./icon.svg");
  assert.match(html, /href="\.\/manifest\.webmanifest"/);
  assert.match(main, /import\.meta\.env\.BASE_URL/);
  assert.match(worker, /new URL\("\.\/", self\.location\.href\)/);
  assert.match(worker, /APP_PATH/);
});
