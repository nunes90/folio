// Testes de ponta a ponta (M26c), no app compilado, pelo WebdriverIO e o tauri-driver (que repassa
// ao WebKitWebDriver no Linux). Como em docs.tauri.app (develop/tests/webdriver), com duas
// diferenças: o app já vem compilado (o workflow faz `cargo tauri build --debug --no-bundle`)
// e cada sessão usa pastas de dados novas (XDG_*), sem tocar nos dados de ninguém.
//
// Rodar: compilar o app (`cargo tauri build --debug --no-bundle`; com o `cargo tauri dev` aberto,
// use outra pasta e FOLIO_APP) e, nesta pasta, `npm ci` e `./virtual.sh npm test`. As janelas abrem
// numa tela virtual (ver GDK_BACKEND abaixo): nada aparece na tela de quem está usando o computador.
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const aqui = fileURLToPath(new URL(".", import.meta.url));
const raiz = path.resolve(aqui, "..");
const fixture = (nome) => path.resolve(raiz, "tests/fixtures", nome);

let driver;
let saindo = false;
let pastaDaSessao;

function sessao(spec, livro) {
  return {
    // Com o prefixo "wdio:" desde o WebdriverIO 10 (sem ele, nenhum arquivo é achado).
    "wdio:maxInstances": 1,
    "wdio:specs": [spec],
    "tauri:options": {
      // FOLIO_APP: outro binário (ex.: compilado em outra pasta, para não sobrescrever o de quem
      // está com o `cargo tauri dev` aberto).
      application: process.env.FOLIO_APP ?? path.join(raiz, "target/debug/folio"),
      args: [fixture(livro)],
    },
  };
}

