// Transição entre telas (biblioteca ↔ leitor): a capa do livro "vira" a área do livro e volta,
// como no app Livros da Apple.
//
// Feita à mão (técnica FLIP), sem a View Transitions API: o WebKitGTK 2.54 anuncia a API, mas
// o processo da webview aborta (SIGABRT) ao capturar a tela, mesmo numa transição mínima.
//
// Para ficar fluida:
//  - só transform e opacity, com a mola de lib/animacao.ts (rápida no começo, assenta suave);
//  - pela thread principal (`animarQuadros`), não pelo compositor: no WebKitGTK com o
//    renderizador DMABUF, a animação entregue ao compositor começava com a tela nova inteira à
//    vista, que sumia e só então esmaecia (a piscada, vista quadro a quadro numa gravação);
//  - nada aparece antes da hora: a imagem do fantasma é decodificada antes de ele voar (ao abrir)
//    ou vem pronta da abertura (ao fechar), e a tela nova nasce invisível;
//  - nada pesado durante o movimento: os leitores esperam `aguardarTransicao()` antes de
//    carregar o livro.
// O destino é a área do livro na MolduraLeitor, então o efeito é o mesmo para EPUB e PDF.
import { tick } from "svelte";
import { animarQuadros, curva, duracao } from "./animacao";

/** Atributo da capa de cada livro na biblioteca (valor: id do livro). */
export const ATRIBUTO_CAPA = "data-capa-livro";
/** Atributo da área do livro na moldura dos leitores. */
export const ATRIBUTO_AREA = "data-area-livro";
/** Atributo da raiz de cada tela (biblioteca ou leitor), que aparece com esmaecimento. */
export const ATRIBUTO_TELA = "data-tela";

const capaDo = (id: string) =>
  document.querySelector<HTMLElement>(`[${ATRIBUTO_CAPA}="${CSS.escape(id)}"]`);
const area = () => document.querySelector<HTMLElement>(`[${ATRIBUTO_AREA}]`);
const tela = () => document.querySelector<HTMLElement>(`[${ATRIBUTO_TELA}]`);

let emCurso: Promise<void> = Promise.resolve();
/**
 * A cópia da capa do último livro aberto, com a imagem já decodificada. Ao fechar, a capa da
 * biblioteca acabou de ser montada (`loading="lazy"`): clonada, voaria vazia.
 */
let guardada: { id: string; copia: HTMLElement } | null = null;

/** Resolve quando a transição em andamento termina (ou na hora, se não houver nenhuma). */
export function aguardarTransicao(): Promise<void> {
  return emCurso;
}

/**
 * Troca a tela com a animação da capa. `abrir`: da capa (biblioteca) para a área do livro;
 * `fechar`: o caminho inverso. Sem movimento (duração 0) ou sem os elementos, só troca.
 */
export async function transicionar(
  idLivro: string,
  sentido: "abrir" | "fechar",
  atualizar: () => void,
): Promise<void> {
  let terminar!: () => void;
  emCurso = new Promise((resolver) => (terminar = resolver));
  try {
    await animarTroca(idLivro, sentido, atualizar);
  } finally {
    terminar();
  }
}

