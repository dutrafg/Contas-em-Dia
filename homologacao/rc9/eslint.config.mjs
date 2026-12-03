// Valida fontes autorais e exclui saídas compiladas.
const rules = {
  "no-dupe-args": "error",
  "no-dupe-keys": "error",
  "no-unreachable": "error",
  "no-unsafe-finally": "error",
  "no-func-assign": "error",
  "no-debugger": "error",
  "no-with": "error",
};
export default [
  { ignores: ["dist/**", "browser-results/**", "node_modules/**"] },
  {
    files: ["src/**/*.js", "public/*.js", "tests/**/*.cjs", "scripts/**/*.cjs"],
    languageOptions: { ecmaVersion: "latest", sourceType: "script" },
    rules,
  },
  {
    files: ["src/**/*.mjs"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module" },
    rules,
  },
];
