import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { preferencias } from "./preferencias.svelte";
import {
  aguardarTransicao,
  ATRIBUTO_AREA,
  ATRIBUTO_CAPA,
  ATRIBUTO_TELA,
  transformParaArea,
  transicionar,
} from "./transicao";

/** Elemento com um retângulo fixo (o jsdom não calcula layout). */
function comRetangulo(el: HTMLElement, x: number, y: number, w: number, h: number) {
  el.getBoundingClientRect = () => new DOMRect(x, y, w, h);
  return el;
}

function biblioteca() {
  document.body.innerHTML = "";
  const tela = document.createElement("main");
  tela.setAttribute(ATRIBUTO_TELA, "");
  const capa = comRetangulo(document.createElement("img"), 10, 20, 100, 150);
  capa.setAttribute(ATRIBUTO_CAPA, "livro-1");
  tela.append(capa);
  document.body.append(tela);
}

function leitor() {
  document.body.innerHTML = "";
  const tela = document.createElement("div");
  tela.setAttribute(ATRIBUTO_TELA, "");
  const area = comRetangulo(document.createElement("div"), 0, 50, 800, 600);
  area.setAttribute(ATRIBUTO_AREA, "");
  tela.append(area);
  document.body.append(tela);
}

const telaAtual = () => document.querySelector<HTMLElement>(`[${ATRIBUTO_TELA}]`)!;
const capaAtual = () => document.querySelector<HTMLElement>(`[${ATRIBUTO_CAPA}]`);
/** O fantasma: o clone da capa, fora das telas (sem o atributo da capa). */
const fantasma = () => document.querySelector<HTMLElement>("body > img[aria-hidden]");

/** `decode` das imagens, que só resolve quando o teste mandar. */
let decodificar: (() => void)[];
let animar: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "performance", "setTimeout"] });
  animar = vi.spyOn(Element.prototype, "animate");
  decodificar = [];
  Object.defineProperty(HTMLImageElement.prototype, "decode", {
    configurable: true,
    value: () => new Promise<void>((r) => decodificar.push(r)),
  });
});
afterEach(() => {
  vi.useRealTimers();
  animar.mockRestore();
  delete (HTMLImageElement.prototype as { decode?: unknown }).decode;
  preferencias.movimento = "sistema";
  document.body.innerHTML = "";
});

/** Libera as imagens e deixa passar o tempo da transição inteira. */
async function concluir(transicao: Promise<void>) {
  decodificar.forEach((r) => r());
  await vi.advanceTimersByTimeAsync(1000);
  await transicao;
}

describe("transformParaArea", () => {
  it("escala a capa sem distorcer até a altura da área, centralizada", () => {
    // Capa 100×150 em (10,20); área 800×600 em (0,50): escala 4, largura 400, centro em 200.
    expect(transformParaArea(new DOMRect(10, 20, 100, 150), new DOMRect(0, 50, 800, 600))).toEqual({
      x: 190,
      y: 30,
      escala: 4,
    });
  });
});

