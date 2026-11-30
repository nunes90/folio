/** Um retângulo em frações da página (como os de `destaquesPdf`). */
interface Faixa {
  y: number;
  a: number;
}

/**
 * A frase lida em voz alta saiu da tela, ou está colada na borda? Devolve a altura (da janela)
 * que deve ir para o meio da tela, ou `null` se nada precisa rolar. Frase mais alta que a tela:
 * o começo dela é que fica no meio, para o olho não perder o início.
 */
export function alturaParaCentralizar(
  faixas: Faixa[],
  pagina: { top: number; height: number },
  tela: { top: number; bottom: number },
): number | null {
  if (!faixas.length) return null;
  const topo = pagina.top + Math.min(...faixas.map((f) => f.y)) * pagina.height;
  const base = pagina.top + Math.max(...faixas.map((f) => f.y + f.a)) * pagina.height;
  const margem = (tela.bottom - tela.top) * 0.1;
  if (topo >= tela.top + margem && base <= tela.bottom - margem) return null;
  return (topo + Math.min(base, topo + (tela.bottom - tela.top))) / 2;
}
