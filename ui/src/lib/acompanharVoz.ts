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

/**
 * A voz deve levar a tela à página `lida`? Página a página, sim, sempre que ela não for a da tela
 * (vira). Na rolagem contínua, o pdf.js chama de atual a página que ocupa mais tela: com a frase
 * lida no fim de uma página e centralizada, a seguinte vira a atual, e ir à lida a levaria ao
 * topo (a frase sairia da vista). Aí só se busca a página que ainda não foi desenhada; a frase,
 * depois, é centralizada por `alturaParaCentralizar`.
 */
export function vozMudaDePagina(caso: {
  lida: number;
  atual: number;
  continuo: boolean;
  desenhada: boolean;
}): boolean {
  if (caso.lida === caso.atual) return false;
  return !caso.continuo || !caso.desenhada;
}
