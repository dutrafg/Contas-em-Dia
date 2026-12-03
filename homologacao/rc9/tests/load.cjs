const vm = require("node:vm");
const fs = require("node:fs");
const { webcrypto } = require("node:crypto");
const { TextEncoder, TextDecoder } = require("node:util");
module.exports = function load(path, exportsOverride) {
  const source = fs
    .readFileSync(path, "utf8")
    .split("<script>")[1]
    .split("</script>")[0];
  const storage = new Map();
  const auditExports =
    exportsOverride ??
    "auditAsync,auditSync,initial,validate,formatCents,financialSnapshot,balanceCents,sumCents,usedCents,availableTodayCents,projectedBalanceCents,monthlyExpenseIndex,decimalCents,localISODate,isISODate,portfolioPosition,changePortfolioEvent,savePortfolioAccount,budgetPeriods,budgetSnapshot,weeklyLimit,collectAlerts,renameCategory,removeLimit,buildFinancialReport,reportCsv,reportPreset,value,realized,sum,used,projectedBalance,createWriter";
  const context = {
    webcrypto,
    crypto: webcrypto,
    TextEncoder,
    TextDecoder,
    btoa,
    atob,
    structuredClone,
    DOMException,
    performance,
    setTimeout,
    clearTimeout,
    console,
    localStorage: {
      getItem: (k) => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
      key: (n) => [...storage.keys()][n] ?? null,
      get length() {
        return storage.size;
      },
    },
  };
  const withoutBoot = (code) => {
    const marker = code.indexOf("// CED_RUNTIME_BOOT");
    return marker < 0
      ? code.replace(/^[ \t]*void boot\(\).+\n/m, "")
      : code.slice(0, marker);
  };
  if (process.env.CED_COVERAGE_SOURCE) {
    Object.assign(context, require("../src/domain/index.mjs"));
    const paths = require("../src/ordem.json");
    vm.createContext(context);
    for (const name of paths) {
      const filename = require("node:path").join(__dirname, "..", name);
      const code = withoutBoot(fs.readFileSync(filename, "utf8"));
      vm.runInContext(code, context, { filename });
    }
    vm.runInContext("globalThis.api = {" + auditExports + "};", context);
  } else {
    vm.runInNewContext(
      withoutBoot(source).replace(/\}\)\(\);\s*$/, "") +
        "\n globalThis.api = {" +
        auditExports +
        "};\n})();",
      context,
      { filename: path },
    );
  }
  return context.api;
};
