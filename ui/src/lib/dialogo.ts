// Abrir um <dialog> modal com a entrada de sempre (sobe 0,5 rem e esmaece), pela thread
// principal: um @keyframes no `dialog[open]` é entregue ao compositor e, no WebKitGTK com o
// renderizador DMABUF, o diálogo aparecia pronto, sumia e só então entrava. O fundo escurecido
// (`::backdrop`) não aceita estilo inline: aparece de uma vez.
import { untrack } from "svelte";
import { animarQuadros, curva, duracao } from "./animacao";

/** Abre `dialogo` como modal (prende o foco; Esc fecha) e anima a entrada. */
export function abrirDialogo(dialogo: HTMLDialogElement): Promise<void> {
  // showModal não existe no jsdom (testes): lá basta marcar como aberto.
  if (dialogo.showModal) dialogo.showModal();
  else dialogo.open = true;
  // Chamado de dentro de um $effect: a preferência de movimento não vira dependência dele.
  return animarQuadros(untrack(() => duracao("media")), (t) => {
    if (t >= 1) {
      dialogo.style.opacity = "";
      dialogo.style.transform = "";
      return;
    }
    const p = curva(t);
    dialogo.style.opacity = String(p);
    dialogo.style.transform = `translateY(${(1 - p) * 0.5}rem) scale(${0.98 + 0.02 * p})`;
  });
}
