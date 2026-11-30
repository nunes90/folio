// Sem janela de console no Windows em release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod comandos;
mod erro;
mod escala;
mod instancia;
mod logging;
mod processo;
mod voz_natural;
mod webkit;

use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::Context;
use folio_core::voz::{MotorDeVoz, SpeechDispatcher};
use folio_core::voz_neural::MotorNeural;
use folio_core::voz_por_idioma::MotorPorIdioma;
use tauri::{Emitter, Manager};

/// Identificador do app (o mesmo do tauri.conf.json): nomeia as pastas de dados e de cache.
const IDENTIFICADOR: &str = "io.github.nunes90.folio";
/// Identificador quando o app se chamava "Leitor".
const IDENTIFICADOR_ANTIGO: &str = "io.github.nunes90.leitor";

/// Pastas de dados e de cache do app, depois de trazer as antigas (do "Leitor"), se só elas
/// existirem. Roda antes do Tauri: o WebKitGTK cria a pasta de dados nova para o cache dele ao
/// iniciar, e aí a migração achava a pasta nova "já existente" e não movia a biblioteca.
/// `directories` dá as mesmas pastas que o Tauri (`dirs::data_dir()`/`cache_dir()` +
/// identificador).
fn pastas_do_app() -> Option<(PathBuf, PathBuf)> {
    let base = directories::BaseDirs::new()?;
    let migrar = |raiz: &Path| {
        folio_core::pastas::pasta_migrada(
            &raiz.join(IDENTIFICADOR),
            &raiz.join(IDENTIFICADOR_ANTIGO),
        )
    };
    Some((migrar(base.data_dir()), migrar(base.cache_dir())))
}

