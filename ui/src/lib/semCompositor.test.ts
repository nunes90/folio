// A regra das animações de entrada (CLAUDE.md): pela thread principal, nunca pelo compositor.
// No WebKitGTK com o renderizador DMABUF, uma animação de entrada entregue ao compositor começa
// com a camada no estado final (ou vazia): o elemento aparece pronto, some e só então entra.
import { describe, expect, it } from "vitest";

const componentes = import.meta.glob("../components/*.svelte", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const css = import.meta.glob("../*.css", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;

/** Animações que não são de entrada: giram ou ondulam sem parar, num elemento já na tela. */
const CONTINUAS = new Set(["girar", "onda"]);

describe("animações de entrada sem o compositor", () => {
  it("nenhum componente usa fade/fly do svelte/transition (use lib/transicoes)", () => {
    const usam = Object.entries(componentes)
      .filter(([, fonte]) => /import\s*\{[^}]*\b(fade|fly|scale|slide|blur)\b[^}]*\}\s*from\s*"svelte\/transition"/.test(fonte))
      .map(([arquivo]) => arquivo);
    expect(usam).toEqual([]);
  });

  it("nenhuma transição própria com css (use tick, como em lib/transicoes)", () => {
    const usam = Object.entries(componentes)
      .filter(([, fonte]) => /\bcss:\s*\(/.test(fonte))
      .map(([arquivo]) => arquivo);
    expect(usam).toEqual([]);
  });

  it("nenhum @keyframes de entrada", () => {
    const fontes = { ...componentes, ...css };
    const entradas = Object.entries(fontes).flatMap(([arquivo, fonte]) =>
      [...fonte.matchAll(/@keyframes\s+([\w-]+)/g)]
        .map((m) => m[1])
        .filter((nome) => !CONTINUAS.has(nome))
        .map((nome) => `${arquivo}: ${nome}`),
    );
    expect(entradas).toEqual([]);
  });
});
