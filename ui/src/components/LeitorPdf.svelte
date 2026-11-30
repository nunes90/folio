<script lang="ts">
  import { rotuloNoPonto } from "../lib/posicao";
  import { onMount, tick, untrack } from "svelte";
  import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
  import type { PDFLinkService, PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
  import "pdfjs-dist/web/pdf_viewer.css";
  import "../lib/paginasPdf.css";
  import BarraPdf from "./BarraPdf.svelte";
  import ControlesVoz from "./ControlesVoz.svelte";
  import { idiomaDoTexto, paginasParaIdioma } from "../lib/idioma";
  import {
    blocoDasFrases,
    prepararVoz,
    idiomaValido,
    trechoDeFala,
    velocidadeDoTrecho,
  } from "../lib/voz";
  import { corDoRealce } from "../lib/realce";
  import Busca from "./Busca.svelte";
  import { pedirParaAbrir } from "../lib/linkExterno.svelte";
  import { Caminho, ehVoltar } from "../lib/caminho.svelte";
  import { ControleVoz } from "../lib/controleVoz.svelte";
  import { alturaParaCentralizar, vozMudaDePagina } from "../lib/acompanharVoz";
  import Indice from "./Indice.svelte";
  import AbasIndice, { type Aba } from "./AbasIndice.svelte";
  import DestaquesDoLeitor from "./DestaquesDoLeitor.svelte";
  import CartaoFixado from "./CartaoFixado.svelte";
  import LadoPdf from "./LadoPdf.svelte";
  import PedirSenha from "./PedirSenha.svelte";
  import { mensagemAoAbrir } from "../lib/errosAoAbrir";
  import ControlesLado from "./ControlesLado.svelte";
  import ListaDestaques from "./ListaDestaques.svelte";
  import ListaMarcadores from "./ListaMarcadores.svelte";
  import type { Destaque } from "../lib/biblioteca";
  import { ControleDestaques, type MudancaDeTrecho } from "../lib/controleDestaques.svelte";
  import { ControleMarcadores } from "../lib/controleMarcadores.svelte";
  import { frasesDoTrecho, trechoSeguinte, unir } from "../lib/frases";
  import {
    frasesDaCamada,
    paragrafosDaCamada,
    frasesParaFalar,
    ideiasDaCamada,
    tipoDaFrasePdf,
    textoDoTrecho,
  } from "../lib/frasesPdf";
  import {
    OPACIDADE_FORA,
    cruza,
    rolarSuave,
    uniao,
    veuNaPagina,
    vizinho,
    type Sentido,
  } from "../lib/umaIdeia";
  import { curva, duracao } from "../lib/animacao";
  import {
    MetaDaSessao,
    comandosDaMeta,
    comandosDoFoco,
    metaPorTermo,
    type Ponto,
  } from "../lib/meta.svelte";
  import { comandoQuantoFalta, estimar, textoDoRodape } from "../lib/estimativa";
  import { deveMostrar, haQuanto, ultimasFrases, type Continuacao } from "../lib/continuacao";
  import { piscar } from "../lib/piscar";
  import { Revisitas, comandosDasRevisitas, trechoDePaginas } from "../lib/revisitas.svelte";
  import type { Trecho } from "../lib/biblioteca";
  import { ritmoDeLeitura, trechoDoLivro } from "../lib/biblioteca";
  import { estiloDoMarcaTexto, posicaoDaBarra, resumo } from "../lib/destaques";
  import {
    acertou,
    lerLocalPdf,
    type Retangulo,
    naJanela,
    retangulosNaPagina,
    desenharCamadaDestaques,
    selecaoNoPdf,
  } from "../lib/destaquesPdf";
  import Carregando from "./Carregando.svelte";
  import MolduraLeitor from "./MolduraLeitor.svelte";
  import PainelPagina from "./PainelPagina.svelte";
  import PainelVoz from "./PainelVoz.svelte";
  import AbasAparencia from "./AbasAparencia.svelte";
  import { avisar } from "../lib/avisos.svelte";
  import {
    comandosDaVozNaturalDoApp,
    vozNatural,
  } from "../lib/vozNatural.svelte";
  import PainelTema from "./PainelTema.svelte";
  import { sistema, temaEfetivo } from "../lib/ambiente.svelte";
  import type { ItemIndice } from "../lib/foliate";
  import { log } from "../lib/log";
  import { inverterCanvas, PAGINAS, resolverPagina } from "../lib/pagina";
  import { camadaDeTexto as camadaDe, carregarPdfPorTrechos, carregarVisor, paginaRenderizada } from "../lib/pdf";
  import { atualizarPreferencias, preferencias } from "../lib/preferencias.svelte";
  import { achatar, converterSumario, itemAtual, type ItemSumarioPdf } from "../lib/sumario";
  import { resolverTema } from "../lib/temas";
  import { aguardarTransicao } from "../lib/transicao";
  import {
    comandosDaPagina,
    comandosDaVelocidade,
    comandosDoIndice,
    comandosDoLado,
    ladoPorTermo,
    irParaPagina,
    type Comando,
    type ComandosDoLeitor,
  } from "../lib/comandos";
  import type { ModoPdf } from "../lib/preferencias.svelte";

  let {
    tamanho,
    livroId,
    titulo,
    inicio,
    ultimaLeitura,
    ondeParou = true,
    onFechar,
    onProgresso,
    onComandos,
  }: {
    /** Tamanho do arquivo: o pdf.js o lê por trechos. */
    tamanho: number;
    /** Id do livro na biblioteca (para os destaques e os trechos). */
    livroId: string;
    titulo: string;
    /** Onde retomar, no formato `pagina:N` (salvo na biblioteca). */
    inicio?: string;
    /** Fim da última leitura (segundos desde 1970), para "Da última vez…" (M22). */
    ultimaLeitura?: number;
    /**
     * Mostrar o cartão "Onde você parou" ao abrir (M22)? Não, quando o livro abre num lugar
     * escolhido agora (um destaque da estante "Destaques", M42b).
     */
    ondeParou?: boolean;
    onFechar: () => void;
    onProgresso?: (localizacao: string, fracao: number) => void;
    /** Publica os comandos deste documento para a paleta (Ctrl+K), de novo a cada mudança. */
    onComandos?: (comandos: ComandosDoLeitor) => void;
  } = $props();

  let moldura: MolduraLeitor;
  let conteiner: HTMLDivElement;
  let busca = $state<ReturnType<typeof Busca>>();
  let visor: PDFViewer | undefined;
  /** Modos de rolagem do pdf.js (ScrollMode), disponíveis depois de carregar o visor. */
  let modosDeRolagem: { PAGE: number; VERTICAL: number } | undefined;
  let pronto = $state(false);
  let links: PDFLinkService | undefined;
  let tarefa: PDFDocumentLoadingTask | undefined;
  /** O pdf.js pediu a senha do PDF: a resposta vai para `atualizar` (PedirSenha). */
  let pedidoSenha = $state<{ atualizar: (senha: string) => void; erradas: number } | null>(null);

  /** Cancelou a senha: não é um erro, é não querer abrir agora. */
  let senhaCancelada = false;

  /** Cancelar a senha: fecha o PDF e volta à biblioteca, sem mensagem de erro. */
  function cancelarSenha() {
    pedidoSenha = null;
    senhaCancelada = true;
    log.info("senha do PDF cancelada: o documento não foi aberto");
    void tarefa?.destroy();
    onFechar();
  }

  let modoFoco = $state(false);
  let umaIdeia = $state(false);
  /** Meta da sessão (M20b): a moldura mostra; aqui, só a página em que a leitura está. */
  const meta = new MetaDaSessao();
  // Trechos revisitados (M21b): um trecho é a seção do sumário ou, sem sumário, um bloco de 10
  // páginas. As visitas só começam com o sumário carregado: senão o mesmo livro misturaria os
  // dois jeitos de contar.
  const revisitas = new Revisitas(
    () => livroId,
    (texto) => avisar(texto),
  );
  let sumarioPronto = false;

  /** O trecho da página `n`: a seção do sumário em que ela está, ou o bloco de páginas. */
  function trechoDaPagina(n: number): Trecho {
    const inicios = [...new Set(paginasDoIndice.values())].sort((a, b) => a - b);
    if (!inicios.length) return trechoDePaginas(n, total);
    let i = -1;
    while (i + 1 < inicios.length && inicios[i + 1]! <= n) i++;
    const inicio = i >= 0 ? inicios[i]! : 1;
    return {
      ordem: i + 1,
      rotulo: capituloDa(n) ?? `Início (páginas 1–${(inicios[0] ?? 2) - 1})`,
      local: `pagina:${inicio}`,
    };
  }

  function visitarPagina(n: number) {
    if (sumarioPronto && total) void revisitas.entrar(trechoDaPagina(n));
  }

  /** Saída planejada do modo foco (M20c): conta como uma meta, e a moldura sai ao cumprir. */
  const saidaDoFoco = new MetaDaSessao();

  /** Onde a leitura está, para a meta e para a saída planejada do foco. */
  function moverContagens(ponto: Ponto) {
    meta.mover(ponto);
    saidaDoFoco.mover(ponto);
  }

  // Destaques (M16c): a lógica comum está no ControleDestaques; aqui, a seleção na camada de
  // texto do pdf.js e uma camada própria sobre cada página (o arquivo do PDF não muda).
  let abaIndice = $state<Aba>("indice");
  let abas = $state<AbasIndice>();
  // Marcadores de página (M42a): no PDF, a página é o próprio lugar (`pagina:N`).
  const marcadores = new ControleMarcadores({
    get livroId() {
      return livroId;
    },
    aqui: () =>
      pronto
        ? { local: `pagina:${pagina}`, capitulo: capituloDa(pagina), posicao: total ? pagina / total : 0 }
        : null,
    naPagina: (m) => m.local === `pagina:${pagina}`,
    irPara: async (m) => {
      const n = Number(m.local.match(/^pagina:(\d+)$/)?.[1]);
      if (n) irPara(n);
    },
    anunciar: (texto) => (anuncio = texto),
  });

  const destaques = new ControleDestaques({
    get livroId() {
      return livroId;
    },
    titulo: () => titulo,
    // Com o lado aberto (M25c), os destaques são desenhados nos dois.
    desenhar: (d) => {
      redesenharDe(d);
      lado?.desenhar(d);
    },
    apagarDesenho: (d) => {
      redesenharDe(d);
      lado?.apagarDesenho(d);
    },
    irPara: irParaDestaque,
    focarTexto: () =>
      lado?.temSelecao() ? lado.focar() : conteiner.focus({ preventScroll: true }),
    limparSelecao: () => window.getSelection()?.removeAllRanges(),
    anunciar: (texto) => (anuncio = texto),
    mostrarLista: mostrarDestaques,
    // A seleção do modo frase era só a prévia: some com a barra. Senão o próximo Ctrl+D a
    // trataria como uma seleção feita com o mouse, fora do modo frase (sem Alt+↑/↓).
    aoFecharBarra: () => {
      if (modoFrase) window.getSelection()?.removeAllRanges();
      modoFrase = null;
      lado?.sairDoModoFrase();
      selecaoDaBarra = null;
      // A barra foi aberta com a voz lendo (Ctrl+D): a leitura continua de onde parou, e a
      // frase volta a ser só o realce.
      if (voz.retomarDepoisDaBarra()) window.getSelection()?.removeAllRanges();
    },
  });

  // Modo frase (M17b), como no EPUB: Ctrl+D sem seleção seleciona a primeira frase da página e
  // abre a barra; Alt+↑/↓ trocam de frase (passando de página nas pontas), Alt+Shift+↑/↓
  // encolhem ou estendem o trecho (dentro da página).
  let modoFrase: { pagina: number; frases: Range[]; de: number; ate: number } | null = null;
  /** Frases de cada camada de texto já dividida (o pdf.js troca a camada ao redesenhar). */
  const frasesPorCamada = new WeakMap<Element, Range[]>();

  // Uma ideia por vez (M19): o bloco atual da página; sobre os outros, um véu da cor do papel
  // (o desenho do PDF não tem elementos para esmaecer, como no EPUB). Os blocos são os do modo
  // frase (lib/frasesPdf.ts).
  let ideia: { pagina: number; atual: number; furos: Retangulo[] } | null = null;
  const ideiasPorCamada = new WeakMap<Element, HTMLElement[][]>();
  let pagina = $state(1);
  let total = $state(0);
  let zoom = $state(1);
  let resultadoBusca = $state("");
  let erro = $state<string | null>(null);

  // Sumário do PDF, no mesmo formato do índice do EPUB.
  let itensIndice = $state<ItemIndice[]>([]);
  let destinos = new Map<string, string | unknown[]>();
  let paginasDoIndice = $state(new Map<string, number>());
  /** A seção do sumário de uma página (o slider de posição a diz). */
  const secaoDaPagina = (p: number) => rotuloNoPonto(itensIndice, paginasDoIndice, p);
  const hrefAtual = $derived(itemAtual(paginasDoIndice, pagina));

  // Progresso honesto (M21): o ritmo neste livro (das sessões), buscado ao abrir e de 5 em 5
  // minutos (a sessão atual entra nele à medida que é gravada).
  let ritmo = $state<number | null>(null);
  /** Onde a seção atual acaba (fração): a página antes da próxima seção do sumário. */
  const fimDoCapitulo = $derived.by(() => {
    const seguintes = [...paginasDoIndice.values()].filter((p) => p > pagina);
    return seguintes.length && total ? (Math.min(...seguintes) - 1) / total : null;
  });
  const estimativa = $derived(estimar(total ? pagina / total : 0, ritmo, fimDoCapitulo));
  onMount(() => {
    const buscar = () =>
      ritmoDeLeitura(livroId)
        .then((r) => (ritmo = r))
        .catch((e) => log.warn(`ritmo de leitura: ${e}`));
    void buscar();
    void revisitas.carregar();
    const intervalo = setInterval(buscar, 5 * 60_000);
    return () => clearInterval(intervalo);
  });

  // Cor da página escolhida no painel Aparência.
  // A página escolhida (a automática segue a interface), igual à do EPUB.
  const paginaEfetiva = $derived(resolverPagina(preferencias.pagina, temaEfetivo()));
  const estiloPagina = $derived(PAGINAS[paginaEfetiva]);
  const invertida = $derived(paginaEfetiva === "noite");

  // Entrar ou sair da noite muda os pixels das páginas: o pdf.js as redesenha (as já
  // invertidas voltam ao original, e vice-versa). Creme e sépia são só uma camada por cima.
  let estavaInvertida = false;
  $effect(() => {
    const agora = invertida;
    if (!pronto || !visor || agora === estavaInvertida) return;
    estavaInvertida = agora;
    const v = visor;
    untrack(() => v.refresh());
  });

  /** Texto da região aria-live: anuncia a mudança de seção (não cada página). */
  let anuncio = $state("");
  let secaoAnunciada: string | undefined;
  $effect(() => {
    const secao = achatar(itensIndice).find((i) => i.href === hrefAtual)?.label.trim();
    // A primeira seção não é anunciada: o foco no título já informa o documento.
    if (secao && secao !== secaoAnunciada) {
      if (secaoAnunciada !== undefined) anuncio = `Seção: ${secao}`;
      secaoAnunciada = secao;
    }
  });

  // Página a página (como um livro, zoom "página inteira") ou rolagem contínua (zoom
  // "largura"). Reage na hora quando a preferência muda (e só a ela). A uma ideia por vez usa
  // sempre a rolagem contínua, sem mudar a preferência: ao desligá-la, volta o que era.
  // As chamadas ao pdf.js ficam em `untrack`: ele dispara eventos na hora (ex.:
  // "scalechanging"), e o estado que os tratadores leem (o zoom, a barra de destaque) viraria
  // dependência deste efeito. Aí mudar o zoom voltava para "página inteira", e abrir a barra
  // reaplicava o zoom e a fechava.
  $effect(() => {
    const paginas = preferencias.modoPdf === "paginas" && !umaIdeia;
    if (!pronto || !visor || !modosDeRolagem) return;
    const [v, modos] = [visor, modosDeRolagem];
    untrack(() => {
      v.scrollMode = paginas ? modos.PAGE : modos.VERTICAL;
      v.currentScaleValue = paginas ? "page-fit" : "page-width";
    });
  });

  /** Estados do PDFFindController (FindState no pdf.js). */
  const BUSCA = { ENCONTRADO: 0, NADA: 1, VOLTOU_AO_INICIO: 2, PENDENTE: 3 };

  onMount(() => {
    vozNatural.carregar().catch(() => {});
    const desligarVoz = voz.ligar();
    return () => {
      // Fechar o documento encerra a leitura em voz alta.
      desligarVoz();
    };
  });

  onMount(() => {
    moldura.focarTitulo();
    window.addEventListener("keydown", aoTeclar);
    window.addEventListener("pointerdown", aoApontar);
    // Na captura: antes de o link do pdf.js agir (ele navegaria a própria janela do app).
    conteiner.addEventListener("click", aoClicarEmLink, true);
    let fechado = false;
    abrir().catch((e) => {
      // Cancelar a senha também rejeita a abertura (o pdf.js desiste com o último motivo), e
      // fechar o livro ainda carregando também ("Loading aborted"): nenhum dos dois é erro.
      if (senhaCancelada || fechado) return;
      // Uma frase sobre o que houve (M26b); o erro técnico vai para o log.
      erro = mensagemAoAbrir(e, "pdf");
      log.error(`não foi possível abrir o PDF: ${e}`);
    });
    // A área do documento muda de tamanho (modo foco, painéis, janela): os zooms "página
    // inteira" e "largura" são recalculados, uma vez por quadro.
    // Só quando o tamanho muda de verdade: o pdf.js avisa "scalechanging" a cada reaplicação,
    // mesmo com a escala igual, e isso fechava a barra de destaque à toa.
    let quadro = 0;
    let tamanho = "";
    const observador =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            cancelAnimationFrame(quadro);
            quadro = requestAnimationFrame(() => {
              const novo = `${conteiner.clientWidth}x${conteiner.clientHeight}`;
              if (novo === tamanho) return;
              tamanho = novo;
              const valor = visor?.currentScaleValue;
              if (visor && (valor === "page-fit" || valor === "page-width"))
                visor.currentScaleValue = valor;
            });
          });
    observador?.observe(conteiner);
    return () => {
      window.removeEventListener("keydown", aoTeclar);
      window.removeEventListener("pointerdown", aoApontar);
      conteiner?.removeEventListener("click", aoClicarEmLink, true);
      observador?.disconnect();
      cancelAnimationFrame(quadro);
      fechado = true;
      tarefa?.destroy();
    };
  });

  async function abrir() {
    // Espera a transição da capa terminar: carregar o livro durante ela a faria engasgar.
    await aguardarTransicao();
    const { EventBus, PDFFindController, PDFLinkService, PDFViewer, ScrollMode } =
      await carregarVisor();
    modosDeRolagem = ScrollMode;
    const eventos = new EventBus();
    const l = new PDFLinkService({ eventBus: eventos });
    // Todo salto para um destino do documento passa por aqui: os links das páginas (sumário
    // impresso, referências, notas) e o nosso índice. Antes de ir, guarda-se de onde.
    const irAoDestino = l.goToDestination.bind(l);
    l.goToDestination = async (destino) => {
      const de = pagina;
      const guardado = caminho.sair(de);
      const pelosLinks = !saltoPeloIndice;
      await irAoDestino(destino);
      // O destino era na própria página: não houve salto.
      if (pagina === de && guardado) caminho.voltar();
      if (pelosLinks && pagina !== de)
        avisar("Você seguiu um link do documento.", "sucesso", {
          rotulo: "Voltar (Alt+←)",
          executar: voltarAoPonto,
        });
    };
    const busca = new PDFFindController({ eventBus: eventos, linkService: l });
    const v = new PDFViewer({ container: conteiner, eventBus: eventos, linkService: l, findController: busca });
    l.setViewer(v);
    visor = v;
    links = l;

    // Noite: inverte os pixels de cada página assim que o pdf.js a desenha (uma vez por
    // desenho). Registrado antes de qualquer outro "pagerendered": a virada (paginaRenderizada)
    // só começa depois, já com a página invertida. `cssTransform` é só um reescalonamento por
    // CSS, sem desenho novo: os pixels já estão invertidos.
    eventos.on(
      "pagerendered",
      ({ source, cssTransform, error }: { source: { canvas?: HTMLCanvasElement | null }; cssTransform: boolean; error: unknown }) => {
        if (invertida && !cssTransform && !error && source.canvas) {
          inverterCanvas(source.canvas);
        }
      },
    );
    estavaInvertida = invertida;
    // A camada dos destaques some quando o pdf.js refaz a página (zoom, redesenho): volta
    // a cada desenho, em porcentagens (não depende do zoom).
    eventos.on("pagerendered", ({ pageNumber }: { pageNumber: number }) => {
      desenharDestaques(pageNumber);
      desenharRealce(pageNumber);
      desenharIdeia(pageNumber);
    });
    // A camada de texto (de onde saem os blocos) pode ficar pronta depois do desenho.
    eventos.on("textlayerrendered", ({ pageNumber }: { pageNumber: number }) => {
      desenharIdeia(pageNumber);
      // A camada pode chegar depois da espera de `atualizarTextoAcessivel` (página pesada ao abrir).
      if (pageNumber === pagina) void atualizarTextoAcessivel(pageNumber);
    });

    eventos.on("pagesinit", () => {
      pronto = true; // o efeito acima aplica o modo e o zoom
      const n = Number(inicio?.match(/^pagina:(\d+)$/)?.[1]);
      if (n >= 1 && n <= v.pagesCount) v.currentPageNumber = n;
      pagina = v.currentPageNumber;
      marcadores.conferir();
      void atualizarTextoAcessivel(pagina);
      moverContagens({ rotulo: `página ${pagina}`, pagina });
      // Registra a abertura mesmo sem troca de página (senão o livro aparece como "Não iniciado").
      onProgresso?.(`pagina:${v.currentPageNumber}`, v.currentPageNumber / v.pagesCount);
    });
    eventos.on("pagechanging", ({ pageNumber }: { pageNumber: number }) => {
      // No modo frase, a página muda para acompanhar a frase: a barra vai junto.
      if (!modoFrase) destaques.esconderDe(false);
      pagina = pageNumber;
      marcadores.conferir();
      void atualizarTextoAcessivel(pageNumber);
      onProgresso?.(`pagina:${pageNumber}`, total ? pageNumber / total : 0);
      moverContagens({ rotulo: `página ${pageNumber}`, pagina: pageNumber });
      visitarPagina(pageNumber);
      // Rolando com o mouse, a uma ideia passa à página nova quando o bloco atual sai da tela.
      if (ideia && ideia.pagina !== pageNumber && !ideiaNaTela()) void irParaIdeiaDa(pageNumber);
    });
    eventos.on("scalechanging", ({ scale }: { scale: number }) => {
      // A barra fica fora de lugar só se o zoom mudou de fato.
      if (scale !== zoom) destaques.esconderDe(false);
      zoom = scale;
    });
    eventos.on(
      "updatefindcontrolstate",
      ({ state, matchesCount }: { state: number; matchesCount: { current: number; total: number } }) => {
        if (state === BUSCA.PENDENTE) resultadoBusca = "Buscando…";
        else if (state === BUSCA.NADA) resultadoBusca = "Nada encontrado";
        else resultadoBusca = `${matchesCount.current} de ${matchesCount.total}`;
      },
    );
    eventos.on(
      "updatefindmatchescount",
      ({ matchesCount }: { matchesCount: { current: number; total: number } }) => {
        if (matchesCount.total) resultadoBusca = `${matchesCount.current} de ${matchesCount.total}`;
      },
    );

    await destaques.carregar();
    await marcadores.carregar();
    tarefa = carregarPdfPorTrechos(livroId, tamanho, trechoDoLivro, () => {
      erro = "Não foi possível ler o arquivo deste livro. Volte à biblioteca e importe-o de novo.";
    });
    // Senha de usuário (M26b): o pdf.js pede uma vez sem senha e de novo a cada senha errada
    // (motivo 2 = PasswordResponses.INCORRECT_PASSWORD).
    tarefa.onPassword = (atualizar: (senha: string) => void, motivo: number) => {
      pedidoSenha = { atualizar, erradas: motivo === 2 ? (pedidoSenha?.erradas ?? 0) + 1 : 0 };
    };
    const documento = await tarefa.promise;
    pedidoSenha = null;
    documentoPdf = documento;
    // Para as medições de memória (e2e/specs/medir-memoria.e2e.js): com a marca ligada, o
    // documento e o visor ficam ao alcance da página de teste. Sem ela, nada muda.
    const medir = localStorage.getItem("folio-medir") ?? "";
    if (medir) Object.assign(window, { __folioPdf: { documento, visor: () => visor } });
    total = documento.numPages;
    // O idioma do PDF escolhe a voz (a natural para inglês, M27). A maioria dos PDFs não o declara
    // no catálogo: aí vale o idioma do texto, a partir da página salva.
    const paginaSalva = Number(inicio?.match(/^pagina:(\d+)$/)?.[1]) || 1;
    if (!medir.includes("sem-idioma")) documento
      .getMetadata()
      .then(async ({ info }) => {
        idiomaDoPdf = idiomaValido((info as { Language?: unknown }).Language);
        idiomaDoPdf ??= await idiomaPelasPaginas(documento, paginaSalva);
        log.info(`idioma do PDF: ${idiomaDoPdf ?? "desconhecido"}`);
      })
      .catch(() => {});
    v.setDocument(documento);
    l.setDocument(documento);
    (medir.includes("sem-sumario") ? Promise.resolve() : carregarSumario(documento))
      .catch((e) => log.warn(`sumário do PDF indisponível: ${e}`))
      .finally(() => {
        sumarioPronto = true;
        visitarPagina(pagina);
        // Com o sumário, o cartão já sabe o nome da seção.
        // A página salva: o pdf.js pode ainda não ter ido até ela.
        const salva = Number(inicio?.match(/^pagina:(\d+)$/)?.[1]) || pagina;
        montarContinuacao(documento, salva).catch((e) => log.warn(`onde você parou: ${e}`));
      });
  }

  // "Onde você parou" (M22): ao reabrir depois de uma hora ou mais, a seção e a página, com as
  // últimas frases da página anterior (do texto do próprio PDF, pelo pdf.js).
  let continuacao = $state<Continuacao | null>(null);
  /** A página salva: ao fechar o cartão, o primeiro bloco de texto dela pisca. */
  let paginaDaContinuacao = 0;

  async function piscarOndeParou() {
    const n = paginaDaContinuacao;
    const primeira = (await ideiasDaPagina(n))[0];
    const el = paginaEl(n);
    if (!primeira || !el) return;
    const caixa = el.getBoundingClientRect();
    const r = uniao(primeira.map((p) => p.getBoundingClientRect()));
    const folga = 3;
    piscar(
      el,
      [
        {
          left: r.left - caixa.left - folga,
          top: r.top - caixa.top - folga,
          width: r.width + 2 * folga,
          height: r.height + 2 * folga,
        },
      ],
      marcaTexto,
    );
  }

  /** Texto de uma página pelo pdf.js (sem desenhá-la). */
  async function textoDaPagina(documento: PDFDocumentProxy, n: number): Promise<string> {
    const conteudo = await (await documento.getPage(n)).getTextContent();
    return conteudo.items
      .map((item) => ("str" in item ? item.str + (item.hasEOL ? " " : "") : ""))
      .join("");
  }

  /**
   * O idioma pelo texto das páginas perto de `n` (a capa ou um título sozinho não bastam; perto do
   * fim, listas de nomes), juntando o texto até dar para dizer.
   */
  async function idiomaPelasPaginas(documento: PDFDocumentProxy, n: number): Promise<string | null> {
    let texto = "";
    for (const p of paginasParaIdioma(n, documento.numPages)) {
      texto += " " + (await textoDaPagina(documento, p));
      const idioma = idiomaDoTexto(texto);
      if (idioma) return idioma;
    }
    return null;
  }

  async function montarContinuacao(documento: PDFDocumentProxy, n: number) {
    const agora = Date.now() / 1000;
    if (!ondeParou || !deveMostrar(!!inicio, ultimaLeitura, agora)) return;
    let trecho: string[] = [];
    if (n > 1) {
      const texto = await textoDaPagina(documento, n - 1);
      trecho = ultimasFrases(texto, 3).map((f) => resumo(f, 300));
    }
    const secao = capituloDa(n);
    paginaDaContinuacao = n;
    continuacao = {
      onde: secao ? `em “${secao}”, na página ${n}` : `na página ${n}`,
      quando: ultimaLeitura ? haQuanto(ultimaLeitura, agora) : undefined,
      trecho,
    };
  }

  async function carregarSumario(documento: PDFDocumentProxy) {
    const sumario = converterSumario((await documento.getOutline()) as ItemSumarioPdf[] | null);
    destinos = sumario.destinos;
    itensIndice = sumario.itens;
    // Página de cada item, para destacar a seção atual (como no EPUB).
    const paginas = new Map<string, number>();
    for (const [href, destino] of destinos) {
      try {
        const explicito =
          typeof destino === "string" ? await documento.getDestination(destino) : destino;
        const alvo = explicito?.[0];
        const indice =
          typeof alvo === "number"
            ? alvo
            : alvo && typeof alvo === "object"
              ? await documento.getPageIndex(alvo as { num: number; gen: number })
              : undefined;
        if (indice !== undefined) paginas.set(href, indice + 1);
      } catch {
        // Destino quebrado: o item continua navegável pelo pdf.js, só não é destacado.
      }
    }
    paginasDoIndice = paginas;
    if (localStorage.getItem("folio-medir")) Object.assign(window, { __folioSumario: { itens: destinos.size } });
  }

  // "De onde vim" (M35a), como no EPUB: os saltos (link do documento, índice, destaque, o campo da
  // página, o slider) guardam a página de partida; Alt+← volta a ela. Virar páginas não entra.
  const caminho = new Caminho<number>();

  /** Vai à página `n`; se não for a vizinha, é um salto: dá para voltar. */
  function saltarPara(n: number) {
    if (Math.abs(n - pagina) > 1) caminho.sair(pagina);
    irPara(n);
  }

  function voltarAoPonto() {
    const n = caminho.voltar();
    if (n === null) return;
    destaques.esconder();
    irPara(n);
    conteiner.focus({ preventScroll: true });
    anuncio = `De volta à página ${n}.`;
  }

  /** O índice não avisa (a pessoa acabou de escolher a seção); um link do documento, sim. */
  let saltoPeloIndice = false;

  async function irParaSecao(href: string) {
    const destino = destinos.get(href);
    if (!links || destino === undefined) return;
    saltoPeloIndice = true;
    try {
      await links.goToDestination(destino);
    } finally {
      saltoPeloIndice = false;
    }
    // Leva o foco ao documento: o leitor de tela continua a leitura dali.
    conteiner.focus();
  }

  /**
   * Página a página, a navegação passa pela moldura: mesma animação de virada que o EPUB.
   * Na rolagem contínua, o próprio pdf.js rola até a página (virar não faria sentido).
   */
  function irPara(n: number) {
    if (!visor || n < 1 || n > total || n === pagina) return;
    const v = visor;
    if (preferencias.modoPdf === "rolagem" || umaIdeia) {
      v.currentPageNumber = n;
      return;
    }
    moldura.virarPagina(n > pagina ? "direita" : "esquerda", () => {
      v.currentPageNumber = n;
      return paginaRenderizada(v, n);
    });
  }



  function buscar(termo: string, anterior: boolean) {
    visor?.eventBus.dispatch("find", {
      source: null,
      // Mesmo termo de novo: "again" avança para a próxima ocorrência em vez de recomeçar.
      type: "again",
      query: termo,
      caseSensitive: false,
      entireWord: false,
      highlightAll: true,
      findPrevious: anterior,
      matchDiacritics: false,
    });
  }

  const MODOS_PDF: [ModoPdf, string][] = [
    ["paginas", "página a página"],
    ["rolagem", "rolagem contínua"],
  ];

  // Paleta de comandos: o que dá para fazer neste documento agora. Digitar um número oferece
  // "Ir para a página N" (porTermo).
  $effect(() => {
    const lista: Comando[] = [
      {
        id: "proxima",
        titulo: "Próxima página",
        grupo: "Leitura",
        teclas: [["→"]],
        executar: () => irPara(pagina + 1),
      },
      {
        id: "anterior",
        titulo: "Página anterior",
        grupo: "Leitura",
        teclas: [["←"]],
        executar: () => irPara(pagina - 1),
      },
      {
        id: "primeira",
        titulo: "Ir para a primeira página",
        grupo: "Leitura",
        palavras: "início",
        executar: () => saltarPara(1),
      },
      {
        id: "ultima",
        titulo: "Ir para a última página",
        grupo: "Leitura",
        palavras: "fim",
        executar: () => saltarPara(total),
      },
      {
        id: "buscar-pdf",
        titulo: "Buscar no documento",
        grupo: "Leitura",
        teclas: [["Ctrl", "F"]],
        executar: () => void busca?.abrir(),
      },
      {
        id: "modo-foco",
        titulo: modoFoco ? "Sair do modo foco" : "Entrar no modo foco",
        grupo: "Leitura",
        teclas: [["Ctrl", "Shift", "F"]],
        palavras: "tela cheia esconder barras",
        executar: () => moldura.alternarFoco(),
      },
      {
        id: "uma-ideia",
        titulo: umaIdeia ? "Desligar uma ideia por vez" : "Ligar uma ideia por vez",
        grupo: "Leitura",
        teclas: [["Ctrl", "Shift", "B"]],
        palavras: "bloco parágrafo esmaecer concentrar",
        executar: () => moldura.alternarUmaIdeia(),
      },
      ...(umaIdeia
        ? [
            {
              id: "ideia-proxima",
              titulo: "Próximo bloco",
              grupo: "Leitura",
              teclas: [["↓"]],
              palavras: "parágrafo seguinte",
              executar: () => void andarIdeia("frente"),
            },
            {
              id: "ideia-anterior",
              titulo: "Bloco anterior",
              grupo: "Leitura",
              teclas: [["↑"]],
              palavras: "parágrafo",
              executar: () => void andarIdeia("tras"),
            },
          ]
        : []),
      ...(continuacao
        ? [
            {
              id: "onde-parei",
              titulo: "Mostrar onde eu tinha parado",
              grupo: "Leitura",
              palavras: "continuar última vez retomar",
              executar: () => moldura.mostrarContinuacao(),
            },
          ]
        : []),
      {
        id: "mostrar-indice",
        titulo: "Mostrar o índice",
        grupo: "Leitura",
        palavras: "capítulos sumário",
        executar: () => void moldura.mostrarPainel("indice"),
      },
      {
        id: "mostrar-aparencia",
        titulo: "Mostrar a aparência",
        grupo: "Leitura",
        palavras: "painel",
        executar: () => void moldura.mostrarPainel("aparencia"),
      },
      {
        id: "zoom-mais",
        titulo: "Aumentar o zoom",
        grupo: "Zoom",
        teclas: [["Ctrl", "+"]],
        executar: () => visor?.increaseScale(),
      },
      {
        id: "zoom-menos",
        titulo: "Diminuir o zoom",
        grupo: "Zoom",
        teclas: [["Ctrl", "−"]],
        executar: () => visor?.decreaseScale(),
      },
      {
        id: "zoom-largura",
        titulo: "Ajustar à largura",
        grupo: "Zoom",
        teclas: [["Ctrl", "0"]],
        executar: () => {
          if (visor) visor.currentScaleValue = "page-width";
        },
      },
      ...MODOS_PDF.map(([modoPdf, nome]) => ({
        id: `modo-${modoPdf}`,
        titulo: `Exibição: ${nome}`,
        grupo: "Aparência",
        dica: preferencias.modoPdf === modoPdf ? "atual" : undefined,
        executar: () => atualizarPreferencias({ modoPdf }),
      })),
      ...marcadores.comandos("pdf"),
      ...destaques.comandos(destacarSelecao),
      ...caminho.comandos(voltarAoPonto),
      ...voz.comandos(),
      ...comandosDaVelocidade(preferencias, atualizarPreferencias),
      ...comandosDaVozNaturalDoApp(preferencias, atualizarPreferencias),
      comandoQuantoFalta(estimativa, "pdf", (texto) => (anuncio = texto)),
      ...comandosDasRevisitas(revisitas.lista, (local) => {
        const n = Number(local.match(/^pagina:(\d+)$/)?.[1]);
        if (n) irPara(n);
      }),
      ...comandosDaMeta(meta, "pdf"),
      ...comandosDoFoco(saidaDoFoco, "pdf", (m) => moldura.focarPor(m)),
      ...comandosDoLado(ladoInicio !== null, itensIndice, {
        abrir: (href) => {
          const p = paginasDoIndice.get(href);
          if (p) void abrirAoLado(p);
        },
        abrirAqui: () => void abrirAoLado(pagina),
        fechar: fecharLado,
        alternar: alternarLado,
      }),
      ...comandosDoIndice(itensIndice, hrefAtual, irParaSecao),
      ...comandosDaPagina(preferencias, atualizarPreferencias),
    ];
    const n = total;
    const aberto = ladoInicio !== null;
    onComandos?.({
      comandos: lista,
      porTermo: (termo) => [
        ...ladoPorTermo(termo, n, aberto, (p) => void abrirAoLado(p)),
        ...irParaPagina(termo, n, saltarPara),
        ...metaPorTermo(termo, meta, "pdf"),
      ],
    });
  });

  /** O elemento da página `n` (o .page do pdf.js), se estiver no DOM. */
  function paginaEl(n: number): HTMLElement | null {
    // Sem contêiner: o leitor já fechou enquanto uma tarefa assíncrona terminava.
    return conteiner?.querySelector<HTMLElement>(`.page[data-page-number="${n}"]`) ?? null;
  }

  /** (Re)desenha a camada de destaques da página `n` (e a do lado, se aberto: M25c). */
  function desenharDestaques(n: number) {
    const el = paginaEl(n);
    if (el) desenharCamadaDestaques(el, n, destaques.lista);
  }

  function redesenharDe(d: Destaque) {
    const local = lerLocalPdf(d.local);
    if (local) desenharDestaques(local.pagina);
  }

  $effect(() => {
    const ligada = umaIdeia;
    if (!pronto) return;
    untrack(() => {
      if (ligada) void ligarIdeia();
      else desligarIdeia();
    });
  });

  /** Os blocos da página `n` (vazio se ela não tiver texto). */
  /**
   * As ideias da página `n`, na ordem de leitura (vazio se ela não tiver texto): os blocos, com
   * os rótulos de figura e as partes de equação juntos (lib/frasesPdf.ts).
   */
  async function ideiasDaPagina(n: number): Promise<HTMLElement[][]> {
    const camada = await camadaDeTexto(n);
    return camada ? ideiasDe(camada) : [];
  }

  function ideiasDe(camada: Element): HTMLElement[][] {
    const ideias = ideiasPorCamada.get(camada) ?? ideiasDaCamada(camada);
    ideiasPorCamada.set(camada, ideias);
    return ideias;
  }

  async function ligarIdeia() {
    // O efeito do modo passa à rolagem contínua (e o pdf.js redesenha): espera o novo layout.
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    if (umaIdeia) await irParaIdeiaDa(pagina, "frente", true, true);
  }

  function desligarIdeia() {
    const camadas = [...conteiner.querySelectorAll(".camada-ideia")];
    ideia = null;
    for (const c of camadas) c.classList.add("escondida");
    setTimeout(() => camadas.forEach((c) => c.remove()), duracao("media"));
  }

  /**
   * A uma ideia passa para a página `n`: o primeiro bloco dela (ou o último, vindo de trás).
   * As outras páginas ficam esmaecidas por inteiro.
   */
  async function irParaIdeiaDa(n: number, sentido: Sentido = "frente", centralizar = false, aparecer = false) {
    const anterior = ideia?.pagina;
    ideia = { pagina: n, atual: -1, furos: [] };
    if (anterior !== undefined && anterior !== n) desenharIdeia(anterior);
    // A página ainda não foi desenhada (longe da tela): rola até ela para o pdf.js desenhá-la.
    const el = paginaEl(n);
    if (centralizar && el && !el.querySelector(".textLayer:has(span)"))
      centralizarEm(el.getBoundingClientRect().top);
    const ideias = await ideiasDaPagina(n);
    if (!ideia || ideia.pagina !== n) return;
    ideia.atual = sentido === "frente" ? 0 : ideias.length - 1;
    if (aparecer) for (const p of conteiner.querySelectorAll<HTMLElement>(".page:has(canvas)"))
      desenharIdeia(Number(p.dataset.pageNumber), true);
    else desenharIdeia(n);
    mostrarIdeia(centralizar);
  }

  /**
   * (Re)desenha a camada da página `n`: um véu só, sobre a página inteira, com um furo no bloco
   * atual (nas outras páginas, sem furo). Véus separados por bloco se sobrepunham nas folgas
   * (faixas mais escuras). Trocar de bloco só move o furo (transform). `aparecer`: ao ligar, o
   * véu esmaece a página aos poucos.
   */
  function desenharIdeia(n: number, aparecer = false) {
    const el = paginaEl(n);
    if (!el) return;
    el.querySelector(".camada-ideia")?.remove();
    if (!ideia) return;
    const camada = document.createElement("div");
    camada.className = "camada-ideia";
    camada.setAttribute("aria-hidden", "true");
    camada.append(document.createElement("div"));
    if (ideia.pagina === n) {
      const camadaTexto = el.querySelector(".textLayer:has(span)");
      if (!camadaTexto) return;
      const caixa = el.getBoundingClientRect();
      ideia.furos = ideiasDe(camadaTexto).map((pedacos) =>
        veuNaPagina(uniao(pedacos.map((p) => p.getBoundingClientRect())), caixa),
      );
    } else camada.classList.add("sem-furo");
    // Acima do desenho e dos destaques, abaixo da camada de texto (que continua selecionável).
    const antes = el.querySelector(".camada-destaques") ?? el.querySelector(".canvasWrapper");
    if (antes) antes.after(camada);
    else el.prepend(camada);
    if (ideia.pagina === n) mostrarIdeia(false);
    if (aparecer) {
      camada.classList.add("escondida");
      requestAnimationFrame(() => camada.classList.remove("escondida"));
    }
  }

  /**
   * Leva o furo ao bloco atual (sem bloco, ex.: página só com imagem, a página não fica
   * esmaecida). `centralizar`: a página rola até o bloco ficar no meio da tela.
   */
  function mostrarIdeia(centralizar = true) {
    if (!ideia) return;
    const camada = paginaEl(ideia.pagina)?.querySelector<HTMLElement>(".camada-ideia");
    const furo = camada?.firstElementChild as HTMLElement | null | undefined;
    const r = ideia.furos[ideia.atual];
    if (!camada || !furo) return;
    camada.classList.toggle("sem-bloco", !r);
    if (!r) return;
    // Em porcentagens do próprio furo (do tamanho da página): não depende do zoom.
    furo.style.transform = `translate(${r.x * 100}%, ${r.y * 100}%) scale(${r.l}, ${r.a})`;
    if (!centralizar) return;
    const pag = camada.getBoundingClientRect();
    const altura = r.a * pag.height;
    const tela = conteiner.clientHeight;
    // Cabe na tela: no meio; senão, o começo no alto.
    centralizarEm(pag.top + r.y * pag.height + Math.min(altura, tela) / 2);
  }

  /** Rola o documento até a altura `y` (da janela) ficar no meio da tela. */
  function centralizarEm(y: number) {
    const tela = conteiner.getBoundingClientRect();
    const topo = conteiner.scrollTop + y - (tela.top + tela.height / 2);
    rolarSuave(conteiner, topo, duracao("longa"), curva);
  }

  /** O bloco atual (ou, sem bloco, a página dele) ainda aparece na tela? */
  function ideiaNaTela(): boolean {
    const el = ideia ? paginaEl(ideia.pagina) : null;
    if (!ideia || !el) return false;
    const pag = el.getBoundingClientRect();
    const r = ideia.furos[ideia.atual] ?? { y: 0, a: 1 };
    const [topo, base] = [pag.top + r.y * pag.height, pag.top + (r.y + r.a) * pag.height];
    const tela = conteiner.getBoundingClientRect();
    return base > tela.top && topo < tela.bottom;
  }

  /** ↓ (frente) e ↑ (trás): o bloco vizinho, no meio da tela; nas pontas, a página vizinha. */
  async function andarIdeia(sentido: Sentido) {
    if (!ideia) return;
    const n = ideia.pagina;
    const i = vizinho(ideia.furos, ideia.atual, sentido);
    if (i !== null) {
      ideia.atual = i;
      mostrarIdeia();
      return;
    }
    const vizinha = sentido === "frente" ? n + 1 : n - 1;
    if (vizinha < 1 || vizinha > total) {
      anuncio = sentido === "frente" ? "Fim do documento." : "Início do documento.";
      return;
    }
    await irParaIdeiaDa(vizinha, sentido, true);
  }

  /** Clique no texto com a uma ideia ligada: o bloco clicado vem à frente. */
  async function escolherIdeiaEm(n: number, x: number, y: number) {
    if (!ideia) return;
    if (ideia.pagina !== n) await irParaIdeiaDa(n);
    if (!ideia) return;
    const i = ideia.furos.findIndex((r) => acertou([r], x, y));
    if (i < 0 || i === ideia.atual) return;
    ideia.atual = i;
    mostrarIdeia();
  }

  // O marca-texto se mistura com a página: multiply no papel claro, screen na noite.
  const marcaTexto = $derived(estiloDoMarcaTexto(invertida));

  /** Título da seção (do sumário) em que a página `n` está. */
  function capituloDa(n: number): string | null {
    const href = itemAtual(paginasDoIndice, n);
    return achatar(itensIndice).find((i) => i.href === href)?.label.trim() ?? null;
  }

  /** Há texto selecionado numa página? Abre a barra sobre ele. */
  function verSelecao(focar: boolean): boolean {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return false;
    const range = sel.getRangeAt(0);
    const achada = selecaoNoPdf(range, conteiner, total, capituloDa);
    if (!achada) return false;
    // Guardada para o "Ouvir": clicar no botão da barra pode desfazer a seleção da página (a
    // camada de texto e a barra estão no mesmo documento; no EPUB, o capítulo é outro).
    selecaoDaBarra = { pagina: achada.pagina, trecho: range.cloneRange() };
    destaques.mostrarSelecao(achada.selecao, achada.posicao, focar);
    return true;
  }


  // Leitura em voz alta (M23), com o mesmo modelo do EPUB: uma página por vez, em trechos do
  // mesmo tipo (texto, lista, código; uma mensagem cada), com uma marca por frase (as frases do
  // M17b, na ordem de leitura); a frase lida fica realçada na camada de texto e, no fim da
  // página, a leitura passa à seguinte. Pausar cancela a fala; retomar
  // fala de novo a partir da frase marcada (a pausa do speech-dispatcher pulava o resto).
  // O estado, a pausa, o "Ouvir" e os eventos são do ControleVoz (igual no EPUB); aqui fica o
  // que é do PDF.
  const voz = new ControleVoz<{ pagina: number; frase: number }>({
    comecar: (desde) => lerDesde(desde?.pagina ?? pagina, desde?.frase ?? 0),
    aoMarcar: (marca) => {
      if (!leitura) return;
      leitura.marca = Number(marca);
      const frase = leitura.frases[leitura.marca];
      // A frase lida fica realçada (o mesmo do EPUB); se a página mudou à mão, volta.
      levarVozAte(leitura.pagina);
      if (frase) mostrarFraseLida(leitura.pagina, frase);
    },
    // O trecho seguinte da página (ou a página seguinte).
    seguir: async () => {
      if (leitura) await lerDesde(leitura.pagina, leitura.fim, false);
    },
    retomar: async () => {
      if (leitura) await lerDesde(leitura.pagina, leitura.marca);
    },
    aoParar: () => {
      leitura = null;
      trocarRealce(null);
    },
    mostrarFrase: (frase) => {
      const n = paginaDaFrase(frase);
      levarVozAte(n);
      mostrarFraseLida(n, frase);
    },
    blocoDoTrecho: (frases, desde) => {
      const bloco = blocoDasFrases(frases.slice(desde).map(textoDoTrecho), desde);
      return (
        bloco && {
          ssml: bloco.ssml,
          config: {
            idioma: idiomaDoPdf,
            velocidade: velocidadeDoTrecho(preferencias.velocidadeVoz, tipoDaFrasePdf(frases[desde])),
          },
        }
      );
    },
    anunciar: (texto) => (anuncio = texto),
  });
  // Pergunta de novo quando a voz natural é baixada ou removida.
  $effect(() => {
    void vozNatural.mudancas;
    voz.conferir();
  });

  /** A página em que a frase está (a atual, se a camada de texto dela já saiu da tela). */
  function paginaDaFrase(frase: Range): number {
    const no = frase.startContainer;
    const el = no instanceof Element ? no : no.parentElement;
    return Number(el?.closest<HTMLElement>(".page")?.dataset.pageNumber) || pagina;
  }

  /**
   * O que está sendo lido: a página, as frases dela, a última frase marcada e onde acaba o
   * trecho em fala (listas e código vão em mensagens próprias, mais devagar).
   */
  let leitura: { pagina: number; frases: Range[]; marca: number; fim: number } | null = null;
  /** O realce da frase marcada pela voz, em frações da página (como os destaques). */
  let realceVoz: { pagina: number; retangulos: Retangulo[] } | null = null;
  /** A seleção sobre a qual a barra abriu (ver `verSelecao`). */
  let selecaoDaBarra: { pagina: number; trecho: Range } | null = null;

  /**
   * Fala, a partir da frase `inicio` da página `n`, o trecho seguinte de frases do mesmo tipo
   * (texto, lista ou código); páginas sem texto são puladas. `lerAPrimeira`: a frase `inicio` é
   * lida mesmo fora do texto principal (é de onde se pediu para ouvir).
   */
  async function lerDesde(n: number, inicio: number, lerAPrimeira = true) {
    const minha = voz.novaVez();
    for (let p = n, de = inicio, forcar = lerAPrimeira; p <= total; p++, de = 0, forcar = false) {
      levarVozAte(p);
      const frases = await frasesDaPagina(p);
      // Só o texto principal: a margem, as legendas e o número da página não são lidos.
      const principais = (await ideiasDaPagina(p)).flat();
      if (minha !== voz.vez) return;
      const textos = frasesParaFalar(frases, de, principais, forcar);
      const { ate, tipo } = trechoDeFala(frases.slice(de).map(tipoDaFrasePdf), textos);
      const bloco = blocoDasFrases(textos.slice(0, ate), de);
      if (!bloco) continue;
      leitura = { pagina: p, frases, marca: de, fim: de + ate };
      await voz.falar(bloco.ssml, {
        idioma: idiomaDoPdf,
        velocidade: velocidadeDoTrecho(preferencias.velocidadeVoz, tipo),
      });
      void prepararSeguinte(minha, p, frases, de + ate);
      return;
    }
    voz.acabou("Fim do documento.");
  }

  /**
   * Adianta a voz do trecho seguinte: o resto da página ou o começo da próxima (se a camada de
   * texto dela já existir; o pdf.js costuma desenhar a página seguinte de antemão).
   */
  async function prepararSeguinte(minha: number, p: number, frases: Range[], fim: number) {
    let [pagina, lista, de] = [p, frases, fim];
    if (de >= lista.length) {
      if (p >= total) return;
      [pagina, lista, de] = [p + 1, await frasesDaPagina(p + 1), 0];
    }
    const principais = (await ideiasDaPagina(pagina)).flat();
    if (minha !== voz.vez) return;
    const textos = frasesParaFalar(lista, de, principais, false);
    const { ate, tipo } = trechoDeFala(lista.slice(de).map(tipoDaFrasePdf), textos);
    const bloco = blocoDasFrases(textos.slice(0, ate), de);
    if (!bloco) return;
    prepararVoz(bloco.ssml, {
      idioma: idiomaDoPdf,
      velocidade: velocidadeDoTrecho(preferencias.velocidadeVoz, tipo),
    }).catch((erro) => log.warn(`${erro}`));
  }

  /**
   * A frase marcada pela voz (M23b), realçada numa camada como a dos destaques: não usa a
   * seleção (um clique não a desfaz e ela fica na pausa) e segue as linhas do texto.
   */
  /** A voz leva a tela à página `n` só quando precisa (ver `vozMudaDePagina`). */
  function levarVozAte(n: number) {
    const continuo = preferencias.modoPdf === "rolagem" || umaIdeia;
    const desenhada = !!paginaEl(n)?.querySelector(".textLayer:has(span)");
    if (vozMudaDePagina({ lida: n, atual: pagina, continuo, desenhada })) irPara(n);
  }

  function mostrarFraseLida(n: number, frase: Range) {
    voz.fraseLida = frase;
    const caixa = paginaEl(n)?.getBoundingClientRect();
    const retangulos = caixa ? retangulosNaPagina([...frase.getClientRects()], caixa) : [];
    trocarRealce({ pagina: n, retangulos });
    // A frase saiu da tela (página mais alta que a janela, rolagem contínua, zoom): a página
    // rola até ela, senão a leitura segue fora da vista.
    if (caixa) {
      const tela = conteiner.getBoundingClientRect();
      const y = alturaParaCentralizar(retangulos, caixa, tela);
      if (y !== null) centralizarEm(y);
    }
  }

  function trocarRealce(novo: typeof realceVoz) {
    const antes = realceVoz?.pagina;
    realceVoz = novo;
    if (antes !== undefined && antes !== novo?.pagina) desenharRealce(antes);
    if (novo) desenharRealce(novo.pagina);
  }

  /** A camada do realce da voz na página `n` (refeita a cada desenho do pdf.js). */
  function desenharRealce(n: number) {
    const el = paginaEl(n);
    if (!el) return;
    el.querySelector(".camada-voz")?.remove();
    if (realceVoz?.pagina !== n || !realceVoz.retangulos.length) return;
    const camada = document.createElement("div");
    camada.className = "camada-voz";
    camada.setAttribute("aria-hidden", "true");
    const cor = corDoRealce();
    for (const r of realceVoz.retangulos) {
      const marca = document.createElement("div");
      Object.assign(marca.style, {
        left: `${r.x * 100}%`,
        top: `${r.y * 100}%`,
        width: `${r.l * 100}%`,
        height: `${r.a * 100}%`,
        background: cor,
      });
      camada.append(marca);
    }
    // Como os destaques: acima do desenho da página e abaixo da camada de texto.
    const antes = el.querySelector(".camada-destaques") ?? el.querySelector(".canvasWrapper");
    if (antes) antes.after(camada);
    else el.prepend(camada);
  }

  /** Ouvir a partir do trecho da barra (seleção, frase ou destaque) até o fim do documento. */
  async function ouvirDaqui() {
    const barra = destaques.barra;
    let n = pagina;
    let trecho: Range | null = null;
    let retangulos: Retangulo[] | null = null;
    if (modoFrase) {
      n = modoFrase.pagina;
      trecho = unir(modoFrase.frases, modoFrase.de, modoFrase.ate);
    } else if (barra?.destaque) {
      const local = lerLocalPdf(barra.destaque.local);
      if (local) {
        n = local.pagina;
        retangulos = local.retangulos;
      }
    } else if (selecaoDaBarra) {
      n = selecaoDaBarra.pagina;
      trecho = selecaoDaBarra.trecho;
    }
    voz.naoRetomar();
    destaques.fecharBarra();
    const frases = await frasesDaPagina(n);
    let doTrecho: Range[] = [];
    if (trecho) {
      doTrecho = frasesDoTrecho(frases, trecho);
    } else if (retangulos) {
      // Um destaque guarda retângulos (frações da página): as frases que caem dentro deles.
      const caixa = paginaEl(n)?.getBoundingClientRect();
      const dentro = (x: number, y: number) =>
        retangulos!.some((r) => x >= r.x && x <= r.x + r.l && y >= r.y && y <= r.y + r.a);
      if (caixa) {
        doTrecho = frases.filter((f) =>
          [...f.getClientRects()].some((r) =>
            dentro(
              (r.left + r.width / 2 - caixa.left) / caixa.width,
              (r.top + r.height / 2 - caixa.top) / caixa.height,
            ),
          ),
        );
      }
    }
    await voz.ouvirTrecho(doTrecho);
  }

  /**
   * Ctrl+D: a barra da seleção, com o foco nela; sem seleção, a da frase atual. Com a voz
   * lendo, a frase lida vira a seleção: a voz pausa enquanto a barra está aberta (senão a página
   * vira no meio da escolha e a barra fecha) e continua quando ela fecha.
   */
  async function destacarSelecao() {
    // A frase lida está só realçada: vira a seleção, para a barra abrir sobre ela.
    const lida = await voz.pausarParaDestacar();
    if (lida) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(lida);
    }
    if (!verSelecao(true)) await iniciarModoFrase(pagina, "inicio");
    // Nada para destacar (a barra não abriu): a voz continua na hora.
    if (!destaques.barra) voz.retomarDepoisDaBarra();
  }

  /** A camada de texto da página `n`, esperando o pdf.js terminar de montá-la. */
  function camadaDeTexto(n: number): Promise<Element | null> {
    return camadaDe(visor, () => paginaEl(n), n);
  }

  /** O texto da página atual em parágrafos, para o leitor de tela (`.texto-acessivel`). */
  let textoAcessivel = $state<{ pagina: number; paragrafos: string[] } | null>(null);

  async function atualizarTextoAcessivel(n: number) {
    const camada = await camadaDeTexto(n);
    // Uma página mais nova pode ter chegado durante a espera.
    if (n !== pagina) return;
    textoAcessivel = { pagina: n, paragrafos: camada ? paragrafosDaCamada(camada) : [] };
  }

  /** As frases da página `n` (vazio se ela não tiver texto, ex.: um PDF escaneado). */
  async function frasesDaPagina(n: number): Promise<Range[]> {
    const camada = await camadaDeTexto(n);
    if (!camada) return [];
    const frases = frasesPorCamada.get(camada) ?? frasesDaCamada(camada, null);
    frasesPorCamada.set(camada, frases);
    return frases;
  }

  /** Entra no modo frase na página `n`, na primeira frase dela (ou na última, vindo de trás). */
  async function iniciarModoFrase(n: number, onde: "inicio" | "fim") {
    const frases = await frasesDaPagina(n);
    if (!frases.length) {
      anuncio =
        n === pagina
          ? "Não há texto selecionável nesta página para destacar."
          : "Não há texto na página seguinte.";
      return;
    }
    // Com a uma ideia por vez, a partir do bloco em evidência (a frase que contém o primeiro
    // pedaço dele; as frases estão na ordem de leitura, não na do arquivo).
    const primeiro = ideia?.pagina === n ? (await ideiasDaPagina(n))[ideia.atual]?.[0] : undefined;
    const naIdeia = primeiro ? frases.findIndex((f) => f.intersectsNode(primeiro)) : -1;
    const i = naIdeia >= 0 ? naIdeia : onde === "inicio" ? 0 : frases.length - 1;
    modoFrase = { pagina: n, frases, de: i, ate: i };
    mostrarFrases();
  }

  /** Seleciona o trecho do modo frase e abre a barra sobre ele (com o foco). */
  function mostrarFrases() {
    if (!modoFrase) return;
    const trecho = unir(modoFrase.frases, modoFrase.de, modoFrase.ate);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(trecho);
    verSelecao(true);
    anuncio = `Frase: ${resumo(textoDoTrecho(trecho), 300)}`;
  }

  /** Alt+↑/↓ (outra frase; nas pontas, a página vizinha) e Alt+Shift+↑/↓ (trecho na página). */
  async function mudarTrecho(mudanca: MudancaDeTrecho) {
    if (!modoFrase) return;
    const { pagina: n, frases, de, ate } = modoFrase;
    const ultima = frases.length - 1;
    if (mudanca === "proxima" && ate === ultima) {
      if (n >= total) {
        anuncio = "Fim do documento.";
        return;
      }
      irPara(n + 1);
      await iniciarModoFrase(n + 1, "inicio");
      return;
    }
    if (mudanca === "anterior" && de === 0) {
      if (n <= 1) {
        anuncio = "Início do documento.";
        return;
      }
      irPara(n - 1);
      await iniciarModoFrase(n - 1, "fim");
      return;
    }
    const novo = trechoSeguinte(frases.length, de, ate, mudanca);
    if (!novo) {
      anuncio = mudanca === "estender" ? "Fim da página." : "Só uma frase.";
      return;
    }
    modoFrase = { ...modoFrase, de: novo[0], ate: novo[1] };
    mostrarFrases();
  }

  /** Soltar o ponteiro: há seleção? (barra). Senão, clicou num destaque? (barra dele). */
  function aoSoltar(e: PointerEvent) {
    setTimeout(() => {
      if (verSelecao(false)) return;
      const el = (e.target as Element | null)?.closest<HTMLElement>(".page");
      if (!el) return;
      const caixa = el.getBoundingClientRect();
      const x = (e.clientX - caixa.left) / caixa.width;
      const y = (e.clientY - caixa.top) / caixa.height;
      const n = Number(el.dataset.pageNumber);
      for (const d of destaques.lista) {
        const local = lerLocalPdf(d.local);
        if (local?.pagina === n && acertou(local.retangulos, x, y)) {
          destaques.mostrarDestaque(d, posicaoDaBarra(naJanela(local.retangulos[0]!, caixa)));
          return;
        }
      }
      void escolherIdeiaEm(n, x, y);
    });
  }

  /**
   * Um link da página para fora do documento (M35c): só com confirmação, no navegador. Os links
   * internos ("#…": sumário impresso, referências) são do pdf.js, que vai ao destino.
   */
  function aoClicarEmLink(e: MouseEvent) {
    const a = e.target instanceof Element ? e.target.closest(".annotationLayer a[href]") : null;
    const href = a?.getAttribute("href") ?? "";
    if (!href || href.startsWith("#")) return;
    e.preventDefault();
    e.stopPropagation();
    pedirParaAbrir(href);
  }

  function aoApontar(e: PointerEvent) {
    if (!(e.target instanceof Element && e.target.closest(".barra-destaque"))) destaques.esconder();
  }

  async function irParaDestaque(destaque: Destaque) {
    const local = lerLocalPdf(destaque.local);
    if (!local) return;
    saltarPara(local.pagina);
    conteiner.focus({ preventScroll: true });
  }

  async function mostrarDestaques() {
    await moldura.mostrarPainel("indice");
    abas?.mostrar("destaques");
  }

  /** Apagado pela lista, o botão some com o item: o foco volta para a aba. */
  async function apagarDaLista(destaque: Destaque) {
    await destaques.apagar(destaque);
    await tick();
    if (document.activeElement === document.body) document.getElementById("aba-destaques")?.focus();
  }

  // Duas páginas lado a lado (M25c): o lado novo lê e destaca (LadoPdf); o resto (voz, meta,
  // sessão, progresso, busca, uma ideia por vez) é só deste lado. Páginas de PDF são fixas:
  // abrir na mesma página dá a mesma página.
  let documentoPdf = $state.raw<PDFDocumentProxy>();
  let idiomaDoPdf: string | null = null;
  let ladoInicio = $state<number | null>(null);
  let lado = $state<LadoPdf>();
  let paginaLado = $state(0);
  let zoomLado = $state(1);
  /** O zoom do principal quando o lado abriu: os dois com o mesmo tamanho de página. */
  let escalaLado = $state("page-fit");

  /** Abre o lado na página `n` ou, se já aberto, leva-o até ela. */
  async function abrirAoLado(n: number) {
    if (lado) {
      await lado.ir(n);
      lado.focar();
      return;
    }
    escalaLado = String(visor?.currentScaleValue ?? "page-fit");
    ladoInicio = n;
    anuncio = `Página ${n} aberta ao lado. F6 alterna entre os lados.`;
  }

  function fecharLado() {
    if (ladoInicio === null) return;
    ladoInicio = null;
    anuncio = "Lado fechado.";
    conteiner.focus({ preventScroll: true });
  }

  /** O botão e o Ctrl+Shift+L: abre o lado na página em que o documento está, ou o fecha. */
  function alternarAbertura() {
    if (ladoInicio !== null) fecharLado();
    else void abrirAoLado(pagina);
  }

  /** F6: o foco vai ao outro lado. */
  function alternarLado() {
    if (!lado) return;
    // Para o leitor de tela: em qual lado o foco ficou (M26a).
    if (lado.contem(document.activeElement)) {
      conteiner.focus({ preventScroll: true });
      anuncio = `Documento principal, página ${pagina}.`;
    } else {
      lado.focar();
      anuncio = `Ao lado, página ${paginaLado}.`;
    }
  }

  function aoTeclar(e: KeyboardEvent) {
    // Com um diálogo aberto (ex.: atalhos), as teclas são dele.
    if (e.target instanceof Element && e.target.closest("dialog")) return;
    // Já tratada (ex.: o lado virou a própria página).
    if (e.defaultPrevented) return;
    if (ehVoltar(e) && !(e.target instanceof HTMLInputElement)) {
      // Sempre: na webview, Alt+← sozinho voltaria na navegação da página.
      e.preventDefault();
      voltarAoPonto();
      return;
    }
    if (e.key === "F6" && ladoInicio !== null && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      alternarLado();
      return;
    }
    if (!visor) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "d") {
      e.preventDefault();
      destacarSelecao();
      return;
    }
    if (ctrl && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") {
      e.preventDefault();
      void marcadores.alternar();
      return;
    }
    if (e.key === "Escape" && destaques.barra) {
      e.preventDefault();
      destaques.fecharBarra();
      return;
    }
    // Sem Shift: Ctrl+Shift+F é o modo foco (da moldura).
    if (ctrl && !e.shiftKey && e.key.toLowerCase() === "f") {
      e.preventDefault();
      void busca?.abrir();
      return;
    }
    if (ctrl && (e.key === "+" || e.key === "=")) {
      e.preventDefault();
      visor.increaseScale();
      return;
    }
    if (ctrl && e.key === "-") {
      e.preventDefault();
      visor.decreaseScale();
      return;
    }
    if (ctrl && e.key === "0") {
      e.preventDefault();
      visor.currentScaleValue = "page-width";
      return;
    }
    // Setas trocam de página, exceto quando o foco está num campo de texto.
    const emCampo = e.target instanceof HTMLInputElement;
    if (emCampo || ctrl || e.altKey) return;
    if (umaIdeia && !e.shiftKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      destaques.esconder();
      void andarIdeia(e.key === "ArrowDown" ? "frente" : "tras");
      return;
    }
    // As setas viram a página e não rolam: no modo página a página, o pdf.js deixa uma sobra
    // de alguns pixels, e rolá-la deslocava a página. Com a página inteira na tela, ↑ e ↓
    // também viram; com zoom maior, rolam a página (o que não cabe).
    const inteira = preferencias.modoPdf === "paginas" && visor.currentScaleValue === "page-fit";
    const voltar = e.key === "ArrowLeft" || (inteira && e.key === "ArrowUp");
    const avancar = e.key === "ArrowRight" || (inteira && e.key === "ArrowDown");
    if (!voltar && !avancar) return;
    e.preventDefault();
    // Virar a página à mão encerra a barra (e o modo frase).
    destaques.esconder();
    irPara(voltar ? pagina - 1 : pagina + 1);
  }
