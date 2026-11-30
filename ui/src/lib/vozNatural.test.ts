import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

import { PADRAO } from "./preferencias.svelte";
import {
  AvisoDePreparo,
  comandosDaVozNatural,
  descreverVoz,
  megabytes,
  porcentagem,
  rotuloDaVoz,
  vozEscolhida,
  type ModeloDeVoz,
} from "./vozNatural.svelte";

const MODELO: ModeloDeVoz = {
  id: "kokoro",
  nome: "Kokoro",
  tipo: "kokoro",
  licenca: "Apache-2.0",
  tamanho: 152_000_000,
  instalado: true,
  vozes: [
    { id: "af_heart", nome: "Heart", idioma: "en-US", genero: "feminina" },
    { id: "bm_george", nome: "George", idioma: "en-GB", genero: "masculina" },
  ],
};

const acoes = () => ({
  baixar: vi.fn(),
  cancelar: vi.fn(),
  remover: vi.fn(),
  amostra: vi.fn(),
});

describe("vozNatural: partes puras", () => {
  it("descreve a voz, o tamanho e o andamento", () => {
    expect(descreverVoz(MODELO.vozes[1])).toBe("inglês britânico, masculina");
    expect(megabytes(152_415_998)).toBe("152 MB");
    expect(porcentagem({ baixado: 76_000_000, total: 152_000_000 })).toBe(50);
    expect(porcentagem({ baixado: 10, total: 0 })).toBe(0);
    expect(porcentagem({ baixado: 200, total: 100 })).toBe(100);
  });

  it("a voz escolhida, ou a primeira se a escolha não for do modelo", () => {
    expect(
      vozEscolhida([MODELO], { ...PADRAO, vozNatural: "bm_george" })!.nome,
    ).toBe("George");
    expect(vozEscolhida([MODELO], { ...PADRAO, vozNatural: "" })!.nome).toBe(
      "Heart",
    );
    expect(vozEscolhida([MODELO], { ...PADRAO, vozNatural: "zz" })!.nome).toBe(
      "Heart",
    );
  });
});

