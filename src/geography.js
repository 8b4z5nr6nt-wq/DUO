import Ajv from "ajv";
import schema from "../schemas/geography-cards.schema.json" with { type: "json" };

const validate = new Ajv().compile(schema);
export function parseGeography(raw) {
  if (raw?.format !== "geography-cards" || raw.version !== 1)
    throw Error(
      "地理総合用の教材JSON（geography-cards、version 1）を選んでください。",
    );
  if (!validate(raw)) {
    const path = validate.errors[0].instancePath;
    throw Error(
      `地理教材の番号・セクション・種類・問題・答えを確認してください。${path ? `（${path}）` : ""}`,
    );
  }

  return raw.cards.map((card) => ({
    kind: card.kind === "term" ? "word" : "sentence",
    number: card.number,
    section: card.section,
    en: card.question,
    ja: card.answer,
    aliasesJa: card.aliases?.map((answer) => answer.trim()) ?? [],
  }));
}
