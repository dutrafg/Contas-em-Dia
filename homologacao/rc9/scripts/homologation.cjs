// Valida o manifesto e associa as evidências ao commit e ao HTML do preview.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const required = require("./required-browser-checks.json");
const statuses = new Set([
  "aprovado",
  "falhou",
  "bloqueado",
  "não executado",
  "informativo",
]);
const manualChecks = new Set([
  "Seletor nativo de arquivo para backup automático",
  "Instalação física Windows e Android",
]);

function validateEvidence(evidence, expected) {
  const issues = [];
  if (
    !evidence ||
    !Array.isArray(evidence.checks) ||
    typeof evidence.browser !== "string" ||
    !evidence.browser.trim() ||
    evidence.commit !== expected.commit ||
    evidence.buildSha256 !== expected.buildSha256
  ) {
    return [
      {
        name: "Proveniência",
        status: "falhou",
        reason: "Evidência ausente ou commit/build incompatível.",
      },
    ];
  }
  if (evidence.error)
    issues.push({
      name: "Executor E2E",
      status: "falhou",
      reason: evidence.error,
    });
  const seen = new Set();
  for (const check of evidence.checks) {
    const name = check?.name;
    if (
      !required.includes(name) ||
      seen.has(name) ||
      !statuses.has(check?.status) ||
      !("observed" in (check || {}))
    ) {
      issues.push({
        name: name || "Check inválido",
        status: "falhou",
        reason: "Check desconhecido, duplicado ou inválido.",
      });
      continue;
    }
    seen.add(name);
    if (manualChecks.has(name) && check.status === "aprovado") {
      issues.push({
        name,
        status: "bloqueado",
        reason:
          "O runner headless não comprova esta etapa. É necessária evidência manual independente.",
      });
    } else if (check.status !== "aprovado") {
      issues.push({
        name,
        status: check.status,
        reason: check.reason || check.observed?.reason,
      });
    }
  }
  for (const name of required)
    if (!seen.has(name)) issues.push({ name, status: "não executado" });
  return issues;
}

if (require.main === module) {
  const directory = process.env.CED_BROWSER_EVIDENCE || "browser-results";
  let unresolved;
  try {
    const expected = {
      commit:
        process.env.CED_QA_COMMIT ||
        require("node:child_process")
          .execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" })
          .trim(),
      buildSha256: crypto
        .createHash("sha256")
        .update(
          fs.readFileSync(process.env.CED_QA_BUILD || "dist/pwa/index.html"),
        )
        .digest("hex"),
    };
    unresolved = validateEvidence(
      JSON.parse(fs.readFileSync(path.join(directory, "browser.json"), "utf8")),
      expected,
    );
  } catch (error) {
    unresolved = [
      { name: "Proveniência", status: "falhou", reason: error.message },
    ];
  }
  const gate = {
    status: unresolved.length ? "bloqueado" : "aprovado",
    unresolved,
  };
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(
    path.join(directory, "homologation.json"),
    JSON.stringify(gate, null, 2) + "\n",
  );
  console.log(JSON.stringify(gate, null, 2));
  if (unresolved.length) process.exitCode = 1;
}
module.exports = { validateEvidence };
