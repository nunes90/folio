import { describe, expect, it, vi } from "vitest";
import { abrirDialogo } from "./dialogo";

describe("abrirDialogo", () => {
  it("abre o diálogo já no estado inicial da entrada e termina sem estilo próprio", async () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "performance"] });
    try {
      const dialogo = document.createElement("dialog");
      document.body.append(dialogo);
      const fim = abrirDialogo(dialogo);
      expect(dialogo.open).toBe(true);
      // Antes do primeiro quadro: invisível, sem depender do compositor.
      expect(dialogo.style.opacity).toBe("0");
      await vi.advanceTimersByTimeAsync(500);
      await fim;
      expect(dialogo.style.opacity).toBe("");
      expect(dialogo.style.transform).toBe("");
    } finally {
      vi.useRealTimers();
    }
  });
});
