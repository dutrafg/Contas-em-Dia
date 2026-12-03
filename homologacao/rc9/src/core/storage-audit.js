async function auditFinancialDB() {
  const results = [];
  const name = "ced-test-" + newId(),
    migrationName = name + "-migration";
  let a, b, legacy, upgraded;
  const run = async (id, fn) => {
    try {
      await fn();
      results.push(
        result("armazenamento", id, "ok", "IndexedDB real em banco sintético"),
      );
    } catch (e) {
      results.push(result("armazenamento", id, "fail", e.name || "Error"));
    }
  };
  const expect = (ok) => {
    if (!ok) throw Error("Resultado divergente");
  };
  try {
    a = await openFinancialDB(name);
    b = await openFinancialDB(name);
    const d = validate(initial());
    await run("IDB inicialização sintética", async () => {
      await financialTransaction((_, s) => s.put(d, "current"), a);
      expect((await financialTransaction((x) => x, a)).revision === 0);
    });
    await run("IDB escrita concorrente", async () => {
      const x = structuredClone(d),
        y = structuredClone(d);
      x.items.push({
        id: "x",
        title: "Teste",
        category: "Outros",
        type: "entrada",
        cents: 100,
        date: "2026-01-01",
        status: "realizado",
      });
      y.items.push({ ...x.items[0], id: "y" });
      const settled = await Promise.allSettled([
        commitIndexedDB(x, {}, a),
        commitIndexedDB(y, {}, b),
      ]);
      expect(settled.filter((v) => v.status === "fulfilled").length === 1);
      const state = await financialTransaction((x) => x, a);
      expect(state.items.length === 1 && state.revision === 1);
    });
    await run("IDB abort preserva estado", async () => {
      try {
        await financialTransaction((x, s) => {
          s.put({ ...x, revision: 999 }, "current");
          throw Error("abortar");
        }, a);
      } catch {}
      expect((await financialTransaction((x) => x, a)).revision === 1);
    });
    await run("IDB restauração atômica", async () => {
      const current = await financialTransaction((x) => x, a);
      const restored = { ...d, revision: current.revision };
      await commitIndexedDB(restored, { restore: true }, a);
      const state = await financialTransaction((x) => x, a);
      expect(state.items.length === 0 && state.revision === 2);
    });
    await run("IDB retenção de histórico", async () => {
      for (let i = 0; i < 7; i++) {
        let x = await financialTransaction((x) => x, a);
        await commitIndexedDB(x, {}, a);
      }
      const count = await new Promise((resolve, reject) => {
        const q = a.transaction("history").objectStore("history").count();
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => reject(q.error);
      });
      expect(count === 5);
    });
    await run("IDB registros e metadados separados", async () => {
      const raw = await new Promise((resolve, reject) => {
        const q = a.transaction("state").objectStore("state").get("head");
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => reject(q.error);
      });
      expect(
        raw && !Object.hasOwn(raw, "items") && Array.isArray(raw._itemOrder),
      );
    });
    await run("IDB histórico incremental reconstruído", async () => {
      let cur, entries;
      await financialTransaction(
        (x, _s, h) => {
          cur = x;
          const q = h.getAll();
          q.onsuccess = () => {
            entries = q.result.reverse();
          };
        },
        a,
        "readonly",
      );
      const h = reconstructHistory(cur, entries);
      expect(
        h.length === 5 &&
          h[0].revision === cur.revision - 1 &&
          h[4].revision === cur.revision - 5,
      );
    });
    await run("IDB migração v1 para v2 preserva original", async () => {
      legacy = await openFinancialDB(migrationName, 1);
      const old = validate({
        ...initial(),
        items: [
          {
            id: "b",
            title: "B",
            category: "Outros",
            type: "entrada",
            cents: 101,
            date: "2026-01-01",
            status: "realizado",
          },
          {
            id: "a",
            title: "A",
            category: "Outros",
            type: "saida",
            cents: 1,
            date: "2026-01-02",
            status: "realizado",
          },
        ],
      });
      await new Promise((resolve, reject) => {
        const tx = legacy.transaction("state", "readwrite");
        tx.objectStore("state").put(old, "current");
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
      legacy.close();
      legacy = null;
      upgraded = await openFinancialDB(migrationName);
      await financialTransaction((x, s, _h, _t, i) => {
        expect(i.legacy);
        s.put(validate(x), "current");
      }, upgraded);
      const migrated = await readFinancialCurrent(upgraded);
      expect(
        migrated.items.map((x) => x.id).join(",") === "b,a" &&
          balanceCents(migrated) === 100,
      );
      const preserved = await new Promise((resolve, reject) => {
        const q = upgraded
          .transaction("state")
          .objectStore("state")
          .get("legacy-v1");
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => reject(q.error);
      });
      expect(JSON.stringify(preserved) === JSON.stringify(old));
      upgraded.close();
      upgraded = await openFinancialDB(migrationName);
      expect((await readFinancialCurrent(upgraded)).items.length === 2);
    });
  } catch (e) {
    results.push(
      result(
        "armazenamento",
        "IDB testes transacionais",
        "fail",
        e.name || "Error",
      ),
    );
  } finally {
    a?.close();
    b?.close();
    legacy?.close();
    upgraded?.close();
    try {
      indexedDB.deleteDatabase(name);
      indexedDB.deleteDatabase(migrationName);
    } catch {}
  }
  return results;
}