describe("comandosDaVozNatural", () => {
  const titulos = (c: { titulo: string }[]) => c.map((x) => x.titulo);

  it("sem o modelo baixado: baixar (só com o espeak-ng)", () => {
    const a = acoes();
    const m = { ...MODELO, instalado: false };
    const lista = comandosDaVozNatural(
      { modelos: [m], baixando: null, espeak: true },
      PADRAO,
      vi.fn(),
      a,
    );
    expect(titulos(lista)).toEqual(["Baixar a voz natural"]);
    expect(lista[0].dica).toBe("Kokoro, 152 MB, inglês");
    lista[0].executar();
    expect(a.baixar).toHaveBeenCalledWith("kokoro");
    expect(
      comandosDaVozNatural(
        { modelos: [m], baixando: null, espeak: false },
        PADRAO,
        vi.fn(),
        a,
      ),
    ).toEqual([]);
  });

  it("baixando (sem outra voz baixada): só cancelar, com a porcentagem", () => {
    const a = acoes();
    const lista = comandosDaVozNatural(
      {
        modelos: [{ ...MODELO, instalado: false }],
        baixando: { modelo: "kokoro", baixado: 38, total: 152 },
        espeak: true,
      },
      PADRAO,
      vi.fn(),
      a,
    );
    expect(titulos(lista)).toEqual(["Cancelar o download da voz natural"]);
    expect(lista[0].dica).toBe("25%");
    lista[0].executar();
    expect(a.cancelar).toHaveBeenCalled();
  });

  it("instalado: as vozes (a atual marcada), amostra, usar em inglês e remover", () => {
    const a = acoes();
    const mudar = vi.fn();
    const p = { ...PADRAO, vozNatural: "bm_george" };
    const lista = comandosDaVozNatural(
      { modelos: [MODELO], baixando: null, espeak: true },
      p,
      mudar,
      a,
    );
    expect(titulos(lista)).toEqual([
      "Voz: Heart",
      "Voz: George",
      "Ouvir amostra da voz",
      "Não usar a voz natural em livros em inglês",
      "Remover a voz natural",
    ]);
    expect(lista[1].dica).toBe("atual · inglês britânico, masculina");
    expect(lista[0].dica).toBe("inglês americano, feminina");
    lista[0].executar();
    // Como no menu da aba Voz: escolher uma voz natural também a liga.
    expect(mudar).toHaveBeenCalledWith({ vozNaturalEmIngles: true, vozNatural: "af_heart" });
    lista[2].executar();
    expect(a.amostra).toHaveBeenCalledWith("bm_george");
    lista[3].executar();
    expect(mudar).toHaveBeenCalledWith({ vozNaturalEmIngles: false });
    lista[4].executar();
    expect(a.remover).toHaveBeenCalledWith("kokoro");
    const desligada = comandosDaVozNatural(
      { modelos: [MODELO], baixando: null, espeak: true },
      { ...p, vozNaturalEmIngles: false },
      mudar,
      a,
    );
    expect(titulos(desligada)).toContain(
      "Usar a voz natural em livros em inglês",
    );
  });

  it("com o português: amostra e usar em português, sem escolher a voz (só há uma)", () => {
    const a = acoes();
    const mudar = vi.fn();
    const m = {
      ...MODELO,
      vozes: [
        ...MODELO.vozes,
        {
          id: "pf_dora",
          nome: "Dora",
          idioma: "pt-BR",
          genero: "feminina" as const,
        },
      ],
    };
    const lista = comandosDaVozNatural(
      { modelos: [m], baixando: null, espeak: true },
      PADRAO,
      mudar,
      a,
    );
    expect(titulos(lista)).toEqual([
      "Voz: Heart",
      "Voz: George",
      "Ouvir amostra da voz",
      "Não usar a voz natural em livros em inglês",
      "Ouvir amostra da voz em português",
      "Não usar a voz natural em livros em português",
      "Remover a voz natural",
    ]);
    lista[4].executar();
    expect(a.amostra).toHaveBeenCalledWith("pf_dora");
    lista[5].executar();
    expect(mudar).toHaveBeenCalledWith({ vozNaturalEmPortugues: false });
    expect(
      comandosDaVozNatural(
        { modelos: [{ ...m, instalado: false }], baixando: null, espeak: true },
        PADRAO,
        mudar,
        a,
      )[0].dica,
    ).toBe("Kokoro, 152 MB, inglês e português");
    // A escolha (do inglês) nunca vira a voz do português.
    expect(vozEscolhida([m], { ...PADRAO, vozNatural: "pf_dora" })!.nome).toBe(
      "Heart",
    );
    expect(vozEscolhida([m], PADRAO, "pt")!.nome).toBe("Dora");
  });

  it("português com duas vozes: escolher entre a Dora e o Alex, na preferência do português", () => {
    const mudar = vi.fn();
    const m = {
      ...MODELO,
      vozes: [
        ...MODELO.vozes,
        {
          id: "pf_dora",
          nome: "Dora",
          idioma: "pt-BR",
          genero: "feminina" as const,
        },
        {
          id: "pm_alex",
          nome: "Alex",
          idioma: "pt-BR",
          genero: "masculina" as const,
        },
      ],
    };
    const p = { ...PADRAO, vozNaturalPortugues: "pm_alex" };
    const lista = comandosDaVozNatural(
      { modelos: [m], baixando: null, espeak: true },
      p,
      mudar,
      acoes(),
    );
    const alex = lista.find((c) => c.titulo === "Voz em português: Alex")!;
    expect(alex.dica).toMatch(/^atual/);
    lista.find((c) => c.titulo === "Voz em português: Dora")!.executar();
    expect(mudar).toHaveBeenCalledWith({
      vozNaturalEmPortugues: true,
      vozNaturalPortugues: "pf_dora",
    });
    expect(vozEscolhida([m], p, "pt")!.nome).toBe("Alex");
    // Cada idioma com a sua escolha.
    expect(vozEscolhida([m], p, "en")!.nome).toBe("Heart");
    expect(
      vozEscolhida([m], { ...PADRAO, vozNaturalPortugues: "bm_george" }, "pt")!
        .nome,
    ).toBe("Dora");
  });

  it("vozes leves (Piper): baixar cada uma; baixadas, entram na escolha do inglês e podem sair", () => {
    const leve = (
      id: string,
      nome: string,
      instalado: boolean,
    ): ModeloDeVoz => ({
      id: `piper-${id}`,
      nome,
      tipo: "piper",
      licenca: "MIT",
      tamanho: 74_000_000,
      instalado,
      vozes: [{ id, nome, idioma: "en-US", genero: "masculina" }],
    });
    const a = acoes();
    const mudar = vi.fn();
    const semKokoro = [
      { ...MODELO, instalado: false },
      leve("en_US-norman-medium", "Norman", true),
      leve("en_US-john-medium", "John", false),
    ];
    const lista = comandosDaVozNatural(
      { modelos: semKokoro, baixando: null, espeak: true },
      PADRAO,
      mudar,
      a,
    );
    expect(titulos(lista)).toEqual([
      "Baixar a voz natural",
      "Baixar a voz leve John",
      "Ouvir amostra da voz",
      "Não usar a voz natural em livros em inglês",
      "Remover a voz leve Norman",
    ]);
    expect(lista[1].dica).toBe("74 MB, inglês americano, masculina");
    lista[1].executar();
    expect(a.baixar).toHaveBeenCalledWith("piper-en_US-john-medium");
    // Só o Norman baixado: é ele que lê o inglês, mesmo escolhida a Heart.
    expect(
      vozEscolhida(semKokoro, { ...PADRAO, vozNatural: "af_heart" })!.nome,
    ).toBe("Norman");
    lista[4].executar();
    expect(a.remover).toHaveBeenCalledWith("piper-en_US-norman-medium");
    // Com o Kokoro também: as vozes dos dois na mesma escolha; a do Piper diz que é leve.
    const todos = [MODELO, leve("en_US-norman-medium", "Norman", true)];
    const norman = comandosDaVozNatural(
      { modelos: todos, baixando: null, espeak: true },
      { ...PADRAO, vozNatural: "en_US-norman-medium" },
      mudar,
      a,
    ).find((c) => c.titulo === "Voz: Norman")!;
    expect(norman.dica).toBe("atual · inglês americano, masculina, leve");
    // Baixando uma leve: cancelar diz qual.
    expect(
      titulos(
        comandosDaVozNatural(
          {
            modelos: semKokoro,
            baixando: {
              modelo: "piper-en_US-john-medium",
              baixado: 1,
              total: 4,
            },
            espeak: true,
          },
          PADRAO,
          mudar,
          a,
        ),
      )[0],
    ).toBe("Cancelar o download da voz leve John");
  });

  it("sem catálogo: nada", () => {
    expect(
      comandosDaVozNatural(
        { modelos: [], baixando: null, espeak: true },
        PADRAO,
        vi.fn(),
        acoes(),
      ),
    ).toEqual([]);
  });
});

