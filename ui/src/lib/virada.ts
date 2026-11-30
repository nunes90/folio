// Animação ao virar a página, igual para EPUB e PDF (aplicada pela MolduraLeitor na área do
// livro e pelos lados do lado a lado). Estilo Apple: mola de lib/animacao.ts, só transform e
// opacity. Curta e discreta: virar a página se repete centenas de vezes numa leitura e não deve
// chamar atenção.
//
// A página antiga não pode ser capturada (no EPUB ela vive num iframe e a View Transitions
// API derruba o WebKitGTK), então a animação é sempre da página NOVA entrando.
//
// Pela thread principal (`animarQuadros`), não pelo compositor: com `element.animate`, no
// WebKitGTK com o renderizador DMABUF, a página nova aparecia pronta por 2 ou 3 quadros, piscava
// e a animação começava já no meio (parecia acelerada). Aqui o começo é aplicado na mesma tarefa
// em que a área volta a aparecer.
import { animarQuadros, curva, duracao } from "./animacao";

export type EstiloVirada = "deslizar" | "virar" | "esmaecer" | "nenhuma";

/** Lado de onde a página nova vem: "direita" ao avançar (em livros da esquerda para a direita). */
export type Sentido = "direita" | "esquerda";

type Estilo = Partial<Pick<CSSStyleDeclaration, "transform" | "opacity" | "transformOrigin">>;

/**
 * O estilo da página nova no ponto `p` do movimento (0, o começo; 1, parada); `null` = sem
 * animação.
 */
export function estiloDaVirada(estilo: EstiloVirada, sentido: Sentido, p: number): Estilo | null {
  const lado = sentido === "direita" ? 1 : -1;
  const falta = 1 - p;
  switch (estilo) {
    case "deslizar":
      // Deslocamento mínimo: só o bastante para indicar a direção.
      return { transform: `translateX(${lado * 3 * falta}%)`, opacity: String(p) };
    case "virar":
      // A folha gira a partir da lombada: avançando, a lombada fica à esquerda.
      return {
        transformOrigin: sentido === "direita" ? "left center" : "right center",
        transform: `perspective(1600px) rotateY(${lado * -60 * falta}deg)`,
        opacity: String(0.3 + 0.7 * p),
      };
    case "esmaecer":
      return { opacity: String(p) };
    case "nenhuma":
      return null;
  }
}

let atual: { elemento: HTMLElement; controle: AbortController } | undefined;

/** Interrompe a virada em andamento (antes de navegar de novo: o leitor mede a área sem transform). */
export function cancelarVirada(): void {
  if (!atual) return;
  atual.controle.abort();
  limpar(atual.elemento);
  atual = undefined;
}

function limpar(el: HTMLElement) {
  el.style.transform = "";
  el.style.opacity = "";
  el.style.transformOrigin = "";
}

/** Anima a página nova entrando em `elemento`. Sem movimento (duração 0), não faz nada. */
export function animarVirada(elemento: HTMLElement, estilo: EstiloVirada, sentido: Sentido): void {
  const ms = duracao("curta");
  if (!ms || !estiloDaVirada(estilo, sentido, 0)) return;
  cancelarVirada();
  const controle = new AbortController();
  atual = { elemento, controle };
  void animarQuadros(
    ms,
    (t) => {
      if (t >= 1) {
        limpar(elemento);
        if (atual?.controle === controle) atual = undefined;
        return;
      }
      Object.assign(elemento.style, estiloDaVirada(estilo, sentido, curva(t)));
    },
    controle.signal,
  );
}
