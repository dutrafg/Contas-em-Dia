import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// Inspeção independente: banco separado e SW desativado; não substitui a PWA.
const destino = resolve(process.argv[2] ?? 'Contas-em-Dia-R100-INDEPENDENTE.html');
const pasta = await mkdtemp(join(tmpdir(), 'ced-inspecao-'));
try {
  await build({
    configFile: false,
    publicDir: false,
    resolve: { alias: { '@': resolve('src') } },
    plugins: [
      react(),
      {
        name: 'inspecao-local',
        resolveId(id) {
          if (id === 'virtual:pwa-register') return '\0inspecao-pwa';
        },
        load(id) {
          if (id === '\0inspecao-pwa')
            return 'export const registerSW = () => async () => {};';
        },
        transform(code, id) {
          if (id.endsWith('/data/database/schema.ts'))
            return code.replaceAll('ContasEmDia2027DB', 'ContasEmDia2027InspecaoR80DB');
        },
      },
    ],
    build: {
      outDir: pasta,
      target: 'es2022',
      cssCodeSplit: false,
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  });
  const assets = join(pasta, 'assets');
  const nomes = await readdir(assets);
  const js = await readFile(
    join(
      assets,
      nomes.find((n) => n.endsWith('.js'))
    ),
    'utf8'
  );
  const css = await readFile(
    join(
      assets,
      nomes.find((n) => n.endsWith('.css'))
    ),
    'utf8'
  );
  const icon = (await readFile('public/icons/icon-192.svg')).toString('base64');
  const html = (await readFile(join(pasta, 'index.html'), 'utf8'))
    .replace(
      /<script\b[^>]*src="[^"]+"[^>]*><\/script>/,
      () =>
        '<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script>'
    )
    .replace(/<link\b[^>]*rel="stylesheet"[^>]*>/, () => '<style>' + css + '</style>')
    .replaceAll('/icons/icon-192.svg', 'data:image/svg+xml;base64,' + icon)
    .replace(
      '<title>Contas em Dia 2.0 — Edição 2027</title>',
      '<title>Contas em Dia — Inspeção R100 (banco isolado)</title>'
    );
  if (
    !html.includes('ContasEmDia2027InspecaoR80DB') ||
    html.includes('ContasEmDia2027DB')
  )
    throw new Error('Banco de inspeção não isolado');
  await writeFile(destino, html);
  console.log(destino);
} finally {
  await rm(pasta, { recursive: true, force: true });
}