describe("AvisoDePreparo", () => {
  afterEach(() => vi.useRealTimers());

  it("só avisa se demorar, e some no primeiro evento", () => {
    vi.useFakeTimers();
    const avisar = vi.fn(() => 7);
    const dispensar = vi.fn();
    const p = new AvisoDePreparo(avisar, dispensar);
    p.comecar();
    vi.advanceTimersByTime(900);
    p.terminar();
    vi.advanceTimersByTime(1000);
    expect(avisar).not.toHaveBeenCalled();
    expect(dispensar).not.toHaveBeenCalled();

    p.comecar();
    vi.advanceTimersByTime(1001);
    expect(avisar).toHaveBeenCalledWith("Preparando a voz…");
    p.terminar();
    expect(dispensar).toHaveBeenCalledWith(7);
    p.terminar();
    expect(dispensar).toHaveBeenCalledTimes(1);
  });
});

describe("comandos da voz natural com a voz do sistema escolhida", () => {
  it("nenhuma voz natural aparece como atual", () => {
    const lista = comandosDaVozNatural(
      { modelos: [MODELO], baixando: null, espeak: true },
      { ...PADRAO, vozNaturalEmIngles: false },
      vi.fn(),
      { baixar: vi.fn(), cancelar: vi.fn(), remover: vi.fn(), amostra: vi.fn() },
    );
    const vozes = lista.filter((c) => c.titulo.startsWith("Voz: "));
    expect(vozes.length).toBeGreaterThan(0);
    expect(vozes.every((c) => !c.dica?.startsWith("atual"))).toBe(true);
  });
});

describe("rotuloDaVoz", () => {
  const kokoro = { ...MODELO, nome: "Kokoro", tipo: "kokoro" as const };
  it("com a nota do autor, sem ela (o português) e a leve", () => {
    expect(
      rotuloDaVoz({ id: "af_heart", nome: "Heart", idioma: "en-US", genero: "feminina", nota: "A", modelo: kokoro }),
    ).toBe("Heart — Kokoro, nota A · inglês americano, feminina");
    // Sem nota oficial, nenhuma: não se inventa.
    expect(
      rotuloDaVoz({ id: "pf_dora", nome: "Dora", idioma: "pt-BR", genero: "feminina", nota: null, modelo: kokoro }),
    ).toBe("Dora — Kokoro · português do Brasil, feminina");
    const piper = { ...MODELO, id: "piper-x", nome: "Norman", tipo: "piper" as const };
    expect(
      rotuloDaVoz({ id: "x", nome: "Norman", idioma: "en-US", genero: "masculina", modelo: piper }),
    ).toBe("Norman — Piper, leve · inglês americano, masculina");
  });
});