export const config = {
  host: "127.0.0.1",
  port: 4444,
  maxInstances: 1,
  // Uma sessão do app por arquivo de teste: o livro chega como no "Abrir com" do sistema (o app
  // o importa e abre). Pastas de dados novas a cada sessão.
  capabilities: process.env.FOLIO_MEDIR_MEMORIA
    ? [sessao("specs/medir-memoria.e2e.js", "dom-casmurro.epub")]
    : process.env.FOLIO_MEDIR
    ? [sessao("specs/medir-pdf.e2e.js", path.resolve(process.env.FOLIO_MEDIR))]
    : process.env.FOLIO_MEDIR_BIBLIOTECA
    ? [sessao("specs/medir-biblioteca.e2e.js", "dom-casmurro.epub")]
    : process.env.FOLIO_MEDIR_IMPORTAR
    ? [sessao("specs/medir-importar.e2e.js", "dom-casmurro.epub")]
    : process.env.FOLIO_CAPTURAS
    ? [sessao("specs/capturas.e2e.js", "dom-casmurro.epub")]
    : [
        sessao("specs/epub.e2e.js", "dom-casmurro.epub"),
        sessao("specs/pdf.e2e.js", "texto.pdf"),
        sessao("specs/senha.e2e.js", "quebrados/pdf-com-senha.pdf"),
        sessao("specs/selecao.e2e.js", "dom-casmurro.epub"),
        sessao("specs/instancia.e2e.js", "dom-casmurro.epub"),
        sessao("specs/seguranca.e2e.js", "hostil.epub"),
        sessao("specs/notas.e2e.js", "notas.epub"),
        sessao("specs/links.e2e.js", "links.pdf"),
        sessao("specs/copia.e2e.js", "dom-casmurro.epub"),
        sessao("specs/marcadores.e2e.js", "dom-casmurro.epub"),
      ],
  reporters: ["spec"],
  framework: "mocha",
  mochaOpts: { ui: "bdd", timeout: process.env.FOLIO_MEDIR || process.env.FOLIO_MEDIR_MEMORIA || process.env.FOLIO_MEDIR_IMPORTAR || process.env.FOLIO_MEDIR_BIBLIOTECA || process.env.FOLIO_CAPTURAS ? 240000 : 60000 },
  waitforTimeout: 10000,

  // Pastas novas a cada sessão (o app herda o ambiente do tauri-driver).
  beforeSession: (_config, _capacidades, specs) => {
    const dados = fs.mkdtempSync(path.join(os.tmpdir(), "folio-e2e-"));
    pastaDaSessao = dados;
    // Para os testes que mexem nos dados da sessão (selecao.e2e.js envelhece a última leitura).
    process.env.FOLIO_DADOS_TESTE = path.join(dados, "dados");
    const ambiente = {
      ...process.env,
      XDG_DATA_HOME: path.join(dados, "dados"),
      XDG_CACHE_HOME: path.join(dados, "cache"),
      XDG_STATE_HOME: path.join(dados, "estado"),
      // Sempre na tela do xvfb-run. Numa sessão Wayland, o GTK preferiria o compositor de verdade:
      // as janelas dos testes abririam na tela de quem está usando o computador.
      GDK_BACKEND: "x11",
      // Sem a escala de texto de quem está rodando (o GSettings da sessão).
      GSETTINGS_BACKEND: "memory",
    };
    delete ambiente.WAYLAND_DISPLAY;
    // A instância única fica desligada nas compilações de depuração; só o teste dela a liga (nas
    // outras sessões, um app ainda saindo receberia o pedido do seguinte).
    if (specs.some((s) => s.includes("instancia"))) ambiente.FOLIO_INSTANCIA_UNICA = "1";
    // Sem as escalas do ambiente: o mesmo tamanho de janela daqui e da CI.
    delete ambiente.GDK_SCALE;
    delete ambiente.GDK_DPI_SCALE;
    saindo = false;
    driver = spawn(process.env.TAURI_DRIVER ?? path.resolve(os.homedir(), ".cargo/bin/tauri-driver"), [], {
      stdio: [null, process.stdout, process.stderr],
      env: ambiente,
    });
    driver.on("error", (erro) => {
      console.error("tauri-driver:", erro);
      process.exit(1);
    });
    driver.on("exit", (codigo) => {
      if (!saindo) {
        console.error("tauri-driver saiu com o código", codigo);
        process.exit(1);
      }
    });
  },

  afterSession: () => fecharDriver(),

  // Teste que falhou: a captura de tela (o workflow a guarda como artefato) e o estado da página,
  // para entender a falha sem reproduzi-la.
  afterTest: async (teste, _contexto, { passed }) => {
    if (passed) return;
    const pasta = path.join(aqui, "falhas");
    fs.mkdirSync(pasta, { recursive: true });
    const nome = teste.title.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 60);
    await browser.saveScreenshot(path.join(pasta, `${nome}.png`)).catch(() => {});
    const estado = await browser
      .execute(() => {
        const ativo = document.activeElement;
        return {
          janela: `${innerWidth}x${innerHeight}`,
          foco: `${ativo?.tagName}.${ativo?.className}`,
          focoNoLado: !!ativo?.closest(".area-lado"),
          selecao: window.getSelection()?.toString() ?? "",
          textoPrincipal: document.querySelectorAll(".conteudo .textLayer span").length,
          textoLado: document.querySelectorAll(".area-lado .textLayer span").length,
          paginasLado: document.querySelectorAll(".area-lado .page").length,
          anuncios: [...document.querySelectorAll('[aria-live]')].map((a) => a.textContent).filter(Boolean),
        };
      })
      .catch((erro) => String(erro));
    console.log(`[falha] ${teste.title}: ${JSON.stringify(estado)}`);
  },

  // O livro ainda abrindo, o pdf.js desenhando: as esperas são longas de propósito.
  connectionRetryTimeout: 120000,
};

function fecharDriver() {
  saindo = true;
  driver?.kill();
  if (pastaDaSessao) fs.rmSync(pastaDaSessao, { recursive: true, force: true });
  pastaDaSessao = undefined;
}

for (const sinal of ["exit", "SIGINT", "SIGTERM", "SIGHUP"]) process.on(sinal, fecharDriver);
