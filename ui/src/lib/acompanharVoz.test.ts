import { describe, expect, it } from "vitest";
import { alturaParaCentralizar, vozMudaDePagina } from "./acompanharVoz";

const pagina = { top: 100, height: 1000 };
const tela = { top: 0, bottom: 600 };

describe("alturaParaCentralizar", () => {
  it("não rola quando a frase está bem à vista", () => {
    expect(alturaParaCentralizar([{ y: 0.3, a: 0.02 }], pagina, tela)).toBeNull();
  });

  it("rola quando a frase passou da borda de baixo", () => {
    // topo em 100 + 0.8*1000 = 900, fora da tela (600)
    expect(alturaParaCentralizar([{ y: 0.8, a: 0.02 }], pagina, tela)).toBe(910);
  });

  it("rola quando a frase ficou acima da tela", () => {
    expect(alturaParaCentralizar([{ y: 0, a: 0.02 }], pagina, { top: 300, bottom: 900 })).toBe(110);
  });

  it("rola quando a frase está colada na borda (margem de 10% da tela)", () => {
    // 100 + 0.45*1000 = 550 .. 560: dentro da tela, mas nos últimos 10%
    expect(alturaParaCentralizar([{ y: 0.45, a: 0.01 }], pagina, tela)).toBe(555);
  });

  it("usa o conjunto das linhas da frase", () => {
    const linhas = [
      { y: 0.6, a: 0.02 },
      { y: 0.62, a: 0.02 },
    ];
    expect(alturaParaCentralizar(linhas, pagina, tela)).toBe(720);
  });

  it("sem retângulos, não rola", () => {
    expect(alturaParaCentralizar([], pagina, tela)).toBeNull();
  });
});

describe("vozMudaDePagina", () => {
  const base = { lida: 20, atual: 21, continuo: true, desenhada: true };

  it("na rolagem, com a página lida já desenhada, não salta ao topo dela", () => {
    // Centralizar a frase no fim da página 20 faz o pdf.js chamar a 21 de atual.
    expect(vozMudaDePagina(base)).toBe(false);
  });

  it("na rolagem, uma página ainda não desenhada é buscada", () => {
    expect(vozMudaDePagina({ ...base, desenhada: false })).toBe(true);
  });

  it("página a página, vira sempre que a página lida não é a da tela", () => {
    expect(vozMudaDePagina({ ...base, continuo: false })).toBe(true);
  });

  it("já na página lida, nada muda", () => {
    expect(vozMudaDePagina({ ...base, atual: 20, continuo: false })).toBe(false);
  });
});