async function animarTroca(idLivro: string, sentido: "abrir" | "fechar", atualizar: () => void) {
  const ms = duracao("longa");
  // Medidas e cópia antes da troca: depois, a origem não está mais na tela.
  const retanguloArea = sentido === "fechar" ? area()?.getBoundingClientRect() : undefined;
  const capaAntes = sentido === "abrir" ? capaDo(idLivro) : undefined;
  const retanguloCapaAntes = capaAntes?.getBoundingClientRect();
  const copiaAntes = capaAntes?.cloneNode(true);
  if (ms && copiaAntes instanceof HTMLElement) {
    // A imagem fica pronta antes da troca: enquanto isso, a biblioteca continua parada.
    await imagemPronta(copiaAntes);
    guardada = { id: idLivro, copia: copiaAntes.cloneNode(true) as HTMLElement };
  }

  atualizar();
  await tick();
  if (!ms) return;

  // Antes do primeiro quadro da tela nova: ela e a capa de destino nascem invisíveis.
  const telaNova = tela();
  const capaDepois = sentido === "fechar" ? capaDo(idLivro) : undefined;
  if (telaNova) telaNova.style.opacity = "0";
  if (capaDepois) capaDepois.style.visibility = "hidden";
  let fantasma: HTMLElement | undefined;
  try {
    const capa = retanguloCapaAntes ?? capaDepois?.getBoundingClientRect();
    const alvo = retanguloArea ?? area()?.getBoundingClientRect();
    const copia =
      copiaAntes ??
      (guardada?.id === idLivro ? guardada.copia.cloneNode(true) : capaDepois?.cloneNode(true));
    if (!capa || !alvo || !(copia instanceof HTMLElement)) return;

    // O fantasma fica sempre no lugar da capa; o transform o leva até a área do livro.
    const naCapa = { x: 0, y: 0, escala: 1 };
    const naArea = transformParaArea(capa, alvo);
    const [de, para] = sentido === "abrir" ? [naCapa, naArea] : [naArea, naCapa];
    fantasma = criarFantasma(copia, capa);
    document.body.append(fantasma);
    const f = fantasma;
    await animarQuadros(ms, (t) => {
      const p = curva(t);
      f.style.transform = textoDoTransform({
        x: de.x + (para.x - de.x) * p,
        y: de.y + (para.y - de.y) * p,
        escala: de.escala + (para.escala - de.escala) * p,
      });
      // Ao abrir, a capa se dissolve na segunda metade, revelando o livro; ao fechar, aparece logo.
      f.style.opacity = String(
        sentido === "abrir" ? 1 - suave(Math.max(0, t * 2 - 1)) : suave(Math.min(1, t * 3)),
      );
      if (telaNova) telaNova.style.opacity = String(curva(Math.min(1, t / 0.6)));
    });
  } finally {
    fantasma?.remove();
    if (telaNova) telaNova.style.opacity = "";
    if (capaDepois) capaDepois.style.visibility = "";
  }
}

/** Saída suave (como o `ease-out` do CSS) para a dissolução do fantasma. */
const suave = (t: number) => 1 - (1 - t) * (1 - t);

interface Transform {
  x: number;
  y: number;
  escala: number;
}

const textoDoTransform = ({ x, y, escala }: Transform) =>
  `translate(${x}px, ${y}px) scale(${escala})`;

/**
 * Transform que leva a capa (origem no canto superior esquerdo) a ocupar a altura da área do
 * livro, centralizada. A escala é uniforme: a capa cresce sem distorcer.
 */
export function transformParaArea(capa: DOMRect, alvo: DOMRect): Transform {
  const escala = alvo.height / capa.height;
  const x = alvo.left + (alvo.width - capa.width * escala) / 2 - capa.left;
  const y = alvo.top - capa.top;
  return { x, y, escala };
}

/** Tempo máximo (ms) à espera da imagem: uma que não decodifica não prende a transição. */
const ESPERA_IMAGEM = 100;

/** Resolve quando a imagem de `el` (ele mesmo ou uma dentro dele) está pronta para desenhar. */
async function imagemPronta(el: HTMLElement): Promise<void> {
  const img = el instanceof HTMLImageElement ? el : el.querySelector("img");
  if (!img || typeof img.decode !== "function") return;
  // O clone fica fora da página até voar: com `lazy`, o navegador nem o carregaria.
  img.loading = "eager";
  await Promise.race([
    img.decode().catch(() => {}),
    new Promise((r) => setTimeout(r, ESPERA_IMAGEM)),
  ]);
}

function criarFantasma(copia: HTMLElement, lugar: DOMRect): HTMLElement {
  // Decorativo: fora da árvore de acessibilidade e sem receber cliques.
  copia.setAttribute("aria-hidden", "true");
  copia.removeAttribute(ATRIBUTO_CAPA);
  Object.assign(copia.style, {
    position: "fixed",
    left: `${lugar.left}px`,
    top: `${lugar.top}px`,
    width: `${lugar.width}px`,
    height: `${lugar.height}px`,
    margin: "0",
    zIndex: "1000",
    pointerEvents: "none",
    transformOrigin: "0 0",
    transition: "none",
    // A capa de destino é escondida antes de ser clonada: o clone não herda isso.
    visibility: "visible",
    boxSizing: "border-box",
  });
  return copia;
}
