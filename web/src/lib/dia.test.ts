import { test } from "node:test";
import assert from "node:assert/strict";
import type { Dose } from "./api.ts";
import {
  agruparBlocos, blocoAtual, estadoDose, iconeDoBloco, prazoPassagem, progresso, proximoBloco,
} from "./dia.ts";

let n = 0;
const dose = (horario: string, hora: string, status: Dose["status"] = "pendente", nome = `R${++n}`): Dose => ({
  dose_id: nome, remedio: nome, dose: "1 comprimido", instrucao: null,
  horario_id: horario, horario, hora, status, adiada: false, pode_adiar: true,
});

const doses = [
  dose("Café", "08:00:00", "tomada"), dose("Café", "08:00:00"),
  dose("Jejum", "06:00:00", "tomada"),
  dose("Almoço", "12:00:00"), dose("Dormir", "22:00:00"),
];
const H = (h: number, m = 0) => h * 60 + m;

test("agrupa e ordena por hora", () => {
  assert.deepEqual(agruparBlocos(doses).map((b) => b.horario), ["Jejum", "Café", "Almoço", "Dormir"]);
});

test("bloco atual: primeiro com falta cuja hora passou", () => {
  const b = agruparBlocos(doses);
  assert.equal(blocoAtual(b, H(9))?.horario, "Café");
  assert.equal(blocoAtual(b, H(13))?.horario, "Café"); // Café ainda tem falta
});

test("bloco atual: antes de tudo, é o próximo com falta", () => {
  assert.equal(blocoAtual(agruparBlocos(doses), H(5))?.horario, "Café");
  const tudoTomado = agruparBlocos([dose("A", "08:00:00", "tomada")]);
  assert.equal(blocoAtual(tudoTomado, H(9)), null);
});

test("progresso", () => {
  assert.deepEqual(progresso(agruparBlocos(doses)), { tomadas: 2, total: 5, faltam: 3 });
});

test("estado no resumo", () => {
  const b = agruparBlocos([...doses, dose("Tarde", "16:00:00", "esquecida")]);
  const atual = blocoAtual(b, H(13));
  const almoco = b.find((x) => x.horario === "Almoço")!;
  const cafe = b.find((x) => x.horario === "Café")!;
  assert.equal(estadoDose(cafe.doses[0], cafe, atual, H(13)), "tomou");
  assert.equal(estadoDose(cafe.doses[1], cafe, atual, H(13)), "mais_tarde"); // é o atual
  assert.equal(estadoDose(almoco.doses[0], almoco, atual, H(13)), "nao_tomou"); // passou e não é o atual
  const tarde = b.find((x) => x.horario === "Tarde")!;
  assert.equal(estadoDose(tarde.doses[0], tarde, atual, H(13)), "nao_tomou"); // esquecida
  const dormir = b.find((x) => x.horario === "Dormir")!;
  assert.equal(estadoDose(dormir.doses[0], dormir, atual, H(13)), "mais_tarde");
});

test("prazo de passagem: 1 h ou o próximo bloco, o que vier antes", () => {
  const b = agruparBlocos([dose("Café", "08:00:00"), dose("Meio", "08:30:00"), dose("Almoço", "12:00:00")]);
  assert.equal(prazoPassagem(b[0], proximoBloco(b, b[0])), "8:30");
  assert.equal(prazoPassagem(b[1], proximoBloco(b, b[1])), "9:30");
  assert.equal(prazoPassagem(b[2], proximoBloco(b, b[2])), "13:00");
});

test("ícone pelo nome, sem acento e sem caixa", () => {
  assert.equal(iconeDoBloco("CAFÉ da manhã"), "coffee");
  assert.equal(iconeDoBloco("Almoco"), "sun");
  assert.equal(iconeDoBloco("Antes de dormir"), "moon");
  assert.equal(iconeDoBloco("Lanche"), "pill");
});

import { comArtigo } from "./dia.ts";
test("artigo do bloco", () => {
  assert.equal(comArtigo("Almoço"), "o Almoço");
  assert.equal(comArtigo("Tarde"), "a Tarde");
  assert.equal(comArtigo("Antes de dormir"), "o horário Antes de dormir");
});