describe("transicionar", () => {
  it("ao abrir, a capa cresce até a área e a tela nova esmaece, sem o compositor", async () => {
    biblioteca();
    const transicao = transicionar("livro-1", "abrir", leitor);
    decodificar.forEach((r) => r());
    await vi.advanceTimersByTimeAsync(0);
    // Primeiro quadro: o fantasma no lugar da capa, a tela nova invisível.
    expect(fantasma()!.style.transform).toBe("translate(0px, 0px) scale(1)");
    expect(fantasma()!.style.opacity).toBe("1");
    expect(telaAtual().style.opacity).toBe("0");
    await vi.advanceTimersByTimeAsync(1000);
    await transicao;
    expect(fantasma()).toBeNull(); // o fantasma foi removido
    expect(telaAtual().style.opacity).toBe("");
    // Nada pelo `element.animate`: no WebKitGTK com DMABUF, o compositor começava atrasado.
    expect(animar).not.toHaveBeenCalled();
  });

  it("no meio do caminho, só transform e opacity mudam", async () => {
    biblioteca();
    const transicao = transicionar("livro-1", "abrir", leitor);
    decodificar.forEach((r) => r());
    await vi.advanceTimersByTimeAsync(80);
    const f = fantasma()!;
    expect(f.style.transform).toMatch(/^translate\([\d.]+px, [\d.]+px\) scale\([\d.]+\)$/);
    expect(f.style.transform).not.toBe("translate(0px, 0px) scale(1)");
    expect(Number(telaAtual().style.opacity)).toBeGreaterThan(0);
    await concluir(transicao);
  });

  it("ao abrir, a imagem do fantasma fica pronta antes da troca de tela", async () => {
    biblioteca();
    const atualizar = vi.fn(leitor);
    const transicao = transicionar("livro-1", "abrir", atualizar);
    await vi.advanceTimersByTimeAsync(10);
    expect(atualizar).not.toHaveBeenCalled(); // a biblioteca continua parada, sem piscar
    await concluir(transicao);
    expect(atualizar).toHaveBeenCalledOnce();
  });

  it("uma imagem que não decodifica não prende a transição", async () => {
    biblioteca();
    const atualizar = vi.fn(leitor);
    const transicao = transicionar("livro-1", "abrir", atualizar);
    await vi.advanceTimersByTimeAsync(150);
    expect(atualizar).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1000);
    await transicao;
  });

  it("ao fechar, o fantasma aparece (mesmo com a capa real escondida) e pousa sobre ela", async () => {
    leitor();
    const transicao = transicionar("livro-1", "fechar", biblioteca);
    await vi.advanceTimersByTimeAsync(80);
    // A capa recém-montada fica escondida; o clone dela, não.
    expect(capaAtual()!.style.visibility).toBe("hidden");
    expect(fantasma()!.style.visibility).toBe("visible");
    await concluir(transicao);
    expect(capaAtual()!.style.visibility).toBe("");
    expect(telaAtual().style.opacity).toBe("");
  });

  it("ao fechar, não espera a imagem: usa a cópia guardada na abertura", async () => {
    biblioteca();
    await concluir(transicionar("livro-1", "abrir", leitor));
    decodificar = [];
    const transicao = transicionar("livro-1", "fechar", biblioteca);
    await vi.advanceTimersByTimeAsync(0);
    expect(decodificar).toEqual([]); // nenhuma espera com a tela vazia
    expect(fantasma()).not.toBeNull();
    await concluir(transicao);
  });

  it("aguardarTransicao só resolve quando a animação termina", async () => {
    biblioteca();
    let esperou = false;
    const transicao = transicionar("livro-1", "abrir", () => {
      leitor();
      aguardarTransicao().then(() => (esperou = true));
    });
    decodificar.forEach((r) => r());
    await vi.advanceTimersByTimeAsync(50);
    expect(esperou).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    await transicao;
    await Promise.resolve();
    expect(esperou).toBe(true);
  });

  it("com movimento reduzido, só troca a tela", async () => {
    preferencias.movimento = "reduzido";
    biblioteca();
    const atualizar = vi.fn(leitor);
    await transicionar("livro-1", "abrir", atualizar);
    expect(atualizar).toHaveBeenCalledOnce();
    expect(fantasma()).toBeNull();
    await expect(aguardarTransicao()).resolves.toBeUndefined();
  });

  it("sem a capa na tela (ex.: livro aberto pela linha de comando), só troca", async () => {
    document.body.innerHTML = "";
    const atualizar = vi.fn(leitor);
    await transicionar("livro-2", "abrir", atualizar);
    expect(atualizar).toHaveBeenCalledOnce();
    expect(fantasma()).toBeNull();
    expect(telaAtual().style.opacity).toBe("");
  });
});