fn main() -> anyhow::Result<()> {
    // Antes do logging: init() cria uma thread, e set_var só é seguro sem outras threads.
    let contorno_nvidia = contornar_nvidia();

    // O guard precisa viver até o fim do main: ao ser dropado, esvazia o buffer do arquivo de log.
    let _guard = logging::init()?;
    // Antes do Tauri (ver pastas_do_app): depois do logging, para a migração aparecer no log.
    let pastas = pastas_do_app();
    tracing::info!(versao = folio_core::VERSION, "iniciando o Folio");
    if let Some((var, valor)) = contorno_nvidia {
        tracing::info!("NVIDIA detectada: {var}={valor}");
    }

    let mut construtor = tauri::Builder::default();
    if instancia::ligada() {
        // O primeiro plugin, como o Tauri pede: a segunda instância sai antes de montar o resto.
        construtor = construtor.plugin(tauri_plugin_single_instance::init(|app, argv, pasta| {
            instancia::ao_chamar_de_novo(app, argv, pasta)
        }));
    }
    construtor
        // skip_logger: o plugin não instala logger próprio. Os logs do frontend
        // chegam pelo crate `log` e o tracing-log os encaminha ao mesmo arquivo.
        .plugin(tauri_plugin_log::Builder::new().skip_logger().build())
        .plugin(tauri_plugin_dialog::init())
        // A janela nunca sai do app (M35c): qualquer navegação para fora (um link de PDF, um
        // redirecionamento) é barrada aqui, venha de onde vier. Os links para a web passam pela
        // confirmação e abrem no navegador.
        .plugin(
            tauri::plugin::Builder::<tauri::Wry>::new("navegacao")
                .on_navigation(|_webview, url| {
                    let pode = folio_core::links::navegacao_do_app(url);
                    if !pode {
                        tracing::warn!(%url, "navegação para fora do app barrada");
                    }
                    pode
                })
                .build(),
        )
        // Só pelo Rust (abrir_no_navegador): a página não tem permissão para chamá-lo direto, e o
        // script que ele injetaria para abrir sozinho os links `target="_blank"` fica desligado (os
        // links do livro passam pela confirmação).
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        // `move`: o setup leva as pastas consigo (roda uma vez, depois que o main já seguiu).
        .setup(move |app| {
            escala::configurar(app.handle())?;
            app.manage(processo::ProcessoRecuperado::default());
            #[cfg(target_os = "linux")]
            processo::vigiar(app.handle())?;
            // Dados (banco e livros) e cache de capas nos diretórios do app no sistema.
            // O escopo do protocolo de assets (tauri.conf.json) libera só $APPCACHE/capas.
            let caminhos = app.path();
            let (dados, cache) = match pastas {
                Some(pastas) => pastas,
                None => (caminhos.app_data_dir()?, caminhos.app_cache_dir()?),
            };
            let biblioteca =
                folio_core::biblioteca::Biblioteca::abrir(&dados, &cache.join("capas"))?;

            // Voz é opcional: sem o speech-dispatcher e sem a voz natural baixada, o app abre e
            // só a leitura em voz alta fica indisponível. Os eventos do motor em uso vão ao
            // frontend como o evento `voz`. O motor neural sempre existe (não carrega nada até
            // falar); a voz natural é ligada quando o modelo está baixado (`EstadoVoz::aplicar`).
            let app_voz = app.handle().clone();
            let mut neural = None;
            let motor = MotorPorIdioma::novo(
                move |evento| {
                    if let Err(erro) = app_voz.emit("voz", evento) {
                        tracing::warn!(%erro, "falha ao enviar evento de voz");
                    }
                },
                |ao_evento| {
                    SpeechDispatcher::conectar(ao_evento)
                        .map(|m| Box::new(m) as Box<dyn MotorDeVoz>)
                        .inspect_err(|erro| tracing::warn!(%erro, "speech-dispatcher indisponível"))
                        .ok()
                },
                |ao_evento| {
                    let motor = Arc::new(MotorNeural::novo(ao_evento));
                    neural = Some(Arc::clone(&motor));
                    Some(Box::new(motor) as Box<dyn MotorDeVoz>)
                },
            );
            let neural = neural.context("motor neural não criado")?;
            let voz = voz_natural::EstadoVoz::novo(motor, neural, &dados);
            voz.aplicar(&biblioteca.preferencias_leitura().unwrap_or_default());
            if !voz.motor()?.disponivel() {
                tracing::warn!("leitura em voz alta indisponível até baixar a voz natural");
            }
            app.manage(comandos::EstadoBiblioteca::new(biblioteca));
            app.manage(voz);
            // As capas grandes de antes do M36 viram miniaturas, uma vez, fora da thread principal
            // (dezenas de ms por capa); se alguma mudou, a página recarrega a lista.
            let para_capas = app.handle().clone();
            std::thread::Builder::new()
                .name("capas".into())
                .spawn(move || {
                    let biblioteca = para_capas.state::<comandos::EstadoBiblioteca>();
                    if folio_core::biblioteca::reduzir_capas_sem_segurar(&biblioteca) > 0
                        && let Err(erro) = para_capas.emit("capas-atualizadas", ())
                    {
                        tracing::warn!(%erro, "falha ao avisar das capas reduzidas");
                    }
                })
                .context("thread das capas")?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            comandos::processo_recuperado,
            comandos::listar_livros,
            comandos::abrir_por_trechos,
            comandos::trecho_livro,
            comandos::importar_livros,
            comandos::listar_lixeira,
            comandos::listar_colecoes,
            comandos::criar_colecao,
            comandos::renomear_colecao,
            comandos::apagar_colecao,
            comandos::adicionar_a_colecao,
            comandos::remover_da_colecao,
            comandos::listar_destaques,
            comandos::listar_todos_os_destaques,
            comandos::criar_destaque,
            comandos::definir_cor_destaque,
            comandos::definir_motivo_destaque,
            comandos::definir_nota_destaque,
            comandos::apagar_destaque,
            comandos::restaurar_destaque,
            comandos::exportar_destaques,
            comandos::listar_marcadores,
            comandos::marcar_pagina,
            comandos::apagar_marcador,
            comandos::restaurar_marcador,
            comandos::definir_favorito,
            comandos::definir_para_ler,
            comandos::definir_lido,
            comandos::mover_para_lixeira,
            comandos::restaurar_livro,
            comandos::apagar_livro,
            comandos::esvaziar_lixeira,
            comandos::esvaziar_lixeira_antiga,
            comandos::espaco_da_lixeira,
            comandos::procurar_versao_nova,
            comandos::abrir_livro,
            comandos::tamanho_livro,
            comandos::definir_capa,
            comandos::progresso_livro,
            comandos::salvar_progresso,
            comandos::iniciar_sessao,
            comandos::registrar_sessao,
            comandos::encerrar_sessao,
            comandos::listar_sessoes,
            comandos::ritmo_de_leitura,
            comandos::visitar_trecho,
            comandos::trechos_revisitados,
            comandos::preferencias_leitura,
            comandos::salvar_preferencias_leitura,
            comandos::voz_disponivel,
            comandos::falar,
            comandos::preparar_voz,
            comandos::pausar_voz,
            comandos::retomar_voz,
            comandos::parar_voz,
            voz_natural::vozes_naturais,
            voz_natural::baixar_voz_natural,
            voz_natural::cancelar_download_voz,
            voz_natural::remover_voz_natural,
            voz_natural::ouvir_amostra_voz,
            comandos::caminho_inicial,
            comandos::abrir_no_navegador,
            comandos::exportar_copia,
            comandos::ler_copia,
            comandos::restaurar_copia,
            comandos::escala_texto
        ])
        .run(tauri::generate_context!())
        .context("falha ao executar o app Tauri")
}

/// Aplica o contorno do WebKitGTK para o driver NVIDIA (ver `webkit::CONTORNO_NVIDIA`), a menos
/// que a pessoa já tenha escolhido o renderizador. Devolve a variável definida, para o log.
#[cfg(target_os = "linux")]
fn contornar_nvidia() -> Option<(&'static str, &'static str)> {
    let tem_nvidia = std::path::Path::new("/proc/driver/nvidia").exists();
    let (var, valor) = webkit::contorno(tem_nvidia, |v| std::env::var_os(v).is_some())?;
    // SAFETY: chamado no início do main, antes de qualquer outra thread existir.
    unsafe { std::env::set_var(var, valor) };
    Some((var, valor))
}

#[cfg(not(target_os = "linux"))]
fn contornar_nvidia() -> Option<(&'static str, &'static str)> {
    None
}
