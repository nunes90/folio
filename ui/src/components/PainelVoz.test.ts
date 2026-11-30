import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/svelte";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke, ouvintes } = vi.hoisted(() => ({
  invoke: vi.fn(),
  ouvintes: [] as ((e: { payload: unknown }) => void)[],
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn((_: string, f: (e: { payload: unknown }) => void) => {
    ouvintes.push(f);
    return Promise.resolve(() => {});
  }),
}));

import { PADRAO, type Preferencias } from "../lib/preferencias.svelte";
import PainelVoz from "./PainelVoz.svelte";

function catalogo(
  instalado: boolean,
  espeak = true,
  baixando: string | null = null,
) {
  return {
    modelos: [
      {
        id: "kokoro",
        nome: "Kokoro",
        tipo: "kokoro",
        licenca: "Apache-2.0",
        tamanho: 152_000_000,
        instalado,
        vozes: [
          {
            id: "af_heart",
            nome: "Heart",
            idioma: "en-US",
            genero: "feminina",
            nota: "A" as string | null,
          },
          {
            id: "bm_george",
            nome: "George",
            idioma: "en-GB",
            genero: "masculina",
            nota: "C",
          },
        ],
      },
    ],
    baixando,
    espeak,
  };
}

let estado = catalogo(false);

beforeEach(() => {
  estado = catalogo(false);
  invoke.mockReset();
  invoke.mockImplementation((cmd: string) =>
    Promise.resolve(cmd === "vozes_naturais" ? estado : undefined),
  );
});

function renderizar(mudancas: Partial<Preferencias> = {}) {
  const onMudar = vi.fn();
  const r = render(PainelVoz, {
    preferencias: { ...PADRAO, ...mudancas },
    onMudar,
  });
  return { ...r, onMudar };
}

const avisoDoCore = (payload: unknown) =>
  ouvintes.forEach((f) => f({ payload }));

