// Transições do Svelte (`in:`, `out:`, `transition:`) feitas pela thread principal: pelo `tick`,
// a cada quadro, e não pelo `css`, que o Svelte entrega ao compositor. No WebKitGTK com o
// renderizador DMABUF, a animação do compositor começa com a camada no estado final: o elemento
// aparece pronto, some e só então entra (ver `animarQuadros` em lib/animacao.ts).
//
// Substituem `fade` e `fly` do svelte/transition (o teste lib/semCompositor.test.ts confere).
// No fim da entrada, o estilo inline volta ao que era: o elemento fica como o CSS dele diz.
import type { TransitionConfig } from "svelte/transition";
import { curva, duracao } from "./animacao";

interface Opcoes {
  duration?: number;
  delay?: number;
  easing?: (t: number) => number;
}

/** Como o `fade`: da transparência à opacidade que o elemento já tem. */
export function esmaecer(no: Element, opcoes: Opcoes = {}): TransitionConfig {
  const el = no as HTMLElement;
  const base = Number(getComputedStyle(el).opacity) || 1;
  const antes = el.style.opacity;
  return {
    delay: opcoes.delay ?? 0,
    duration: opcoes.duration ?? duracao("media"),
    easing: opcoes.easing ?? curva,
    tick: (t) => {
      el.style.opacity = t >= 1 ? antes : String(t * base);
    },
  };
}

/** Como o `fly`: vem de (`x`, `y`) esmaecendo, por cima do transform que o elemento já tem. */
export function deslizar(
  no: Element,
  opcoes: Opcoes & { x?: number; y?: number; unidade?: "px" | "rem" } = {},
): TransitionConfig {
  const el = no as HTMLElement;
  const estilo = getComputedStyle(el);
  const proprio = estilo.transform && estilo.transform !== "none" ? `${estilo.transform} ` : "";
  const base = Number(estilo.opacity) || 1;
  const { x = 0, y = 0, unidade = "px" } = opcoes;
  const antes = { transform: el.style.transform, opacity: el.style.opacity };
  return {
    delay: opcoes.delay ?? 0,
    duration: opcoes.duration ?? duracao("media"),
    easing: opcoes.easing ?? curva,
    tick: (t) => {
      if (t >= 1) {
        el.style.transform = antes.transform;
        el.style.opacity = antes.opacity;
        return;
      }
      const u = 1 - t;
      el.style.transform = `${proprio}translate(${u * x}${unidade}, ${u * y}${unidade})`;
      el.style.opacity = String(t * base);
    },
  };
}
