<script lang="ts">
  // Barra sobre o trecho selecionado (ou sobre um destaque clicado): as cores, Nota, Copiar,
  // Fixar ao lado, Ouvir (se o leitor tiver voz) e, num destaque que já existe, Apagar. Padrão ARIA de
  // toolbar: uma parada de Tab, setas entre os botões, Esc fecha. Aberta pelo mouse, não
  // rouba o foco (a seleção continua); aberta pelo teclado (Ctrl+D), o foco vai para a
  // primeira cor. Alt+↑/↓ trocam de frase e Alt+Shift+↑/↓ encolhem ou estendem o trecho.
  import { tick } from "svelte";
  import { duracao } from "../lib/animacao";
  import { esmaecer } from "../lib/transicoes";
  import type { CorDestaque, MotivoDestaque } from "../lib/biblioteca";
  import type { MudancaDeTrecho } from "../lib/controleDestaques.svelte";
  import { CORES_DESTAQUE, MOTIVOS } from "../lib/destaques";
  import Icone from "./Icone.svelte";

  let {
    x,
    y,
    abaixo = false,
    corAtual = null,
    motivoAtual = null,
    focar = false,
    onCor,
    onMotivo,
    onNota,
    onCopiar,
    onFixar,
    fixado = false,
    onOuvir,
    onApagar,
    onTrecho,
    onFechar,
  }: {
    /** Centro do trecho, em coordenadas da janela. */
    x: number;
    /** Topo do trecho (ou a base, com `abaixo`), em coordenadas da janela. */
    y: number;
    /** Sem espaço acima do trecho: a barra fica embaixo. */
    abaixo?: boolean;
    /** Cor do destaque existente (marcada com aria-pressed); null numa seleção nova. */
    corAtual?: CorDestaque | null;
    /** Motivo do destaque existente (marcado com aria-pressed). */
    motivoAtual?: MotivoDestaque | null;
    /** Leva o foco à barra ao abrir (aberta pelo teclado). */
    focar?: boolean;
    onCor: (cor: CorDestaque) => void;
    /** Dúvida, citar, revisar: numa seleção, cria com o motivo; num destaque, liga/desliga. */
    onMotivo?: (motivo: MotivoDestaque) => void;
    onNota: () => void;
    onCopiar: () => void;
    /** Fixar ao lado do texto (M25a): numa seleção, cria o destaque e o fixa. */
    onFixar?: () => void;
    /** O destaque da barra é o fixado (o botão fica pressionado e desafixa). */
    fixado?: boolean;
    /** Ouvir a partir do trecho (leitura em voz alta). */
    onOuvir?: () => void;
    /** Só num destaque existente. */
    onApagar?: () => void;
    /** Alt+↑/↓ e Alt+Shift+↑/↓: outra frase, ou o trecho maior ou menor. */
    onTrecho?: (mudanca: MudancaDeTrecho) => void;
    onFechar: () => void;
  } = $props();

  let barra = $state<HTMLDivElement>();
  let largura = $state(0);
  let ativo = $state(0);
  const MARGEM = 8;
  // Posição de cada botão depois das cores (roving tabindex).
  const iMotivos = CORES_DESTAQUE.length;
  const iNota = $derived(iMotivos + (onMotivo ? MOTIVOS.length : 0));
  const iCopiar = $derived(iNota + 1);
  const iFixar = $derived(iCopiar + 1);
  const iOuvir = $derived(iFixar + (onFixar ? 1 : 0));
  const iApagar = $derived(iOuvir + (onOuvir ? 1 : 0));

  // Centralizada no trecho, sem sair da janela.
  const esquerda = $derived(
    Math.max(MARGEM, Math.min(x - largura / 2, window.innerWidth - largura - MARGEM)),
  );

  function botoes(): HTMLButtonElement[] {
    return barra ? [...barra.querySelectorAll<HTMLButtonElement>("button")] : [];
  }

  function focarBotao(i: number) {
    const todos = botoes();
    if (!todos.length) return;
    ativo = (i + todos.length) % todos.length;
    todos[ativo]!.focus();
  }

  // Mede a largura ao abrir e quando a posição muda (centralizar sem sair da janela).
  $effect(() => {
    void x;
    largura = barra?.offsetWidth ?? 0;
  });

  $effect(() => {
    if (!focar) return;
    tick().then(() => focarBotao(0));
  });

  function aoTeclar(e: KeyboardEvent) {
    const n = botoes().length;
    if (e.altKey && onTrecho && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      const baixo = e.key === "ArrowDown";
      onTrecho(e.shiftKey ? (baixo ? "estender" : "encolher") : baixo ? "proxima" : "anterior");
    } else if (e.altKey) return;
    else if (e.key === "ArrowRight") focarBotao(ativo + 1);
    else if (e.key === "ArrowLeft") focarBotao(ativo - 1);
    else if (e.key === "Home") focarBotao(0);
    else if (e.key === "End") focarBotao(n - 1);
    else if (e.key === "Escape") onFechar();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
</script>

<div
  class="barra-destaque"
  in:esmaecer={{ duration: duracao("curta") }}
  role="toolbar"
  aria-label="Destaque"
  tabindex="-1"
  bind:this={barra}
  style:left="{esquerda}px"
  style:top="{y}px"
  class:abaixo
  onkeydown={aoTeclar}
>
  {#each CORES_DESTAQUE as cor, i (cor.valor)}
    <button
      type="button"
      class="cor"
      aria-label={cor.nome}
      aria-pressed={corAtual ? corAtual === cor.valor : undefined}
      title={cor.nome}
      tabindex={i === ativo ? 0 : -1}
      style:--amostra={cor.hex}
      onclick={() => onCor(cor.valor)}
    ></button>
  {/each}
  {#if onMotivo}
    <span class="separador" aria-hidden="true"></span>
    {#each MOTIVOS as motivo, i (motivo.valor)}
      <button
        type="button"
        class="motivo"
        aria-label={motivo.nome}
        aria-pressed={corAtual ? motivoAtual === motivo.valor : undefined}
        title={motivo.nome}
        tabindex={ativo === iMotivos + i ? 0 : -1}
        onclick={() => onMotivo(motivo.valor)}
      >
        <Icone nome={motivo.valor} />
      </button>
    {/each}
  {/if}
  <span class="separador" aria-hidden="true"></span>
  <button
    type="button"
    tabindex={ativo === iNota ? 0 : -1}
    onclick={onNota}
  >
    <Icone nome="nota" /><span class="rotulo">Nota</span>
  </button>
  <button
    type="button"
    tabindex={ativo === iCopiar ? 0 : -1}
    onclick={onCopiar}
  >
    <Icone nome="copiar" /><span class="rotulo">Copiar</span>
  </button>
  {#if onFixar}
    <button
      type="button"
      aria-pressed={corAtual ? fixado : undefined}
      tabindex={ativo === iFixar ? 0 : -1}
      onclick={onFixar}
    >
      <Icone nome="fixar" /><span class="rotulo">Fixar ao lado</span>
    </button>
  {/if}
  {#if onOuvir}
    <button type="button" tabindex={ativo === iOuvir ? 0 : -1} onclick={onOuvir}>
      <Icone nome="voz" /><span class="rotulo">Ouvir</span>
    </button>
  {/if}
  {#if onApagar}
    <button
      type="button"
      tabindex={ativo === iApagar ? 0 : -1}
      onclick={onApagar}
    >
      <Icone nome="lixeira" /><span class="rotulo">Apagar</span>
    </button>
  {/if}
</div>

<style>
  /* Flutua sobre o livro, acima do trecho (ou abaixo, sem espaço). */
  .barra-destaque {
    position: fixed;
    z-index: var(--camada-flutuante);
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.35rem;
    border: 1px solid var(--divisoria);
    border-radius: var(--raio-grande);
    background: var(--card);
    box-shadow: var(--sombra);
    transform: translateY(calc(-100% - 0.5rem));
  }

  .barra-destaque.abaixo {
    transform: translateY(0.5rem);
  }

  :global([data-tema="alto-contraste"]) .barra-destaque {
    border-color: var(--borda);
  }

  button {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    min-height: 2.25rem;
    padding: 0.3rem 0.55rem;
    border-color: transparent;
    border-radius: var(--raio);
    background: transparent;
    white-space: nowrap;
  }

  button:hover {
    background: var(--hover);
  }

  /* Amostra redonda; marcada (a cor atual) com anel e não só com a cor. */
  .cor {
    width: 2rem;
    min-width: 2rem;
    height: 2rem;
    min-height: 2rem;
    padding: 0;
    border: 2px solid transparent;
    border-radius: 50%;
    background: var(--amostra);
    background-clip: content-box;
  }

  .cor:hover {
    background: var(--amostra);
    background-clip: content-box;
    border-color: var(--divisoria);
  }

  .cor[aria-pressed="true"] {
    border-color: var(--texto);
    padding: 2px;
  }

  /* Motivo marcado: fundo de destaque e borda (não só a cor). */
  .motivo[aria-pressed="true"] {
    border-color: var(--destaque);
    background: var(--destaque-suave);
    color: var(--destaque);
  }

  .separador {
    width: 1px;
    align-self: stretch;
    margin-inline: 0.15rem;
    background: var(--divisoria);
  }
</style>
