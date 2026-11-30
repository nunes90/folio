//! Metadados de PDF (dicionário `Info`: título e autor).
//!
//! A capa não sai daqui: renderizar uma página exige um motor de PDF. Quem gera a capa é o
//! pdf.js no frontend, que a devolve para a biblioteca (`Biblioteca::definir_capa`).

use lopdf::Document;
use lopdf::xref::XrefRecovery;

use crate::metadados::Metadados;

/// Para quem importa, a mesma frase nos dois casos; o detalhe técnico fica no tipo e, no
/// primeiro, na cadeia de erros (a causa do lopdf), para o log.
#[derive(Debug, thiserror::Error)]
pub enum ErroPdf {
    /// O lopdf não conseguiu ler o arquivo.
    #[error("o PDF está danificado ou incompleto")]
    Ilegivel(#[from] lopdf::Error),
    /// Sem tabela de objetos nem trailer: o lopdf o lê procurando os objetos pelo arquivo (é
    /// assim que ele lê a metade de um PDF), mas o pdf.js não o abre.
    #[error("o PDF está danificado ou incompleto")]
    SemTrailer,
    /// O lopdf leu, mas não há página nenhuma.
    #[error("o PDF está danificado ou incompleto")]
    SemPaginas,
}

/// Lê título e autores. PDFs criptografados só com senha de dono (restrições de cópia ou
/// impressão) têm senha de usuário vazia e são lidos normalmente.
pub fn ler(bytes: &[u8]) -> Result<Metadados, ErroPdf> {
    let info = Document::load_metadata_mem(bytes)
        .or_else(|_| Document::load_metadata_mem_with_password(bytes, ""))?;
    // Desde a 0.47, o lopdf reconstrói a tabela de objetos procurando-os pelo arquivo. O pdf.js
    // também, mas precisa de um trailer (ou de uma tabela em stream) que diga onde está o
    // catálogo: sem nenhum, como na metade de um PDF, ele não abre o arquivo. Só nesse caso
    // (raro) o arquivo inteiro é percorrido.
    if info.xref_recovery == Some(XrefRecovery::Reconstructed) && !tem_trailer(bytes) {
        return Err(ErroPdf::SemTrailer);
    }
    // Criptografado sem senha vazia, o lopdf não conta as páginas (devolve 0): a senha é pedida
    // ao abrir. Sem criptografia, zero páginas é um arquivo incompleto.
    if info.page_count == 0 && !info.encrypted {
        return Err(ErroPdf::SemPaginas);
    }
    Ok(Metadados {
        titulo: info.title.as_deref().and_then(limpar),
        autores: info
            .author
            .as_deref()
            .map(|a| a.split(';').filter_map(limpar).collect())
            .unwrap_or_default(),
        ..Metadados::default()
    })
}

/// Há um `trailer` ou uma tabela em stream (`/XRef`) em algum lugar do arquivo?
fn tem_trailer(bytes: &[u8]) -> bool {
    let contem = |agulha: &[u8]| bytes.windows(agulha.len()).any(|j| j == agulha);
    contem(b"trailer") || contem(b"/XRef")
}

/// Tira espaços e o BOM que o lopdf mantém em textos UTF-8; texto vazio vira `None`.
fn limpar(texto: &str) -> Option<String> {
    let texto = texto.trim_start_matches('\u{feff}').trim();
    (!texto.is_empty()).then(|| texto.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    const CORTADO: &[u8] = include_bytes!("../../../tests/fixtures/quebrados/pdf-cortado.pdf");
    const COM_SENHA: &[u8] = include_bytes!("../../../tests/fixtures/quebrados/pdf-com-senha.pdf");
    const NORMAL: &[u8] = include_bytes!("../../../tests/fixtures/metadados-utf16.pdf");
    const XREF_ERRADA: &[u8] =
        include_bytes!("../../../tests/fixtures/quebrados/pdf-xref-errada.pdf");

    /// Desde o lopdf 0.47, o leitor de metadados reconstrói a tabela de um PDF cortado e acha as
    /// páginas, mas o pdf.js não abre esse arquivo ("Invalid PDF structure"): ele continua
    /// recusado na importação, em vez de entrar e falhar ao abrir.
    #[test]
    fn pdf_cortado_esta_danificado() {
        let erro = ler(CORTADO).unwrap_err();
        assert!(matches!(erro, ErroPdf::SemTrailer), "{erro:?}");
        assert_eq!(erro.to_string(), "o PDF está danificado ou incompleto");
    }

    #[test]
    fn pdf_sem_paginas_esta_danificado() {
        // As páginas tiradas de um PDF que, fora isso, está inteiro. Trocas do mesmo tamanho: as
        // posições da tabela de objetos continuam certas.
        let mut sem_paginas = NORMAL.to_vec();
        trocar(&mut sem_paginas, b"/Count 2", b"/Count 0");
        trocar(
            &mut sem_paginas,
            b"/Kids [3 0 R 4 0 R]",
            b"/Kids [           ]",
        );
        assert!(matches!(ler(&sem_paginas), Err(ErroPdf::SemPaginas)));
    }

    fn trocar(bytes: &mut [u8], de: &[u8], para: &[u8]) {
        assert_eq!(de.len(), para.len());
        let i = bytes
            .windows(de.len())
            .position(|j| j == de)
            .expect("trecho no PDF");
        bytes[i..i + de.len()].copy_from_slice(para);
    }

    #[test]
    fn pdf_sem_tabela_mas_com_trailer_entra() {
        // Sem tabela de objetos, com trailer: os dois leitores a reconstroem (o pdf.js o abre).
        let minimo = include_bytes!("../../../tests/fixtures/minimo.pdf");
        assert!(ler(minimo).is_ok());
        assert!(tem_trailer(minimo));
        assert!(!tem_trailer(CORTADO));
    }

    #[test]
    fn pdf_com_senha_xref_errada_e_normal_entram() {
        // Com senha de usuário, o lopdf não conta as páginas: a senha é pedida ao abrir.
        assert!(ler(COM_SENHA).is_ok());
        // Só o ponteiro da tabela errado: o lopdf e o pdf.js acham a tabela perto dali.
        assert!(ler(XREF_ERRADA).is_ok());
        assert!(ler(NORMAL).unwrap().titulo.is_some());
    }

    #[test]
    fn limpar_remove_bom_e_espacos() {
        assert_eq!(limpar("\u{feff} Título "), Some("Título".into()));
        assert_eq!(limpar("   "), None);
    }
}