</script>

{#snippet cartoesFixados()}
  {#each destaques.fixados as d (d.id)}
    <CartaoFixado
      destaque={d}
      onIr={() => void irParaDestaque(d)}
      onNota={() => destaques.editarNota(d)}
      onDesafixar={() => destaques.desafixar(d)}
      onAbrirAoLado={() => {
        const p = lerLocalPdf(d.local)?.pagina;
        if (p) void abrirAoLado(p);
      }}
    />
  {/each}
{/snippet}

{#snippet ladoNovo()}
  {#if ladoInicio !== null && documentoPdf}
    <LadoPdf
      bind:this={lado}
      bind:pagina={paginaLado}
      bind:zoom={zoomLado}
      documento={documentoPdf}
      inicio={ladoInicio}
      escala={escalaLado}
      {invertida}
      camada={!!estiloPagina.camada}
      papel={estiloPagina.papel}
      marcaOpacidade={marcaTexto.opacidade}
      marcaMistura={marcaTexto.mistura}
      {destaques}
      {capituloDa}
    />
  {/if}
{/snippet}

{#snippet controlesLado()}
  <ControlesLado onFechar={fecharLado}>
    <BarraPdf
      pagina={paginaLado}
      {total}
      zoom={zoomLado}
      onIrPara={(n) => void lado?.ir(n)}
      onZoomMenos={() => lado?.zoomMenos()}
      onZoomMais={() => lado?.zoomMais()}
      onAjustarLargura={() => lado?.ajustarLargura()}
      {secaoDaPagina}
      rotuloPosicao="Posição no livro, deste lado"
    />
  </ControlesLado>
{/snippet}

<MolduraLeitor
  bind:this={moldura}
  bind:modoFoco
  bind:umaIdeia
  escOcupado={!!destaques.barra}
  {meta}
  {saidaDoFoco}
  marcada={!!marcadores.daPagina}
  onMarcar={() => void marcadores.alternar()}
  {continuacao}
  onContinuar={() => void piscarOndeParou()}
  estimativa={estimativa ? textoDoRodape(estimativa, "pdf") : undefined}
  fixado={destaques.fixados.length ? cartoesFixados : undefined}
  lado={ladoInicio !== null ? ladoNovo : undefined}
  rodapeLado={controlesLado}
  onAlternarLado={alternarAbertura}
  {titulo}
  {anuncio}
  progresso={total ? pagina / total : 0}
  voz={voz.estado}
  {onFechar}
>
  {#snippet acoes()}
    <Busca bind:this={busca} resultado={resultadoBusca} onBuscar={buscar} />
  {/snippet}

  {#snippet indice()}
    <AbasIndice
      bind:this={abas}
      bind:aba={abaIndice}
      quantidade={destaques.lista.length}
      marcadores={marcadores.lista.length}
    >
      {#snippet conteudoMarcadores()}
        <ListaMarcadores
          marcadores={marcadores.lista}
          formato="pdf"
          atual={marcadores.daPagina}
          onIr={(m) => void marcadores.ir(m)}
          onApagar={(m) => void marcadores.apagar(m)}
        />
      {/snippet}
      {#snippet conteudoIndice()}
        {#if itensIndice.length}
          <Indice itens={itensIndice} atual={hrefAtual} onNavegar={irParaSecao} />
        {:else}
          <p>Este PDF não tem sumário.</p>
        {/if}
      {/snippet}
      {#snippet conteudoDestaques()}
        <ListaDestaques
          destaques={destaques.lista}
          onIr={irParaDestaque}
          onNota={(d) => destaques.editarNota(d)}
          onApagar={apagarDaLista}
          onMotivo={(d, m) => destaques.definirMotivo(d, m)}
          onExportar={(m) => destaques.exportar(m)}
          fixados={destaques.fixados}
          onFixar={(d) => destaques.alternarFixado(d)}
        />
      {/snippet}
    </AbasIndice>
  {/snippet}

  {#snippet aparencia()}
    <AbasAparencia prefixo="aparencia-pdf">
      {#snippet leitura()}
        <PainelPagina
          {preferencias}
          onMudar={atualizarPreferencias}
          formato="pdf"
          interface={temaEfetivo()}
        />
        <!-- O texto não muda no PDF (layout fixo): só a dica do zoom. -->
        <p class="nota">Para ler maior, use o zoom (Ctrl + ou Ctrl −).</p>
      {/snippet}
      {#snippet voz()}
        <PainelVoz {preferencias} onMudar={atualizarPreferencias} />
      {/snippet}
      {#snippet aparenciaDoApp()}
        <PainelTema
          {preferencias}
          onMudar={atualizarPreferencias}
          temaDoSistema={resolverTema("sistema", sistema)}
        />
      {/snippet}
    </AbasAparencia>
  {/snippet}

  {#snippet rodape()}
    <!-- Com o lado aberto, o rodapé dos dois fica igual: "Ler em voz alta" sai (continua na
         paleta); lendo ou pausada, os controles da voz ficam. -->
    {#if ladoInicio === null || voz.estado !== "parado"}
      <ControlesVoz
        estado={voz.estado}
        onLer={() => void voz.ler()}
        onPausarOuRetomar={() => void voz.pausarOuRetomar()}
        onParar={() => void voz.parar()}
      />
    {/if}
    <BarraPdf
      {pagina}
      {total}
      {zoom}
      onIrPara={saltarPara}
      onZoomMenos={() => visor?.decreaseScale()}
      onZoomMais={() => visor?.increaseScale()}
      onAjustarLargura={() => visor && (visor.currentScaleValue = "page-width")}
      {secaoDaPagina}
    />
  {/snippet}

  <PedirSenha
    aberto={pedidoSenha !== null}
    erradas={pedidoSenha?.erradas ?? 0}
    onConfirmar={(senha) => pedidoSenha?.atualizar(senha)}
    onCancelar={cancelarSenha}
  />
  {#if erro}
    <p role="alert">{erro}</p>
  {:else if !pronto}
    <Carregando texto="Abrindo o PDF…" />
  {/if}
  <!-- O PDFViewer exige um contêiner com position: absolute e um filho .pdfViewer.
       Região rolável focável (tabindex) para rolar pelo teclado. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex: o WCAG exige que áreas roláveis
       sejam alcançáveis pelo teclado (regra scrollable-region-focusable do axe). -->
  <div
    class="conteiner paginas-pdf"
    class:camada={!!estiloPagina.camada}
    class:invertida
    style:--papel-pdf={estiloPagina.papel}
    style:--marca-opacidade={marcaTexto.opacidade}
    style:--marca-mistura={marcaTexto.mistura}
    style:--veu-ideia={estiloPagina.camada ? "#ffffff" : estiloPagina.papel}
    style:--veu-opacidade={1 - OPACIDADE_FORA}
    bind:this={conteiner}
    onpointerup={aoSoltar}
    tabindex="0"
    role="document"
    aria-label={titulo}
  >
    <!-- O leitor de tela não consegue percorrer a camada de texto do pdf.js (pedaços posicionados um a um):
         lê o texto da página em parágrafos, na ordem de leitura, logo abaixo, fora da tela. -->
    <div class="pdfViewer" aria-hidden="true"></div>
    <div class="texto-acessivel">
      {#if textoAcessivel}
        <h2>Página {textoAcessivel.pagina} de {total}</h2>
        {#each textoAcessivel.paragrafos as paragrafo, i (i)}
          <p>{paragrafo}</p>
        {/each}
        <!-- Também evita que o bloco termine na âncora do {#each} (ver docs/leitor-de-tela.md). -->
        <p>
          {textoAcessivel.paragrafos.length ? "Fim da página." : "Esta página não tem texto."}
          {textoAcessivel.pagina < total ? "Page Down vai para a seguinte." : "Fim do documento."}
        </p>
      {/if}
    </div>
  </div>
  <DestaquesDoLeitor
    controle={destaques}
    onOuvir={voz.possivel ? () => void ouvirDaqui() : undefined}
    onTrecho={(m) => (lado?.temModoFrase() ? void lado.mudarTrecho(m) : void mudarTrecho(m))}
  />
</MolduraLeitor>

<style>
  .conteiner {
    position: absolute;
    inset: 0;
    overflow: auto;
    background: var(--app);
  }

  /* Uma ideia por vez (M19): um véu da cor do papel sobre a página, com um furo no bloco
     atual (a sombra do furo é o véu). O furo tem o tamanho da página e vai ao bloco por
     translate + scale, então trocar de bloco é só transform. Em creme e sépia, o véu é branco:
     a camada multiply da página (o ::after, por cima) o tinge como ao papel. */
  .conteiner :global(.camada-ideia) {
    position: absolute;
    inset: 0;
    overflow: clip;
    pointer-events: none;
    opacity: var(--veu-opacidade);
    transition: opacity var(--duracao-media) var(--curva);
    /* Camadas próprias de antemão (o véu e o furo): criadas só quando a transição começa, o
       WebKitGTK com o renderizador DMABUF as mostrava vazias por 2 ou 3 quadros. */
    will-change: opacity;
  }

  .conteiner :global(.camada-ideia.escondida),
  .conteiner :global(.camada-ideia.sem-bloco) {
    opacity: 0;
  }

  /* As outras páginas: esmaecidas por inteiro. */
  .conteiner :global(.camada-ideia.sem-furo) {
    background: var(--veu-ideia);
  }

  .conteiner :global(.camada-ideia.sem-furo > div) {
    display: none;
  }

  .conteiner :global(.camada-ideia > div) {
    position: absolute;
    inset: 0;
    transform-origin: 0 0;
    box-shadow: 0 0 0 200000px var(--veu-ideia);
    transition: transform var(--duracao-media) var(--curva);
    will-change: transform;
  }

  .nota {
    color: var(--suave);
    font-size: 0.875rem;
  }

  /* Fora da tela, mas com largura de texto: o leitor de tela anda por linhas de verdade. */
  .texto-acessivel {
    position: absolute;
    top: 0;
    left: -200vw;
    width: 40rem;
  }
</style>