describe("PainelVoz (seção Voz)", () => {
  it("a velocidade fica aqui, nos dois formatos", async () => {
    const { onMudar } = renderizar({ velocidadeVoz: 20 });
    const controle = screen.getByLabelText(
      "Velocidade da leitura em voz alta",
    ) as HTMLInputElement;
    expect(controle.value).toBe("20");
    expect(screen.getByText("+20")).toBeTruthy();
    await fireEvent.input(controle, { target: { value: "30" } });
    expect(onMudar).toHaveBeenCalledWith({ velocidadeVoz: 30 });
  });

  it("baixar, acompanhar, cancelar e, no fim, escolher a voz", async () => {
    const { onMudar } = renderizar();
    const baixar = await screen.findByRole("button", {
      name: "Baixar a voz natural (152 MB)",
    });
    await fireEvent.click(baixar);
    expect(invoke).toHaveBeenCalledWith("baixar_voz_natural", {
      modelo: "kokoro",
    });

    // O foco segue para o "Cancelar" (o botão de baixar sumiu).
    const cancelar = await screen.findByRole("button", {
      name: "Cancelar o download",
    });
    await waitFor(() => expect(document.activeElement).toBe(cancelar));

    avisoDoCore({
      tipo: "progresso",
      modelo: "kokoro",
      baixado: 76_000_000,
      total: 152_000_000,
    });
    // O nome da barra não muda durante o download (só o valor): ver o comentário no componente.
    const barra = await screen.findByRole("progressbar", {
      name: "Baixando a voz natural (152 MB)",
    });
    expect(barra.getAttribute("value")).toBe("50");
    expect(barra.getAttribute("aria-valuetext")).toBe("50%");
    // De 10 em 10%: menos anúncios do Orca.
    avisoDoCore({
      tipo: "progresso",
      modelo: "kokoro",
      baixado: 89_000_000,
      total: 152_000_000,
    });
    await waitFor(() => expect(barra.getAttribute("value")).toBe("50"));
    avisoDoCore({
      tipo: "progresso",
      modelo: "kokoro",
      baixado: 92_000_000,
      total: 152_000_000,
    });
    await waitFor(() =>
      expect(barra.getAttribute("aria-valuetext")).toBe("60%"),
    );
    await fireEvent.click(cancelar);
    expect(invoke).toHaveBeenCalledWith("cancelar_download_voz");

    estado = catalogo(true);
    avisoDoCore({ tipo: "concluido", modelo: "kokoro" });
    // Concluído: o foco vai à escolha da voz, não se perde com o "Cancelar".
    const ingles = (await screen.findByRole("combobox", {
      name: "Livros em inglês",
    })) as HTMLSelectElement;
    await waitFor(() => expect(document.activeElement).toBe(ingles));
    expect(ingles.value).toBe("af_heart");
    // Um controle só: escolher uma voz liga a voz natural e a escolhe.
    await fireEvent.change(ingles, { target: { value: "bm_george" } });
    expect(onMudar).toHaveBeenCalledWith({
      vozNaturalEmIngles: true,
      vozNatural: "bm_george",
    });
    await fireEvent.change(ingles, { target: { value: "sistema" } });
    expect(onMudar).toHaveBeenCalledWith({ vozNaturalEmIngles: false });
  });

  it("o menu de cada idioma: a voz do sistema primeiro, depois as naturais com a descrição", async () => {
    estado = catalogo(true);
    renderizar({ vozNatural: "bm_george" });
    const ingles = (await screen.findByRole("combobox", {
      name: "Livros em inglês",
    })) as HTMLSelectElement;
    // O modelo e a nota do autor (quando há) em cada opção, para comparar antes de ouvir.
    expect([...ingles.options].map((o) => o.textContent?.trim())).toEqual([
      "Voz do sistema",
      "Heart — Kokoro, nota A · inglês americano, feminina",
      "George — Kokoro, nota C · inglês britânico, masculina",
    ]);
    expect(ingles.value).toBe("bm_george");
    expect(screen.getByText(/outros idiomas/)).toBeTruthy();
    // O que a nota mede, dito uma vez.
    expect(screen.getByText(/nota é a do autor do Kokoro/)).toBeTruthy();
  });

  it("com a voz do sistema escolhida, não há amostra (ela é da voz natural)", async () => {
    estado = catalogo(true);
    renderizar({ vozNaturalEmIngles: false });
    const ingles = (await screen.findByRole("combobox", {
      name: "Livros em inglês",
    })) as HTMLSelectElement;
    expect(ingles.value).toBe("sistema");
    expect(screen.queryByRole("button", { name: /Ouvir amostra/ })).toBeNull();
  });

  it("os downloads ficam em Gerenciar vozes, recolhido quando já há voz baixada", async () => {
    estado = catalogo(true);
    renderizar();
    const gerenciar = await screen.findByRole("button", {
      name: "Gerenciar vozes",
    });
    expect(gerenciar.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Remover a voz natural…" })).toBeNull();
    await fireEvent.click(gerenciar);
    expect(gerenciar.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: "Remover a voz natural…" })).toBeTruthy();
  });

  it("amostra da voz escolhida e remover com confirmação", async () => {
    estado = catalogo(true);
    let terminarGeracao: (ms: number) => void = () => {};
    invoke.mockImplementation((cmd: string) =>
      cmd === "ouvir_amostra_voz"
        ? new Promise((r) => (terminarGeracao = r))
        : Promise.resolve(cmd === "vozes_naturais" ? estado : undefined),
    );
    const { container } = renderizar({ vozNatural: "bm_george" });
    const status = () =>
      container.querySelector("p[role=status]")?.textContent ?? "";
    const botao = await screen.findByRole("button", {
      name: "Ouvir amostra (George)",
    });
    await fireEvent.click(botao);
    expect(invoke).toHaveBeenCalledWith("ouvir_amostra_voz", {
      id: "bm_george",
    });
    // O nome do botão não muda (o Orca o anunciaria por cima da amostra); só o ícone e o aria-busy.
    expect(botao.getAttribute("aria-busy")).toBe("true");
    expect(botao.textContent?.trim()).toBe("Ouvir amostra (George)");
    // O status só fala se a geração demorar, e nada ao começar a tocar.
    expect(status()).toBe("");
    await waitFor(() => expect(status()).toContain("Preparando a voz…"), {
      timeout: 1000,
    });
    terminarGeracao(30);
    await waitFor(() => expect(botao.getAttribute("aria-busy")).toBe("false"));
    expect(status()).toBe("");
    expect(botao.classList.contains("ativa")).toBe(true);
    // Pela duração que o core devolveu, e volta ao normal.
    await waitFor(() => expect(botao.classList.contains("ativa")).toBe(false));

    // O foco não se perde quando o botão em que ele estava some: vai ao Cancelar (o que não
    // apaga nada), volta ao "Remover…" ao cancelar e vai ao "Baixar" depois de remover.
    await fireEvent.click(screen.getByRole("button", { name: "Gerenciar vozes" }));
    await fireEvent.click(
      screen.getByRole("button", { name: "Remover a voz natural…" }),
    );
    const cancelar = screen.getByRole("button", { name: "Cancelar" });
    await waitFor(() => expect(document.activeElement).toBe(cancelar));
    await fireEvent.click(cancelar);
    expect(invoke).not.toHaveBeenCalledWith(
      "remover_voz_natural",
      expect.anything(),
    );
    const remover = screen.getByRole("button", {
      name: "Remover a voz natural…",
    });
    await waitFor(() => expect(document.activeElement).toBe(remover));
    await fireEvent.click(remover);
    estado = catalogo(false);
    await fireEvent.click(
      screen.getByRole("button", { name: "Remover (152 MB)" }),
    );
    expect(invoke).toHaveBeenCalledWith("remover_voz_natural", {
      modelo: "kokoro",
    });
    const baixar = await screen.findByRole("button", {
      name: "Baixar a voz natural (152 MB)",
    });
    await waitFor(() => expect(document.activeElement).toBe(baixar));
  });

  it("português: grupo próprio, a voz única e usar em português", async () => {
    estado = catalogo(true);
    estado.modelos[0].vozes.push({
      id: "pf_dora",
      nome: "Dora",
      idioma: "pt-BR",
      genero: "feminina",
      nota: null,
    });
    const { onMudar } = renderizar();
    const portugues = (await screen.findByRole("combobox", {
      name: "Livros em português",
    })) as HTMLSelectElement;
    expect(portugues.value).toBe("pf_dora");
    expect([...portugues.options].map((o) => o.value)).toEqual(["sistema", "pf_dora"]);
    // O do inglês continua com as suas vozes.
    expect(screen.getByRole("combobox", { name: "Livros em inglês" })).toBeTruthy();
    await fireEvent.change(portugues, { target: { value: "sistema" } });
    expect(onMudar).toHaveBeenCalledWith({ vozNaturalEmPortugues: false });
    await fireEvent.click(
      screen.getByRole("button", { name: "Ouvir amostra (Dora)" }),
    );
    expect(invoke).toHaveBeenCalledWith("ouvir_amostra_voz", { id: "pf_dora" });
  });

  it("português com duas vozes: o menu do português muda só a voz do português", async () => {
    estado = catalogo(true);
    estado.modelos[0].vozes.push(
      { id: "pf_dora", nome: "Dora", idioma: "pt-BR", genero: "feminina", nota: null },
      { id: "pm_alex", nome: "Alex", idioma: "pt-BR", genero: "masculina", nota: null },
    );
    const { onMudar } = renderizar({ vozNaturalPortugues: "pm_alex" });
    const portugues = (await screen.findByRole("combobox", {
      name: "Livros em português",
    })) as HTMLSelectElement;
    expect(portugues.value).toBe("pm_alex");
    expect(
      screen.getByRole("button", { name: "Ouvir amostra (Alex)" }),
    ).toBeTruthy();
    await fireEvent.change(portugues, { target: { value: "pf_dora" } });
    expect(onMudar).toHaveBeenCalledWith({
      vozNaturalEmPortugues: true,
      vozNaturalPortugues: "pf_dora",
    });
    // A do inglês continua com a sua escolha.
    expect(
      (screen.getByRole("combobox", { name: "Livros em inglês" }) as HTMLSelectElement).value,
    ).toBe("af_heart");
  });

  it("vozes leves (Piper): cada uma com o seu download; a baixada lê o inglês e sai com Remover", async () => {
    const leve = (id: string, nome: string, instalado: boolean) => ({
      id: `piper-${id}`,
      nome,
      tipo: "piper",
      licenca: "MIT",
      tamanho: 74_000_000,
      instalado,
      vozes: [{ id, nome, idioma: "en-US", genero: "masculina" }],
    });
    estado = catalogo(false);
    estado.modelos.push(
      leve(
        "en_US-norman-medium",
        "Norman",
        true,
      ) as (typeof estado.modelos)[number],
      leve(
        "en_US-john-medium",
        "John",
        false,
      ) as (typeof estado.modelos)[number],
    );
    renderizar();
    // O inglês já tem voz (o Norman), mesmo sem o Kokoro.
    const ingles = (await screen.findByRole("combobox", {
      name: "Livros em inglês",
    })) as HTMLSelectElement;
    expect(ingles.value).toBe("en_US-norman-medium");
    expect(ingles.selectedOptions[0].textContent?.trim()).toBe(
      "Norman — Piper, leve · inglês americano, masculina",
    );
    await fireEvent.click(screen.getByRole("button", { name: "Gerenciar vozes" }));
    const leves = screen.getByRole("group", { name: "Vozes leves" });
    await fireEvent.click(
      within(leves).getByRole("button", { name: "Baixar (74 MB)" }),
    );
    expect(invoke).toHaveBeenCalledWith("baixar_voz_natural", {
      modelo: "piper-en_US-john-medium",
    });
    // Remover pede confirmação, no lugar da voz.
    await fireEvent.click(
      within(leves).getByRole("button", { name: "Remover Norman…" }),
    );
    await fireEvent.click(
      within(leves).getByRole("button", { name: "Remover (74 MB)" }),
    );
    expect(invoke).toHaveBeenCalledWith("remover_voz_natural", {
      modelo: "piper-en_US-norman-medium",
    });
  });

  it("depois de baixar a primeira voz, Gerenciar vozes continua aberto e o foco não se perde", async () => {
    estado = catalogo(false);
    estado.modelos.push({
      id: "piper-en_US-john-medium",
      nome: "John",
      tipo: "piper",
      licenca: "MIT",
      tamanho: 74_000_000,
      instalado: false,
      vozes: [{ id: "en_US-john-medium", nome: "John", idioma: "en-US", genero: "masculina" }],
    } as (typeof estado.modelos)[number]);
    renderizar();
    // Sem nenhuma voz, os downloads já aparecem (é o único caminho).
    const gerenciar = await screen.findByRole("button", { name: "Gerenciar vozes" });
    expect(gerenciar.getAttribute("aria-expanded")).toBe("true");
    const leves = screen.getByRole("group", { name: "Vozes leves" });
    await fireEvent.click(within(leves).getByRole("button", { name: "Baixar (74 MB)" }));
    estado = catalogo(false);
    estado.modelos.push({
      id: "piper-en_US-john-medium",
      nome: "John",
      tipo: "piper",
      licenca: "MIT",
      tamanho: 74_000_000,
      instalado: true,
      vozes: [{ id: "en_US-john-medium", nome: "John", idioma: "en-US", genero: "masculina" }],
    } as (typeof estado.modelos)[number]);
    avisoDoCore({ tipo: "concluido", modelo: "piper-en_US-john-medium" });
    await screen.findByRole("combobox", { name: "Livros em inglês" });
    expect(gerenciar.getAttribute("aria-expanded")).toBe("true");
    const remover = await screen.findByRole("button", { name: "Remover John…" });
    await waitFor(() => expect(document.activeElement).toBe(remover));
  });

  it("sem o espeak-ng, diz o que instalar em vez de oferecer o download", async () => {
    estado = catalogo(false, false);
    renderizar();
    await waitFor(() => expect(screen.getByText(/precisa do/)).toBeTruthy());
    expect(screen.queryByRole("button", { name: /Baixar/ })).toBeNull();
  });

  it("não tem violações de acessibilidade (axe)", async () => {
    estado = catalogo(true);
    const { container } = renderizar();
    await fireEvent.click(await screen.findByRole("button", { name: "Gerenciar vozes" }));
    await screen.findByRole("combobox", { name: "Livros em inglês" });
    const { violations } = await axe.run(container);
    expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
