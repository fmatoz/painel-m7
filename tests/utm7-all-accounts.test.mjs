import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Roda o código dos nós gerados, como o n8n faria.
const sdk = readFileSync(new URL("../n8n/utm7-vps-api.workflow.js", import.meta.url), "utf8");
const jsOf = (id) =>
  JSON.parse(/"jsCode":("(?:[^"\\]|\\.)*")/.exec(sdk.split("\n").find((l) => l.startsWith(`const ${id}=`)))[1]);
const run = (id, nodes, input = {}) =>
  new Function("$", "$input", jsOf(id))(
    (name) => {
      if (!nodes[name]) throw Error("Node not executed: " + name);
      return { first: () => ({ json: nodes[name][0] }), all: () => nodes[name].map((json) => ({ json })) };
    },
    { first: () => ({ json: input }) },
  );
const day = "2026-12-18";
const connections = [{ id: "c1", name: "CONTA 01" }, { id: "c2", name: "CONTA 02" }];
const offer = { id: "o", name: "Oferta", tracking_names: [], campaign_ids: [], active: true, cost_per_sale: 0 };
const report = (id, spend) => ({
  synced_at: "2026-12-18T12:00:00Z",
  payload: { adsets: [{ id: id + "1", campaign: { id } }], daily: [{ campaign_id: id, adset_id: id, ad_id: id, date_start: day, spend }] },
});
const base = (connection_id) => ({
  "Identificar usuário autenticado": [{ payload: { action: "dashboard", connection_id, since: day, until: day } }],
  "Consultar armazenamento UTM7": [{ response: { ok: true, data: { offers: [offer], connections, report: report("120000000001", "10") } } }],
});
const accounts = () => ({
  ...base("all"),
  "Listar contas": connections.map((c) => ({ connection_id: c.id, name: c.name })),
  "Ler relatório de cada conta": [
    { response: { ok: true, data: { report: report("120000000001", "10") } } },
    { response: { ok: true, data: { report: report("120000000002", "25") } } },
  ],
});

test("fluxo: escolhe o caminho de todas as contas só no painel", () => {
  const route = (nodes) => run("choose", nodes, nodes["Consultar armazenamento UTM7"][0])[0].json.route;
  assert.equal(route(base("all")), 5);
  assert.equal(route(base("c1")), 0);
  const none = base("all");
  none["Consultar armazenamento UTM7"][0].response.data.connections = [];
  assert.equal(route(none), 0);
});
test("fluxo: soma as contas e mantém a conta única como era", () => {
  const all = run("aggregate", accounts(), { valueRanges: [] })[0].json.response.data;
  assert.ok(Math.abs(all.totals.spend - 35 / (1 - 0.1215)) < 1e-9);
  assert.equal(all.accounts.length, 2);
  const one = run("aggregate", base("c1"), { valueRanges: [] })[0].json.response.data;
  assert.ok(Math.abs(one.totals.spend - 10 / (1 - 0.1215)) < 1e-9);
  assert.equal(one.accounts, undefined);
});
test("fluxo: conta que não pôde ser lida vira erro, nunca soma parcial", () => {
  const nodes = accounts();
  nodes["Ler relatório de cada conta"][1] = { error: "timeout" };
  const { response } = run("aggregate", nodes, { valueRanges: [] })[0].json;
  assert.equal(response.ok, false);
  assert.equal(response.status, 503);
});

test("fluxo: nenhuma expressão tem }} colado antes do fim, que o n8n leria como encerramento", () => {
  const strings = [...sdk.matchAll(/expr\(("(?:[^"\\]|\\.)*")\)/g)].map((m) => JSON.parse(m[1]));
  assert.ok(strings.length > 10);
  for (const s of strings)
    for (const part of s.split("{{").slice(1)) {
      const code = part.slice(0, part.indexOf("}}"));
      assert.doesNotThrow(() => new Function("$", "$json", "$response", `return (${code})`), s);
    }
});
