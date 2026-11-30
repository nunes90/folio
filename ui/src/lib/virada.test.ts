import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DURACOES } from "./animacao";
import { preferencias } from "./preferencias.svelte";
import { animarVirada, cancelarVirada, estiloDaVirada } from "./virada";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "performance"] });
});
afterEach(() => {
  cancelarVirada();
  vi.useRealTimers();
  preferencias.movimento = "sistema";
  vi.restoreAllMocks();
});

describe("estiloDaVirada", () => {
  it("deslizar: a página nova vem, de leve, do lado do avanço", () => {
    expect(estiloDaVirada("deslizar", "direita", 0)).toMatchObject({ transform: "translateX(3%)", opacity: "0" });
    expect(estiloDaVirada("deslizar", "esquerda", 0)).toMatchObject({ transform: "translateX(-3%)" });
    expect(estiloDaVirada("deslizar", "direita", 1)).toMatchObject({ transform: "translateX(0%)", opacity: "1" });
  });

  it("virar: gira a partir da lombada (esquerda ao avançar, direita ao voltar)", () => {
    const avancar = estiloDaVirada("virar", "direita", 0)!;
    expect(avancar.transformOrigin).toBe("left center");
    expect(avancar.transform).toBe("perspective(1600px) rotateY(-60deg)");
    expect(avancar.opacity).toBe("0.3");
    expect(estiloDaVirada("virar", "esquerda", 0)!.transformOrigin).toBe("right center");
    expect(estiloDaVirada("virar", "direita", 1)!.transform).toBe("perspective(1600px) rotateY(0deg)");
  });

  it("no meio do caminho, entre o começo e o fim", () => {
    expect(estiloDaVirada("deslizar", "direita", 0.5)).toMatchObject({ transform: "translateX(1.5%)", opacity: "0.5" });
    expect(estiloDaVirada("esmaecer", "direita", 0.25)).toEqual({ opacity: "0.25" });
  });

  it("todos os estilos mudam só transform e opacity (e a origem do transform)", () => {
    for (const estilo of ["deslizar", "virar", "esmaecer"] as const) {
      const chaves = Object.keys(estiloDaVirada(estilo, "direita", 0.5)!);
      expect(chaves.every((k) => ["transform", "opacity", "transformOrigin"].includes(k))).toBe(true);
    }
  });

  it("nenhuma: sem animação", () => {
    expect(estiloDaVirada("nenhuma", "direita", 0)).toBeNull();
  });
});

describe("animarVirada", () => {
  // Pela thread principal: entregue ao compositor (element.animate), a página nova aparecia
  // pronta por 2 ou 3 quadros, piscava e a animação começava já no meio (parecia acelerada).
  it("aplica o começo na hora, sem o compositor, e no fim o elemento volta ao normal", async () => {
    const el = document.createElement("div");
    const animar = vi.spyOn(el, "animate");
    animarVirada(el, "deslizar", "direita");
    expect(el.style.transform).toBe("translateX(3%)");
    expect(el.style.opacity).toBe("0");
    await vi.advanceTimersByTimeAsync(DURACOES.curta / 2);
    expect(Number(el.style.opacity)).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(DURACOES.curta * 2);
    expect(el.style.transform).toBe("");
    expect(el.style.opacity).toBe("");
    expect(animar).not.toHaveBeenCalled();
  });

  it("é curta: a virada se repete centenas de vezes e não deve chamar atenção", async () => {
    const el = document.createElement("div");
    animarVirada(el, "esmaecer", "direita");
    await vi.advanceTimersByTimeAsync(DURACOES.curta - 20);
    expect(el.style.opacity).not.toBe("");
    await vi.advanceTimersByTimeAsync(40);
    expect(el.style.opacity).toBe("");
  });

  it("com movimento reduzido, não anima", () => {
    preferencias.movimento = "reduzido";
    const el = document.createElement("div");
    animarVirada(el, "deslizar", "direita");
    expect(el.style.transform).toBe("");
    expect(el.style.opacity).toBe("");
  });

  it("cancelar volta o elemento ao normal na hora (os leitores medem a área sem transform)", async () => {
    const el = document.createElement("div");
    animarVirada(el, "virar", "direita");
    await vi.advanceTimersByTimeAsync(30);
    expect(el.style.transform).not.toBe("");
    cancelarVirada();
    expect(el.style.transform).toBe("");
    expect(el.style.opacity).toBe("");
    expect(el.style.transformOrigin).toBe("");
    // E nenhum quadro atrasado volta a mexer nele.
    await vi.advanceTimersByTimeAsync(200);
    expect(el.style.transform).toBe("");
  });

  it("uma virada nova cancela a anterior", async () => {
    const a = document.createElement("div");
    const b = document.createElement("div");
    animarVirada(a, "deslizar", "direita");
    await vi.advanceTimersByTimeAsync(30);
    animarVirada(b, "deslizar", "direita");
    expect(a.style.transform).toBe("");
    expect(b.style.transform).toBe("translateX(3%)");
  });
});
