import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { metaErrorText } from "../src/lib/utm7-meta-error.mjs";
import { staleAccounts, syncFailure } from "../src/lib/utm7-sync.mjs";

const outage = { message: "Service temporarily unavailable", type: "OAuthException", is_transient: false, code: 2 };
const expired = { message: "Session has expired", type: "OAuthException", code: 190 };

test("queda da Meta vira aviso temporário e tenta de novo em 2 minutos", () => {
  for (const raw of [outage, "timeout of 20000ms exceeded", { message: "timeout", code: "ECONNABORTED" }]) {
    const f = syncFailure(metaErrorText(raw));
    assert.equal(f.temporary, true);
    assert.equal(f.retryMs, 120000);
  }
  assert.equal(syncFailure("O UTM7 está indisponível. Tente novamente em instantes.").temporary, true);
});
test("token vencido continua mostrando o motivo real", () => {
  const f = syncFailure(metaErrorText(expired));
  assert.equal(f.temporary, false);
  assert.equal(f.text, "Meta: Session has expired");
});

const sdk = readFileSync(new URL("../n8n/utm7-vps-api.workflow.js", import.meta.url), "utf8");
const line = sdk.split("\n").find((l) => l.startsWith("const pack="));
const js = JSON.parse(/"jsCode":("(?:[^"\\]|\\.)*")/.exec(line)[1]);
function run(results, input) {
  const $ = (name) => {
    if (name === "Identificar usuário autenticado")
      return { first: () => ({ json: { user_id: "u", payload: { connection_id: "c", since: "a", until: "b" } } }) };
    const rows = results[name];
    if (!rows) throw Error("Node not executed");
    // Like n8n: without an index, all() reads the output wired to this node, the empty error one.
    return {
      all: (output = 1) => rows.filter((r) => (output === 1) === (typeof r.error === "string")).map((json) => ({ json })),
      first: () => ({ json: rows[0] }),
    };
  };
  return new Function("$", "$input", js)($, { first: () => ({ json: input }) })[0].json.payload;
}
const names = ["Consultar conjuntos e anúncios", "Consultar métricas por dia", "Consultar período campaign", "Consultar período adset", "Consultar período ad"];
const full = () => ({ "Consultar conta Meta": [{ id: "act_1", currency: "BRL" }], ...Object.fromEntries(names.map((n) => [n, [{ data: [{ n }] }]])) });

test("pack: salva quando tudo responde", () => {
  const p = run(full(), { data: [] });
  assert.equal(p.error, undefined);
  assert.equal(p.daily.length, 1);
  assert.equal(p.period.ad.length, 1);
});
test("pack: relatório recusado ou tempo esgotado nunca salva dado parcial", () => {
  const r = full();
  r[names[1]] = [{ error: outage }];
  for (const n of names.slice(2)) delete r[n];
  assert.match(run(r, { error: outage }).error, /fora do ar/);
  const t = { "Consultar conta Meta": [{ id: "act_1" }] };
  assert.match(run(t, { error: "timeout of 20000ms exceeded" }).error, /fora do ar/);
  assert.match(run(t, {}).error, /fora do ar/);
});

test("todas as contas: só as atrasadas ou sem relatório sincronizam sozinhas", () => {
  const now = Date.parse("2026-12-18T15:00:00Z");
  const list = [
    { name: "nova", synced_at: "2026-12-18T14:55:00Z" },
    { name: "velha", synced_at: "2026-12-18T14:49:00Z" },
    { name: "faltando", synced_at: null },
  ];
  assert.deepEqual(staleAccounts(list, now).map((a) => a.name), ["velha", "faltando"]);
});
