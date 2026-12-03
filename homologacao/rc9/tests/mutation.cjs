// Altera somente cópias temporárias e exige falha no caso financeiro esperado.
const assert = require("node:assert/strict");
const cp = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(
  path.join(root, "dist/Contas-em-Dia-v1.7.0-RC15-Homologacao.html"),
  "utf8",
);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ced-mutacao-"));
const cases = [
  [
    "sinal de aporte e despesa",
    'item.type === "entrada" ? item.cents : -item.cents',
    "item.cents",
    "Oráculo independente BigInt",
  ],
  [
    "inclusão na data limite",
    "if (item.date <= forecastDate)",
    "if (item.date < forecastDate)",
    "Oráculo independente BigInt",
  ],
  [
    "centavos do maior inteiro seguro",
    "const signed = BigInt(cents);",
    "const signed = BigInt(cents === Number.MAX_SAFE_INTEGER ? cents - 1 : cents);",
    "Formatação PT-BR exata",
  ],
];
cases.push(
  [
    "relatório perde a última data",
    "item.date <= lastDay",
    "item.date < lastDay",
    "Oráculo independente de relatório",
    "report",
  ],
  [
    "relatório duplica aporte",
    "snapshot.investimento +",
    "snapshot.investimento * 2;",
    "Oráculo independente de relatório",
    "report",
  ],
  [
    "relatório inverte saída",
    'item.type === "entrada" ? item.cents : -item.cents',
    "item.cents",
    "Oráculo independente de relatório",
    "report",
  ],
);
const outcomes = [];
try {
  for (const [name, original, mutation, test, suite = "finance"] of cases) {
    assert(html.includes(original), "Alvo de mutação indisponível: " + name);
    const file = path.join(dir, "mutant.html");
    fs.writeFileSync(file, html.replace(original, mutation));
    const run = cp.spawnSync(
      process.execPath,
      ["--test", "--test-name-pattern=" + test, "tests/" + suite + ".test.cjs"],
      {
        cwd: root,
        encoding: "utf8",
        env: { ...process.env, CED_MUTATION_HTML: file },
      },
    );
    assert.equal(run.status, 1, run.stdout + "\n" + run.stderr);
    assert(
      run.stdout
        .split("\n")
        .some((line) => line.includes("✖") && line.includes(test)),
      run.stdout,
    );
    outcomes.push({ name, test, status: "detectada" });
  }
  console.log(JSON.stringify(outcomes, null, 2));
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
