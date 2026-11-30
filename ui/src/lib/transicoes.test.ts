import { describe, expect, it } from "vitest";
import { deslizar, esmaecer } from "./transicoes";

const elemento = (estilo = "") => {
  const el = document.createElement("div");
  el.setAttribute("style", estilo);
  document.body.append(el);
  return el;
};

describe("transições pela thread principal", () => {
  // O motivo de existirem: com `css`, o Svelte entrega a animação ao compositor, e no WebKitGTK
  // com o renderizador DMABUF o elemento aparece pronto, some e só então entra (a piscada).
  it("não usam css (não vão ao compositor)", () => {
    expect(esmaecer(elemento()).css).toBeUndefined();
    expect(deslizar(elemento(), { y: 12 }).css).toBeUndefined();
    expect(esmaecer(elemento()).tick).toBeTypeOf("function");
  });

  it("esmaecer vai da transparência à opacidade do elemento e limpa o estilo no fim", () => {
    const el = elemento("opacity: 0.8");
    const { tick } = esmaecer(el);
    tick!(0, 1);
    expect(el.style.opacity).toBe("0");
    tick!(0.5, 0.5);
    expect(Number(el.style.opacity)).toBeCloseTo(0.4);
    tick!(1, 0);
    expect(el.style.opacity).toBe("0.8");
  });

  it("deslizar desloca e esmaece; no fim, o transform próprio do elemento volta", () => {
    const el = elemento();
    const { tick } = deslizar(el, { x: 16 });
    tick!(0, 1);
    expect(el.style.transform).toBe("translate(16px, 0px)");
    expect(el.style.opacity).toBe("0");
    tick!(0.5, 0.5);
    expect(el.style.transform).toBe("translate(8px, 0px)");
    tick!(1, 0);
    expect(el.style.transform).toBe("");
    expect(el.style.opacity).toBe("");
  });

  it("deslizar compõe com o transform que o elemento já tem e aceita rem", () => {
    const el = elemento();
    el.getBoundingClientRect = () => new DOMRect();
    const original = window.getComputedStyle;
    window.getComputedStyle = ((alvo: Element) =>
      alvo === el
        ? ({ transform: "matrix(1, 0, 0, 1, 0, -10)", opacity: "1" } as CSSStyleDeclaration)
        : original(alvo)) as typeof window.getComputedStyle;
    try {
      const { tick } = deslizar(el, { y: -0.5, unidade: "rem" });
      tick!(0, 1);
      expect(el.style.transform).toBe("matrix(1, 0, 0, 1, 0, -10) translate(0rem, -0.5rem)");
    } finally {
      window.getComputedStyle = original;
    }
  });
});
