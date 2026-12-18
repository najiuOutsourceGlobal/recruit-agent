import { readFileSync } from "node:fs";
import { parse } from "yaml";

export interface Passage {
  id: string;
  keywords: string[];
  answer: string;
}

/**
 * Keyword search over approved answers. Good enough for the demo;
 * TODO(pgvector): replace with embedding search in Postgres once the knowledge base grows.
 */
export class KnowledgeBase {
  constructor(private readonly passages: Passage[]) {}

  static fromFile(path: string): KnowledgeBase {
    return new KnowledgeBase(parse(readFileSync(path, "utf8")) as Passage[]);
  }

  search(query: string, limit = 3): { id: string; answer: string }[] {
    const words = new Set(query.toLowerCase().match(/[a-z]+/g) ?? []);
    return this.passages
      .map((p) => ({ p, score: p.keywords.filter((k) => k.split(" ").every((w) => words.has(w))).length }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ p }) => ({ id: p.id, answer: p.answer }));
  }
}
