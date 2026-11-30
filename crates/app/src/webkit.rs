//! Variáveis do WebKitGTK que o app define antes de a webview existir.

/// O contorno para o driver NVIDIA. Com os buffers de GPU (GBM) do renderizador DMABUF, a janela
/// cai no Wayland ("Error 71 (Protocol error)") e fica cinza no XWayland. Desligar o renderizador
/// inteiro (`WEBKIT_DISABLE_DMABUF_RENDERER=1`, o contorno até a 1.4.0) evitava a queda, mas deixava
/// as animações 2 a 5 vezes mais lentas num monitor 4K. Com a memória compartilhada, o
/// renderizador fica ligado e só os buffers de GPU saem.
pub const CONTORNO_NVIDIA: (&str, &str) = ("WEBKIT_DMABUF_RENDERER_FORCE_SHM", "1");

/// As variáveis com que a pessoa já escolhe o renderizador: com qualquer uma definida, o app não
/// mexe (ex.: `WEBKIT_DISABLE_DMABUF_RENDERER=1` volta ao contorno antigo).
const ESCOLHAS_DA_PESSOA: [&str; 3] = [
    "WEBKIT_DISABLE_DMABUF_RENDERER",
    "WEBKIT_DMABUF_RENDERER_FORCE_SHM",
    "WEBKIT_DISABLE_COMPOSITING_MODE",
];

/// A variável a definir, ou `None`. `definida` diz se uma variável já existe no ambiente: recebida
/// como função, os testes não precisam mexer no ambiente do processo (global e `unsafe`).
pub fn contorno(
    tem_nvidia: bool,
    definida: impl Fn(&str) -> bool,
) -> Option<(&'static str, &'static str)> {
    if !tem_nvidia || ESCOLHAS_DA_PESSOA.iter().any(|v| definida(v)) {
        return None;
    }
    Some(CONTORNO_NVIDIA)
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn com_nvidia_usa_a_memoria_compartilhada() {
        assert_eq!(
            contorno(true, |_| false),
            Some(("WEBKIT_DMABUF_RENDERER_FORCE_SHM", "1"))
        );
    }

    #[test]
    fn sem_nvidia_nao_mexe() {
        assert_eq!(contorno(false, |_| false), None);
    }

    #[test]
    fn a_escolha_da_pessoa_vale() {
        for var in ESCOLHAS_DA_PESSOA {
            assert_eq!(contorno(true, |v| v == var), None, "{var}");
        }
    }

    #[test]
    fn outras_variaveis_nao_contam() {
        assert_eq!(
            contorno(true, |v| v == "WEBKIT_DEBUG"),
            Some(CONTORNO_NVIDIA)
        );
    }
}
