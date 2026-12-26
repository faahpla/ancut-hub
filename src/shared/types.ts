/**
 * Contrato de dados entre renderer, main e o sidecar Python.
 *
 * Só tipos — nada de valor de runtime aqui (isso fica em ./channels.ts, que
 * o preload importa). Os nomes dos campos espelham o que o Python já usa,
 * pra tradução ser 1:1 e não virar uma camada de adaptação escondida.
 */

import type { StageId } from './channels'

/** Presets de reconhecimento (iguais aos PRESETS de app/ui/analyze_tab.py). */
export type PresetKey = 'strict' | 'auto' | 'loose'

export interface MatchParams {
  threshold: number
  margin: number
  minShots: number
  padding: number
  credit: number
}

/**
 * O que este arquivo É dentro do anime.
 *
 * Não é enfeite de exibição: entra na IDENTIDADE do episódio. A abertura da
 * 2ª temporada não é o episódio 1 dela, e sem esta distinção as duas
 * dividiam a mesma vaga no banco — uma apagava as cenas da outra.
 */
/** '' = episódio, OP/ED = abertura e encerramento, MOVIE = filme (que não tem
 *  temporada nem episódio, e entra como S01E01). Faz parte da IDENTIDADE do
 *  episódio no banco. */
/**
 * '' episódio, OP abertura, ED encerramento, MOVIE filme, BROLL vídeo avulso
 * (trailer, gameplay, teaser) baixado por link ou solto como material de edição.
 */
export type EpisodeKind = '' | 'OP' | 'ED' | 'MOVIE' | 'BROLL'

export interface AnalysisRequest {
  videoPath: string
  anime: string
  season: number
  episode: number
  kind: EpisodeKind
  outputDir: string
  /**
   * Subpasta do anime dentro de `outputDir`. Vazio = o motor decide
   * (memória de pastas → nome digitado). Existe pra o usuário poder mandar
   * um episódio pra uma pasta que ele já tem, mesmo escrevendo o nome de
   * outro jeito.
   */
  outputFolder: string
  /** Segundos de OP/ED a ignorar. */
  skipHeadSeconds: number
  skipTailSeconds: number
  params: MatchParams
  /** Manda os shots duvidosos pra IA desempatar. */
  aiReview: boolean
  /** Modo Descoberta: agrupa rostos e o usuário batiza. */
  discovery: boolean
  /**
   * Só picar o episódio em cenas: sem internet e sem identificação.
   * Serve pra quando as fontes estão fora do ar (o corte nunca dependeu
   * delas) ou pra quem só quer as cenas pra escolher a olho. Nada é
   * perdido: analisar depois começa do corte já pronto.
   */
  cutOnly: boolean
  /** Reanálise: somar por cima em vez de substituir. */
  mergePrevious: boolean
  /** Pular os capítulos marcados no arquivo. Quem preenche é o main, pelo
   *  que está nas configurações — vale igual pra análise, fila e
   *  identificação. */
  skipChapters?: boolean
  skipCreditShots: boolean
  useDanbooru: boolean
  /** Que par de modelos olha o rosto. Ver `MediaKind`. */
  mediaKind: MediaKind
  renderExportMode: RenderExportMode
  /**
   * A pessoa mandou gravar por cima de um episódio que já existe e veio de
   * outro vídeo. Sem isto o motor para e avisa (`episode-exists`).
   */
  replaceExisting?: boolean
  /** B-roll: o título do vídeo (vira o nome da pasta) e o link de onde veio.
   *  Com `kind: 'BROLL'` e `episode: 0`, o motor escolhe o número livre. */
  titulo?: string
  origem?: string
  /**
   * Veio do formulário de Novo corte. Só aí a pasta e o episódio viram o
   * padrão da próxima vez: identificar pela Biblioteca e a fila mandam a
   * pasta de ONDE o episódio está, e gravar isso como padrão trocava a pasta
   * de animes pela de filmes (e vice-versa).
   */
  doFormulario?: boolean
}

/**
 * Anime ou live action.
 *
 * Não é preferência de apresentação: decide QUEM reconhece. Em anime, o YOLO
 * da deepghs + CLIP; em live action, SCRFD + ArcFace — que responde "é a mesma
 * pessoa?" com margem de 0,33 onde o CLIP em anime trabalha com 0,077. E é o
 * que decide a fonte do elenco: AniList ou TMDB.
 */
export type MediaKind = 'anime' | 'live'

/**
 * Formato de saída dos clipes.
 *
 * Os dois níveis são separados de propósito, pra dar pra medir um sem o outro:
 *
 *   off     como sempre foi
 *   compat  8 bits + 23,976 CFR. H.264 High 10 não é decodificado por
 *           WebCodecs nem pelo NVDEC da maioria das placas, então clipe
 *           10-bit cai em decode por software no pipeline de render.
 *           Medido: custo de tamanho ~0% na GPU.
 *   intra   compat + todo frame é keyframe (seek quadro a quadro barato).
 *           Medido: 1,82x o tamanho.
 */
export type RenderExportMode = 'off' | 'compat' | 'intra'

// ---------------------------------------------------------------- eventos

/**
 * Progresso de uma etapa. `fraction` é 0..1, ou -1 quando indeterminado
 * (o Python usa essa convenção; mantida de propósito).
 */
export interface StageProgressEvent {
  type: 'stage'
  stage: StageId
  fraction: number
  message: string
  /** Segundos decorridos desde o início do run, medidos no Python. */
  elapsed: number
}

/** Linha de log solta (vai pro painel de detalhes, não pro status). */
export interface LogEvent {
  type: 'log'
  level: 'info' | 'warn' | 'error'
  message: string
}

/**
 * Telemetria por etapa, emitida no fim do run — é o que responde
 * "por que a análise demora tanto". Vem do StageTimer do Python, que já
 * grava o mesmo conteúdo em timings.json na pasta do episódio.
 */
export interface TimingsEvent {
  type: 'timings'
  totalSeconds: number
  /** stageId → segundos gastos. */
  stages: Partial<Record<StageId, number>>
}

export interface AnalysisResult {
  episodeRoot: string
  totalShots: number
  totalCharacters: number
  identifiedCharacters: string[]
  /** Aviso quando quase ninguém tinha referência utilizável. */
  lowRefsWarning?: string
  refsDir?: string
  /** Identifica o episódio recém-analisado pra abrir o resultado sozinho. */
  episodeId: number
  animeTitle: string
  season: number
  episode: number
  kind: EpisodeKind
}

export interface DoneEvent {
  type: 'done'
  result: AnalysisResult
}

export interface FailedEvent {
  type: 'failed'
  message: string
  /** Traceback completo, pro "mostrar detalhes". */
  detail?: string
}

export interface CancelledEvent {
  type: 'cancelled'
}

/**
 * Pedidos interativos: o pipeline para e espera uma decisão da interface.
 * No Qt eram QMessageBox no meio do worker; aqui viram evento + resposta.
 */
export interface NeedsInputEvent {
  type: 'needs-input'
  /** Correlaciona a resposta com o pedido. */
  requestId: string
  kind: 'refs-missing' | 'anime-not-found' | 'discovery-groups' | 'episode-exists'
  message: string
  payload?: unknown
}

/** Um "personagem sem nome" achado pelo agrupamento de rostos. */
export interface DiscoveryGroup {
  key: number
  faces: number
  shots: number
  /** Recortes que virariam referência, relativos ao episodeRoot. O índice
   *  aqui é o mesmo que vai em `removed` no commit. */
  crops: string[]
  /** Palpite quando o anime já é conhecido ("parece a Eris"). */
  suggestedName: string
  suggestedSim: number
  /** Figurante: aparece em menos cenas que o piso de relevância (ou, desde o
   *  motor 0.16.0, o grupo é mais nuca e cabelo do que rosto). Fica fora da
   *  lista principal do batismo. Motor anterior à 0.11.4 não manda. */
  minor?: boolean
  /**
   * Reconhecido com folga como alguém batizado em outro episódio: o nome
   * vem preenchido e o grupo vai pra seção "reconhecidos". Sem isto (false),
   * `suggestedName` é só a dica "parece X" e o campo começa vazio. Motor
   * anterior à 0.16.0 não manda — aí vale o comportamento antigo, que
   * preenchia toda sugestão.
   */
  known?: boolean
  /** Até 3 palpites, do mais parecido pro menos. A foto vem em `cast`.
   *  Motor anterior à 0.17.0 não manda. */
  candidates?: { name: string; sim: number }[]
}

/** Um personagem do elenco com a foto pra comparar (relativa ao episodeRoot;
 *  vazia quando não há nenhuma). */
export interface CastMember {
  name: string
  photo: string
}

export interface DiscoveryReadyEvent {
  type: 'discovery-ready'
  episodeRoot: string
  animeTitle: string
  season: number
  episode: number
  totalFaces: number
  /** True quando o anime resolveu online — aí o elenco oficial vira sugestão. */
  online: boolean
  roster: string[]
  /** O elenco com foto. Motor anterior à 0.17.0 não manda — aí a tela volta
   *  a ser só o autocompletar de nomes. */
  cast?: CastMember[]
  groups: DiscoveryGroup[]
}

export type AnalysisEvent =
  | StageProgressEvent
  | LogEvent
  | TimingsEvent
  | DoneEvent
  | FailedEvent
  | CancelledEvent
  | NeedsInputEvent
  | DiscoveryReadyEvent

// ------------------------------------------------------------- resultados

export interface RecentEpisode {
  episodeId: number
  animeTitle: string
  season: number
  episode: number
  kind: EpisodeKind
  episodeRoot: string
  shotCount: number
  processedAt: string | null
  /** Keyframe que representa o episódio, relativo a `episodeRoot` (a capa). */
  cover?: string
  /** A capa já como URL `media://` (o main monta e libera a pasta). */
  coverUrl?: string
  /** Cenas com pelo menos um personagem marcado. */
  tagged?: number
  /** B-roll: nome do vídeo e o link de onde ele veio. */
  titulo?: string
  origem?: string
}

/** Episódio do histórico cuja pasta não está mais no disco: qual é e onde estava. */
export interface EpisodioSemPasta {
  episodeId: number
  animeTitle: string
  season: number
  episode: number
  kind: EpisodeKind
  titulo: string
  episodeRoot: string
  /** O HD dele está desligado: não foi apagado. Motor 0.26.1+. */
  desligado?: boolean
}

/** O que saiu da lista. `voltaram`: a pasta existe de novo. */
export interface SumidosTirados {
  tirados: number
  voltaram: number
  desligados: number
}

/** O histórico: os que abrem, e os que sumiram do disco. */
export interface HistoricoDeEpisodios {
  episodes: RecentEpisode[]
  missingFolders: number
  /** Vazio com motor antigo (até 0.24.2): aí só existe a contagem. */
  semPasta: EpisodioSemPasta[]
  /** Pastas que são o mesmo anime (pelo pacote importado). Motor 0.24.5+. */
  parecidos?: string[][]
}

/**
 * O que aconteceria (ou aconteceu) ao juntar duas pastas de anime.
 *
 * `conflitos` são episódios com o mesmo nome dos dois lados — dois S01E01
 * diferentes. Enquanto houver um, `pode` é false e nada é movido: escolher
 * qual sobrevive não é decisão do programa.
 */
export interface AnimeMergePlan {
  origem: string
  destino: string
  /** Pastas de episódio que vão (ou foram) movidas. */
  mover: string[]
  conflitos: string[]
  /** Linhas do histórico que serão reapontadas. */
  linhas: number
  erro: string
  pode: boolean
  aplicado: boolean
  /** Apelidos e franquias que passaram a apontar pro destino. */
  repontadas: number
}

/**
 * O que aconteceria (ou aconteceu) ao mudar a temporada de episódios.
 *
 * A temporada não é só rótulo: ela forma o nome da pasta (`S04E17`), então
 * mudá-la renomeia a pasta no disco. `conflitos` são destinos já ocupados —
 * e enquanto houver um, nada é renomeado.
 */
export interface SeasonPlan {
  mudancas: {
    episodeId: number
    de: string
    para: string
    deTemporada: number
    paraTemporada: number
    episodio: number
    kind: EpisodeKind
  }[]
  conflitos: string[]
  erro: string
  pode: boolean
  aplicado: boolean
}

/**
 * Mudar o TIPO e o número de vários episódios, e juntá-los numa pasta só.
 *
 * O caso que trouxe isto: aberturas analisadas sem marcar "Abertura" viram
 * um anime cada, todas com um S01E01 — e juntar uma por uma dá conflito,
 * porque todas têm o mesmo nome. Aqui cada uma ganha o seu número.
 */
export interface ReclassifyRequest {
  /** Pasta de anime que recebe tudo. Vazio = cada um fica onde está. */
  destino: string
  season: number
  itens: { episodeId: number; kind: EpisodeKind; numero: number }[]
}

export interface ReclassifyPlan {
  destino: string
  mudancas: {
    episodeId: number
    /** "pasta do anime/pasta do episódio", antes e depois. */
    de: string
    para: string
    season: number
    episode: number
    kind: EpisodeKind
  }[]
  conflitos: string[]
  erro: string
  pode: boolean
  aplicado: boolean
}

/**
 * O que seria (ou foi) apagado ao excluir um episódio.
 *
 * `insideOutput` é a trava: só pasta DENTRO da saída configurada pode ir pra
 * lixeira. Linha com caminho estranho — banco antigo, saída trocada — não
 * autoriza o app a mandar pasta nenhuma embora.
 */
export interface EpisodeDeletePlan {
  episodeId: number
  root: string
  rootExists: boolean
  insideOutput: boolean
  shots: number
  bytes: number
  erro: string
  aplicado: boolean
  /** Só no apply: a pasta foi de fato removida do disco? */
  folderDeleted?: boolean
  /** Outros episódios do histórico que usam a MESMA pasta. Com algum, a
   *  pasta fica (é deles também) e só esta entrada sai. */
  sharedWith?: number
  /** O vídeo original ainda está no disco? Ausente com motor antigo. */
  sourceExists?: boolean
}

/**
 * Liberar espaço: um episódio que ainda tem o vídeo original no disco.
 *
 * Só `pronto` pode sair — `so-cortado` ainda não tem personagem nenhum,
 * `falta-corte` tem clipe sumido (o original é a única cópia), e `preso`
 * mora junto dos cortes ou serve a outro episódio que não terminou.
 */
export interface EspacoItem {
  episodeId: number
  animeTitle: string
  season: number
  episode: number
  kind: EpisodeKind
  titulo: string
  episodeRoot: string
  /** O vídeo original. */
  source: string
  bytes: number
  shots: number
  tagged: number
  /** `trocado`: os clipes da pasta são de outro corte (motor 0.25). */
  estado: 'pronto' | 'so-cortado' | 'falta-corte' | 'trocado' | 'preso'
}

export interface EspacoLevantado {
  itens: EspacoItem[]
  /** Os discos onde estão os vídeos, e quanto sobra em cada um. */
  discos: { nome: string; livre: number; total: number }[]
}

export interface EspacoLiberado {
  /** Nada foi feito, e por quê. */
  erro?: string
  apagados: number
  bytes: number
  /** Os que ficaram, com o motivo. */
  falhas: { episodeId: number; arquivo: string; motivo: string }[]
}

export interface EspacoEvento {
  feitos: number
  total: number
}

/**
 * Conferir acervo: um episódio cujos clipes não são os que o histórico diz.
 *
 * `acao` é o conserto que cabe, conforme o que sobrou no disco:
 * - `recortar`: o vídeo original existe, a fila corta de novo;
 * - `renumerar`: idem, no número que o nome do arquivo diz (`certo`);
 * - `sobra`: o número certo já existe, este pode ser apagado;
 * - `acertar-tempos`: sem o original, o histórico é que se ajusta aos clipes;
 * - `nada`: clipe que não abre e não tem de onde refazer.
 */
export interface AcervoItem {
  episodeId: number
  animeTitle: string
  season: number
  episode: number
  kind: EpisodeKind
  titulo: string
  episodeRoot: string
  source: string
  sourceExists: boolean
  shots: number
  tagged: number
  trocados: number
  estragados: number
  acao: 'recortar' | 'renumerar' | 'sobra' | 'acertar-tempos' | 'nada'
  certo: { season: number; episode: number } | null
}

export interface AcervoAcertado {
  ok: boolean
  message?: string
  acertadas?: number
  novas?: number
}

/**
 * Um personagem no acervo INTEIRO, já com as grafias unificadas.
 *
 * O mesmo personagem existe no banco escrito de vários jeitos — cada
 * temporada resolve o elenco por conta, e a fonte alterna o formato
 * ("Tempest, Rimuru" e "Rimuru Tempest"). `ids` traz TODAS as linhas que são
 * essa pessoa; `aliases`, as outras grafias, pra a busca por texto achar por
 * qualquer uma delas.
 */
export interface CharacterEntry {
  name: string
  ids: number[]
  aliases: string[]
  shots: number
  episodes: number
  /** Pastas de anime em que ele aparece. */
  animes: string[]
  /** Quanto ele tem em CADA anime. O total acima não serve por seção: o
   *  Ichigo está em duas pastas de Bleach, e repetir 211 nas duas mentiria
   *  nas duas. Opcional — motor anterior à 0.11.3 não manda. */
  byAnime?: { anime: string; shots: number; episodes: number }[]
  /** Keyframe (relativo à saída) pra ilustrar a linha. */
  sample: string
  /** Recorte do rosto (caminho no disco), quando o motor já fez. */
  avatar?: string
  /** O rosto como URL `media://` (o main monta). */
  avatarUrl?: string
}

export interface CharacterIndex {
  outputDir: string
  characters: CharacterEntry[]
  /** Prefixo `media://` da pasta de SAÍDA — cobre todos os episódios. */
  mediaPrefix: string
}

/** Uma cena de um personagem, com o episódio de onde ela veio. */
export interface CharacterShot {
  id: number
  idx: number
  /** Caminho relativo à pasta de saída. */
  file: string
  keyframe: string
  /** Caminho no disco — pro arrasto pro Windows e pro Explorer. */
  absolute: string
  duration: number
  confidence: number | null
  anime: string
  season: number
  episode: number
  kind: EpisodeKind
  episodeId: number
  /** Já é favorito. Favoritar é da CENA, não da pasta onde ela aparece. */
  favorite: boolean
}

/** Um personagem preso a uma cena. */
export interface ShotCharacter {
  id: number
  name: string
  confidence: number | null
}

/** Resposta da marcação manual: quem a cena tem AGORA. */
export interface TagShot {
  shotId: number
  /** Quantas cenas foram marcadas de fato (a chamada aceita várias). */
  count?: number
  /** O id que a marcação usou de verdade — o do personagem no anime da cena,
   *  que pode não ser o id que a tela mandou. */
  characterId: number
  character: string
  tagged: boolean
  characters: ShotCharacter[]
  /** Como cada cena estava antes: volta inteiro pro `tagUndo`. */
  antes?: TagAntes[]
  error?: string
}

/** [cena, personagem, marca de antes, decisão de antes]. Só o motor lê. */
export type TagAntes = [number, number, unknown, unknown]

/** As outras cenas, neste e nos outros episódios, com o mesmo rosto. */
export interface SameFace {
  /** `deAgora`: é o rosto que ela acabou de tirar, e não o de uma correção
   *  antiga do mesmo personagem. */
  shots: (CharacterShot & { deAgora: boolean })[]
  outputDir: string
  mediaPrefix: string
}

/** Resposta de tirar um personagem inteiro de um episódio. */
export interface RemoveCharacter {
  episodeId: number
  characterId: number
  character: string
  /** Quantas cenas deixaram de ser dele. Elas continuam existindo. */
  removed: number
  error?: string
}

/** Resposta do liga/desliga do favorito: o estado NOVO. */
export interface FavToggle {
  shotId: number
  characterId: number
  favorite: boolean
}

/**
 * Um clipe favoritado, já com a procedência.
 *
 * `characterId` é o personagem que motivou o favorito — 0 quando ele foi
 * marcado na visão "Todas as cenas", sem personagem em contexto. É esse campo
 * que permite montar "Favoritos → Mushoku Tensei → Rudeus".
 */
export interface FavoriteShot {
  id: number
  characterId: number
  idx: number
  file: string
  keyframe: string
  absolute: string
  duration: number
  confidence: number | null
  season: number
  episode: number
  kind: EpisodeKind
  episodeId: number
  favoritedAt: string
}

export interface FavoriteCharacter {
  character: string
  /** As linhas de `character` que caíram neste grupo. O NOME não serve de
   *  chave — o grupo pode se chamar "Rudeus" e o índice, "Greyrat, Rudeus".
   *  Opcional porque um motor anterior à 0.11.2 não manda este campo. */
  characterIds?: number[]
  shots: FavoriteShot[]
}

export interface FavoriteAnime {
  anime: string
  total: number
  characters: FavoriteCharacter[]
}

export interface FavoritesIndex {
  outputDir: string
  animes: FavoriteAnime[]
  mediaPrefix: string
}

export interface CharacterSummary {
  id: number
  name: string
  shotCount: number
}

export interface EpisodeResults {
  episodeId: number
  animeTitle: string
  season: number
  episode: number
  kind: EpisodeKind
  /** B-roll: nome do vídeo e o link de onde veio. */
  titulo?: string
  origem?: string
  episodeRoot: string
  totalShots: number
  /** Quantas cenas ficaram sem ninguém reconhecido. Motor anterior à 0.11.5
   *  não manda — a lista some em vez de mostrar zero. */
  untaggedShots?: number
  characters: CharacterSummary[]
  /** Pasta de refs da FRANQUIA (todas as temporadas dividem a mesma). */
  refsDir?: string
  /**
   * Vídeo de onde este episódio saiu, e se ele ainda está lá.
   *
   * Serve pro "identificar personagens" depois de um Só cortar: sem o
   * original não há rosto pra reconhecer, e é melhor dizer isso antes do
   * clique do que falhar no meio.
   */
  sourceFile: string
  sourceExists: boolean
  /** Nome da pasta do anime em que o episódio JÁ mora. */
  animeFolder: string
  /**
   * Formato em que os clipes FORAM cortados.
   *
   * Reidentificar tem que mandar este, não o que está escolhido na tela: o
   * cortador recorta tudo quando o modo muda, e aí a reidentificação
   * demoraria igual a uma análise do zero.
   */
  cutExportMode: RenderExportMode
}

export interface ShotRow {
  id: number
  /** Já está nos favoritos DESTE personagem (ou de "todas as cenas"). */
  favorite?: boolean
  idx: number
  /** Caminho do clipe, relativo ao episodeRoot. */
  file: string
  /** Caminho do keyframe, relativo ao episodeRoot. */
  keyframe: string | null
  start: number
  end: number
  duration: number
  /** Null na visão de todas as cenas: confiança pertence ao par
   *  (cena, personagem), e ali uma cena pode ter vários ou nenhum. */
  confidence: number | null
  approved: number | null
  /** Só na lista "Sem personagem": quem a repescagem ACHA que é, sem
   *  certeza pra marcar sozinha. Um clique confirma. */
  sugestao?: {
    id: number
    name: string
    /** Veio só da legenda: a cena não tem rosto, e essa pessoa fala nela. */
    porFala?: boolean
  } | null
}

export interface MergeResult {
  shotId: number
  file: string
  mergedCount: number
  removed: number
  seconds: number
}

/** Uma cena achada pela busca por descrição. */
export interface SceneShot extends CharacterShot {
  /** Quanto a cena parece com a descrição (cosseno do CLIP; ~0,2-0,35). */
  relevancia?: number
  /** Nota de beleza (LAION aesthetic, ~3-8). */
  beleza?: number
  /** Busca por fala: o que é dito na cena. */
  fala?: string
}

export interface SceneSearchRequest {
  /** O que procurar, em português ou inglês. Nome de personagem filtra. */
  consulta: string
  /** Onde procurar (os episódios do anime escolhido, ou do acervo inteiro). */
  episodios: number[]
  /** "relevancia" = as mais parecidas; "beleza" = as mais bonitas; "fala" =
   *  as cenas em que alguém diz a `consulta` (pela legenda do vídeo). */
  ordem: 'relevancia' | 'beleza' | 'fala'
  limite?: number
}

/** O acervo ainda sem índice está sendo indexado: um evento por episódio. */
export interface SceneSearchProgress {
  type: 'cenas-progresso'
  feitos: number
  total: number
}

export interface SceneSearchResult {
  /** "cenas-parcial": o que os episódios já prontos deram, enquanto a legenda
   *  dos outros é lida (só na busca por fala). */
  type: 'cenas-resultado' | 'cenas-parcial'
  shots: SceneShot[]
  /** Como a descrição foi entendida (em inglês, que é o que o CLIP lê). */
  consultaEn: string
  /** Personagens que a busca citou — viraram filtro. */
  personagens: string[]
  /** Quantas cenas entraram na conta (na busca por fala, quantos episódios). */
  total: number
  /** Busca por fala: episódios sem legenda guardada nem vídeo original. */
  semLegenda?: number
  /** Busca por fala: episódios que só têm legenda em inglês. */
  soIngles?: number
  outputDir: string
  mediaPrefix?: string
}

export type SceneSearchEvent = SceneSearchProgress | SceneSearchResult

/** Repescagem: um evento por episódio terminado. */
export interface RepescarProgresso {
  type: 'repescar-progresso'
  feitos: number
  total: number
  /** Cenas marcadas até aqui, somando os episódios já feitos. */
  cenas: number
}

export interface RepescarFim {
  type: 'repescar-fim'
  episodios: number
  /** Cenas que ganharam personagem. */
  cenas: number
  /** nome → cenas que ganhou. */
  porPersonagem: Record<string, number>
  /** Motivo de não ter feito nada (sem a segunda IA, por exemplo). */
  erro?: string
}

export type RepescarEvent = RepescarProgresso | RepescarFim

/** Progresso do reforço de refs: um evento por personagem. */
export interface HarvestProgress {
  type: 'harvest-progress'
  name: string
  done: number
  /** 0 enquanto os modelos carregam (ainda não dá pra saber o total). */
  total: number
}

export interface HarvestDone {
  type: 'harvest-done'
  /** nome do personagem → quantas refs entraram. */
  added: Record<string, number>
  total: number
  characters: number
  refsDir: string | null
}

export interface HarvestFailed {
  type: 'failed'
  message: string
}

export type HarvestEvent = HarvestProgress | HarvestDone | HarvestFailed

/**
 * O que mudou na pasta do episódio desde a última vez que o app olhou.
 *
 * Apagar clipes no Explorer é curadoria: o usuário está dizendo que aquelas
 * cenas não são daquele personagem. Só que apagar é ambíguo demais em dois
 * casos, e por isso eles são tratados à parte — pasta inteira sumida vira
 * pergunta, e pasta cujos arquivos não reconhecemos fica de fora.
 */
export interface ExplorerChanges {
  type: 'explorer-changes'
  /** false = disco em estado que não dá pra ler (HD fora, pasta movida). */
  safe: boolean
  reason: string
  /** Cenas cujo clipe sumiu de shots/ — a cena inteira foi descartada. */
  missingClips: number
  /** (cena, personagem) cujo link sumiu, com a cena ainda viva. */
  unlinkedPairs: { shotIdx: number; character: string }[]
  /** Personagens cuja pasta inteira sumiu. Isto é pergunta, não decisão. */
  missingFolders: { id: number; character: string; shots: number }[]
  /** Pastas existentes cujos arquivos não batem (renomeados, copiados). */
  unreadableFolders: string[]
  /** Clipe que APARECEU numa pasta de personagem: vira marcação. `isNew` =
   *  pasta com nome que o anime não conhece (cria o personagem). */
  newPairs?: { shotIdx: number; character: string; isNew: boolean }[]
}

export interface ExplorerApplied {
  type: 'explorer-applied'
  clips: number
  pairs: number
  characters: number
  /** Cenas que ganharam personagem pelo Explorer. */
  added?: number
}

/**
 * Pasta de episódio completa no disco que o banco não conhece.
 *
 * Acontece quando o banco é recriado, quando a análise morre antes de
 * gravar, ou quando a pasta veio de outra instalação. Os clipes e o
 * `metadata` continuam lá — só a entrada do histórico sumiu.
 */
export interface OrphanEpisode {
  root: string
  anime: string
  season: number
  episode: number
  kind: EpisodeKind
  shots: number
  characters: string[]
}

/**
 * Resultado de exportar/importar um pacote de personagens: o "quem é quem"
 * de um anime (nomes, fotos de rosto, centroide) levado pra outro AnCut.
 */
export interface CastPackResult {
  animes: number
  characters: number
  /** Quantos personagens têm pelo menos uma foto. */
  withPhotos: number
  /** Os nomes que ficaram sem foto nenhuma (só servem no Modo Descoberta). */
  withoutPhotos: string[]
  photos: number
  centroids: number
  /** Nomes do mesmo personagem em formatos diferentes que viraram um. */
  merged: number
  title: string
  titles: string[]
  erro: string
  /** Só no exportar: onde o arquivo foi gravado. */
  file?: string
}

/** O que um pacote de personagens traz — mostrado antes de importar. */
export interface CastPackInfo {
  erro: string
  title: string
  titles: string[]
  /** O pacote traz ids do AniList (aí a ligação também é pelo id). */
  hasIds: boolean
  characters: number
  withPhotos: number
  photos: number
  centroids: number
  /** Um arquivo de episódio de quem exportou, pra reconhecer o anime. */
  sampleFile?: string | null
}

/** Resultado de "Atualizar biblioteca". */
export interface RelinkResult {
  /** Episódios que estavam sem pasta e foram reencontrados. */
  religados: { episodeId: number; de: string; para: string }[]
  /** Continuam sem pasta (apagados, ou fora de onde se procurou). */
  semPasta: number
  /** Onde se procurou. */
  raizes: string[]
}

export interface RestoreResult {
  type: 'restored'
  episodeId: number
  shots: number
  assignments: number
  /** Nomes citados nas cenas que não estavam no elenco gravado. */
  ignored: string[]
}

/** Onde este anime vai parar no disco, decidido antes de rodar. */
export interface AnimeFolderInfo {
  type: 'anime-folder'
  /** Nome da subpasta que vai receber o episódio. */
  folder: string
  /** true = veio de uma escolha guardada; false = é o nome digitado. */
  remembered: boolean
  /** Pastas de anime que já existem na saída. */
  existing: string[]
}

/** Retorno de "marcar como gabarito": o estado congelado do episódio. */
export interface BenchmarkCase {
  type: 'benchmark-case'
  label: string
  /** Cenas do episódio — o universo em que a nota é calculada. */
  shots: number
  /** Identificações que passam a valer como resposta certa. */
  truth: number
  /** Quantos gabaritos existem no total depois deste. */
  total: number
}

/**
 * A tira de quadros que a prévia do card percorre com o mouse.
 *
 * Uma imagem só, com `quadros` quadros do clipe em grade de `colunas` por
 * `linhas`, em ordem de leitura. Mover o mouse é trocar qual pedaço dela
 * aparece — ver `strip-service.ts` pro porquê de não ser um <video>.
 */
export interface ClipStrip {
  /** URL media:// da imagem da tira. */
  url: string
  /** Quantos quadros vieram DE FATO — pode ser menos que o pedido. */
  quadros: number
  colunas: number
  linhas: number
}

export interface DeleteResult {
  deletedCount: number
  /** Arquivos que foram parar na lixeira: clipe + keyframe. */
  files: number
  /** Pasta datada dentro do episódio onde os arquivos ficaram. */
  trashDir?: string
}

// -------------------------------------------------------------- settings

export interface AppSettings {
  outputDir: string
  /**
   * Onde vão os FILMES (Anime/Filme no topo do Novo corte). Vazio = a mesma
   * dos animes. Era uma pasta só pros dois: trocar pra cortar um filme
   * mandava o anime seguinte pra pasta de filmes, e a Biblioteca ficava com
   * dois "Black Clover" (FAAH, 11/2026).
   */
  outputDirFilme: string
  lastAnime: string
  lastSeason: number
  lastEpisode: number
  preset: PresetKey
  params: MatchParams
  skipCreditShots: boolean
  /** Pular abertura, encerramento, recapitulação e prévia marcados no
   *  arquivo. Ligado por padrão. */
  skipChapters: boolean
  useDanbooru: boolean
  mediaKind: MediaKind
  /** Chave do TMDB — o elenco de filme e série. Vazia, live action funciona
   *  só pelo Modo Descoberta. */
  tmdbApiKey: string
  renderExportMode: RenderExportMode
  navyaiApiKey: string
  navyaiModel: string
  navyaiBaseUrl: string
  geminiApiKey: string
  geminiModel: string
}

export interface AppInfo {
  version: string
  isPackaged: boolean
  /** Nome da GPU quando há CUDA; null = rodando em CPU. */
  gpuName: string | null
}

// ----------------------------------------------------------- atualização

/**
 * Um pacote baixável de uma versão. Os caminhos dentro do zip são relativos
 * à RAIZ DA INSTALAÇÃO, então extrair `ui` e `engine` na mesma pasta monta
 * uma árvore que o robocopy despeja por cima do que está instalado.
 */
export interface UpdatePackage {
  /** Nome do asset no release (a URL é montada a partir da tag). */
  file: string
  sha256: string
  size: number
}

/**
 * `manifest.json` publicado como asset do release. O app busca sempre em
 * .../releases/latest/download/manifest.json — essa URL redireciona pro
 * release mais novo sozinha, então não precisa da API (que tem limite de
 * 60 chamadas por hora sem autenticação).
 */
export interface UpdateManifest {
  version: string
  date: string
  notes: string
  packages: {
    /** A interface Electron. Sempre presente — pesa ~3 MB. */
    ui: UpdatePackage
    /**
     * O motor Python no formato antigo. Releases novas NÃO publicam mais
     * este: o updater de até a 1.29.0 aplicava sem conferir nada, e por cima
     * do motor da máquina antiga isso quebrava no numpy. Fica no tipo só pra
     * ler manifesto velho.
     */
    engine?: UpdatePackage
    /**
     * O motor Python, com o que ele espera achar instalado. Nome novo de
     * propósito: updater antigo não conhece a chave e ignora — só quem sabe
     * conferir a `base` recebe o motor pela atualização.
     */
    motor?: MotorPackage
  }
}

/** Pacote do motor: só código nosso (~45 MB), por cima das bibliotecas. */
export interface MotorPackage extends UpdatePackage {
  /** Versão do motor dentro do pacote (`app/__init__.py`). */
  versao: string
  /**
   * Impressão digital das bibliotecas (torch, numpy…) com que o pacote foi
   * construído. Só serve por cima de um motor com a MESMA impressão — ver
   * `baseDoMotor` no update-service.
   */
  base: string
  /**
   * As bibliotecas que o pacote precisa achar instaladas: os nomes
   * `*.dist-info` (com a versão) e a DLL do Python. Desde a 1.30.1 é ISTO
   * que o updater confere — basta todas estarem lá. A `base` exigia a pasta
   * idêntica, e o instalador completo rodado por cima de um app antigo deixa
   * as bibliotecas velhas sobrando ao lado das novas: o motor funcionava, e
   * o updater recusava mesmo assim (caso do Ajk).
   */
  bibliotecas?: string[]
}

export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'ready'
  /** Esperando o usuário responder ao pedido de permissão do Windows. */
  | 'applying'
  | 'error'

export interface UpdateStatus {
  phase: UpdatePhase
  currentVersion: string
  /** Preenchido de 'available' em diante. */
  manifest: UpdateManifest | null
  /** Bytes durante o download; null fora dele. */
  progress: { received: number; total: number } | null
  error: string | null
  /** Falso em desenvolvimento: só o app instalado sabe se atualizar. */
  supported: boolean
  /** O que esta atualização leva. Preenchido junto com `manifest`. */
  pacotes: { ui: boolean; motor: boolean }
  /**
   * Existe motor novo, mas ele não serve no motor instalado (bibliotecas de
   * outra versão). Aí o motor só chega pelo instalador completo.
   */
  motorIncompativel: boolean
}

export interface SkipRanges {
  skipHeadSeconds: number
  skipTailSeconds: number
}

export interface ParsedFilename extends SkipRanges {
  anime: string
  season: number
  episode: number
  kind: EpisodeKind
  /** Capítulos marcados no próprio arquivo (MKV). Motor anterior à 0.18.0
   *  não manda. */
  chapters?: FileChapter[]
}

/**
 * Um capítulo marcado no arquivo pelo grupo de release ("Intro", "Credits").
 * `kind` é o que o motor entendeu do título: abertura, encerramento,
 * recapitulação, prévia — ou vazio, que é conteúdo e fica.
 */
export interface FileChapter {
  title: string
  start: number
  end: number
  kind: '' | 'OP' | 'ED' | 'RECAP' | 'PREVIEW'
}

// ------------------------------------------------------- ponte do preload

/** Um vídeo achado num link (um link de playlist traz vários). */
export interface VideoDoLink {
  id: string
  titulo: string
  url: string
  /** Segundos; 0 quando o site não diz. */
  duracao: number
}

export type QualidadeDownload = '1080' | 'max'

export interface PedidoDownload {
  url: string
  /** Pasta onde o vídeo baixado fica guardado. */
  pasta: string
  qualidade: QualidadeDownload
  /** Só um trecho, em segundos. Os dois vazios = o vídeo inteiro. */
  inicio?: number
  fim?: number
}

export interface ResultadoDownload {
  arquivo: string
  titulo: string
  /** O link do vídeo (não o da playlist): é a identidade do B-roll. */
  origem: string
}

/** Main → renderer: o que o baixador está fazendo. */
export type EventoLink =
  | { tipo: 'ferramenta'; mensagem: string; fracao: number }
  | { tipo: 'progresso'; fracao: number; velocidade: string; falta: string; fase: 'video' | 'audio' | 'juntando' }

/** Passar episódios já cortados pra B-roll (o caso dos trailers do Cyberpunk). */
export interface ToBrollPlan {
  mudancas: { episodeId: number; de: string; para: string; titulo: string }[]
  conflitos: string[]
  erro: string
  pode: boolean
  aplicado?: boolean
}

/** Ver storage/resgate_favoritos.py no motor. */
export interface ResgateFavoritos {
  /** Favoritos apagados achados no arquivo do banco. */
  achados: number
  /** Quantos dá pra devolver com certeza da cena. */
  devolver: number
  /** Achados sem como saber a cena nova. */
  semCena: number
  episodios: number
  aplicado: boolean
}

export interface AnCutBridge {
  analysis: {
    start(req: AnalysisRequest): Promise<{ runId: string }>
    cancel(): Promise<void>
    /**
     * Acha os cortes do próximo vídeo da fila enquanto o atual roda. Sem
     * resposta: a análise dele usa se estiver pronto, espera se está no meio.
     */
    adiantar(videoPath: string, midia: MediaKind): Promise<void>
    /**
     * Fecha o Modo Descoberta com os nomes dados. `names` mapeia a chave do
     * grupo pro nome (vazio = ignorar o grupo); `removed` lista os índices de
     * recorte que o usuário tirou por não serem daquele personagem.
     */
    commitDiscovery(
      names: Record<number, string>,
      removed: Record<number, number[]>
    ): Promise<void>
    /** Assina o stream de eventos. Devolve a função de cancelar a assinatura. */
    onEvent(handler: (event: AnalysisEvent) => void): () => void
  }
  dialog: {
    pickVideo(): Promise<string | null>
    /** Vários episódios de uma vez, pra encher a fila num gesto só. */
    pickVideos(): Promise<string[]>
    pickFolder(current?: string): Promise<string | null>
  }
  episode: {
    /** Deduz anime/temporada/episódio do nome do arquivo. */
    parseFilename(path: string): Promise<ParsedFilename | null>
    /** OP/ED salvos pra um anime. */
    skipRanges(anime: string): Promise<SkipRanges | null>
    /**
     * Em qual subpasta este anime vai cair. Consulta local (memória de
     * pastas + listagem da saída), então pode ser chamada enquanto digita.
     */
    animeFolder(anime: string): Promise<AnimeFolderInfo | null>
    /** Já existe resultado salvo? (decide o diálogo substituir/somar). */
    hasAnalysis(
      source: string,
      anime: string,
      season: number,
      episode: number,
      /** Abertura e episódio 1 são coisas diferentes — a pergunta muda. */
      kind: EpisodeKind
    ): Promise<boolean>
  }
  results: {
    /** Episódios já analisados, pra reabrir sem reprocessar. */
    recent(): Promise<HistoricoDeEpisodios>
    /** O que o usuário mexeu na pasta do episódio pelo Explorer. */
    explorerScan(episodeId: number): Promise<ExplorerChanges | null>
    /**
     * Aplica a faxina. `characterIds` são as pastas inteiras que o usuário
     * CONFIRMOU remover — sem confirmação elas ficam de fora.
     */
    explorerApply(episodeId: number, characterIds: number[]): Promise<ExplorerApplied | null>
    /** Pastas de episódio na saída que o histórico não conhece. */
    orphans(): Promise<OrphanEpisode[]>
    /**
     * Reconstrói o episódio no banco a partir do `metadata` da pasta. É
     * leitura de arquivo, não reanálise: nenhum clipe é recortado.
     */
    restore(root: string): Promise<RestoreResult | null>
    /**
     * Procura de novo as pastas de episódio que mudaram de lugar e religa o
     * histórico. `extras`: pastas a mais onde procurar, além da saída e de
     * onde os outros episódios já estão. Nada é movido no disco.
     */
    relink(extras?: string[]): Promise<RelinkResult | null>
    /** Marca as cenas com um personagem que ainda não existe — criado com
     *  esse nome no anime da cena (ou o mesmo escrito de outro jeito). */
    tagShotNew(shotIds: number[], nome: string): Promise<TagShot | null>
    /** Pacote de personagens dos animes destes episódios. Abre o "Salvar
     *  como"; null = a pessoa cancelou. */
    castExport(episodeIds: number[], nomeSugerido: string): Promise<CastPackResult | null>
    /** Abre o "Abrir" pra escolher o pacote; null = cancelou. */
    castPick(): Promise<string | null>
    /** O que o pacote traz, sem importar nada. */
    castInspect(file: string): Promise<CastPackInfo | null>
    /** Guarda o pacote como elenco importado, ligado a `titulo` (e a
     *  qualquer temporada com esse nome). */
    castImport(file: string, titulo: string): Promise<CastPackResult | null>
    /** Simula juntar duas pastas de anime — não move nada. */
    mergeAnimePlan(origem: string, destino: string): Promise<AnimeMergePlan | null>
    /** Junta de verdade. Só depois de o usuário ver o plano. */
    mergeAnimeApply(origem: string, destino: string): Promise<AnimeMergePlan | null>
    /** Simula mudar a temporada — não renomeia nada. */
    setSeasonPlan(episodeIds: number[], season: number): Promise<SeasonPlan | null>
    /** Renomeia as pastas e reaponta o histórico. */
    setSeasonApply(episodeIds: number[], season: number): Promise<SeasonPlan | null>
    /** Simula mudar tipo, número e pasta — não move nada. */
    reclassifyPlan(req: ReclassifyRequest): Promise<ReclassifyPlan | null>
    /** Move as pastas e reaponta o histórico. */
    reclassifyApply(req: ReclassifyRequest): Promise<ReclassifyPlan | null>
    /** Simula passar episódios pra B-roll — não move nada. */
    toBrollPlan(episodeIds: number[]): Promise<ToBrollPlan | null>
    /** Renomeia as pastas pra "B-roll NN - título" e reaponta o histórico. */
    toBrollApply(episodeIds: number[]): Promise<ToBrollPlan | null>
    /** Liga/desliga o favorito. Devolve o estado novo. */
    favToggle(shotId: number, characterId?: number): Promise<FavToggle | null>
    /** Marca (ou desmarca) o personagem nesta cena. Mexe no banco, na pasta
     *  `by_character/` e na decisão que sobrevive à reanálise. */
    tagShot(
      shotIds: number | number[],
      characterId: number,
      remove?: boolean
    ): Promise<TagShot | null>
    /** Desfaz: devolve as cenas como estavam (o `antes` do `tagShot`). */
    tagUndo(antes: TagAntes[]): Promise<boolean>
    /** Outras cenas do anime com o rosto que ela tirou deste personagem. */
    sameFace(characterId: number, episodeId: number, agora: number[]): Promise<SameFace | null>
    /** Tira um personagem inteiro do episódio. As cenas ficam. */
    removeCharacter(episodeId: number, characterId: number): Promise<RemoveCharacter | null>
    /** Favoritos em anime → personagem → cenas. */
    favorites(): Promise<FavoritesIndex | null>
    /** Procura favoritos apagados por reanálise; com `aplicar`, devolve. */
    resgatarFavoritos(aplicar: boolean): Promise<ResgateFavoritos | null>
    /** Personagens do acervo inteiro, agrupados por identidade. */
    characters(termo?: string): Promise<CharacterIndex | null>
    /** Todas as cenas desses personagens, atravessando episódios. */
    characterShots(ids: number[]): Promise<CharacterShot[]>
    /** Vídeos originais que já podem sair do disco. Não apaga nada. */
    espaco(): Promise<EspacoLevantado | null>
    /** Apaga os originais (os cortes ficam). `deVez` pula a Lixeira. */
    liberarEspaco(episodeIds: number[], deVez: boolean): Promise<EspacoLiberado | null>
    onEspacoEvento(handler: (event: EspacoEvento) => void): () => void
    /** Procura episódio com clipe de outro corte. Só lê. null = falhou. */
    conferirAcervo(): Promise<AcervoItem[] | null>
    onAcervoEvento(handler: (event: EspacoEvento) => void): () => void
    /** Conserta um episódio sem o vídeo original (só o histórico muda). */
    acertarAcervo(episodeId: number): Promise<AcervoAcertado | null>
    /** O que seria apagado. Não apaga nada. */
    deleteEpisodePlan(episodeId: number): Promise<EpisodeDeletePlan | null>
    /** Apaga a pasta de vez e tira o episódio do histórico. Sem volta. */
    deleteEpisodeApply(episodeId: number): Promise<EpisodeDeletePlan | null>
    /** Tira do histórico os que não têm pasta no disco. Não apaga arquivo. */
    tirarSumidos(episodeIds: number[]): Promise<SumidosTirados | null>
    load(episodeId: number): Promise<EpisodeResults | null>
    /** `characterId` 0 (ou negativo) traz TODAS as cenas do episódio. */
    shots(episodeId: number, characterId: number): Promise<ShotRow[]>
    /**
     * Junta as cenas num clipe só, em ordem cronológica. Os pedaços somem de
     * shots/ mas sobrevivem em by_character/ (são hardlinks pro mesmo
     * arquivo). Reencoda quando o episódio foi cortado pra render, pra não
     * desfazer a cadência constante na emenda.
     */
    merge(episodeId: number, shotIds: number[]): Promise<MergeResult | null>
    /**
     * Apaga as cenas DE VEZ: o clipe, os hardlinks em by_character/by_pair e
     * o keyframe. Sem volta — os hardlinks precisam ir junto, senão o arquivo
     * sobrevive escondido ocupando espaço sem aparecer em lugar nenhum.
     */
    remove(episodeId: number, shotIds: number[]): Promise<DeleteResult | null>
    /**
     * Reforça as refs do anime com os rostos deste episódio. Só adiciona —
     * nada é sobrescrito nem apagado do banco de referências.
     */
    harvest(episodeId: number): Promise<HarvestDone | null>
    onHarvestEvent(handler: (event: HarvestEvent) => void): () => void
    /**
     * Repescagem: nos episódios dados, as cenas com rosto e sem ninguém
     * ganham o personagem quando as duas IAs concordam. Grava banco, pastas
     * e o shots.json (o que o Dangai lê).
     */
    repescar(episodeIds: number[]): Promise<RepescarFim | null>
    onRepescarEvent(handler: (event: RepescarEvent) => void): () => void
    /** Busca de cena por descrição. Indexa antes o que faltar no acervo. */
    searchScenes(req: SceneSearchRequest): Promise<SceneSearchResult | null>
    onScenesEvent(handler: (event: SceneSearchEvent) => void): () => void
    /**
     * Congela este episódio como gabarito: o estado atual — inclusive a
     * curadoria manual — vira a resposta certa contra a qual as próximas
     * versões do reconhecimento são medidas.
     */
    markBenchmark(episodeId: number, label?: string): Promise<BenchmarkCase | null>
    /**
     * Libera a pasta do episódio pro esquema media:// e devolve o prefixo de
     * URL. Sem isto o renderer não consegue exibir keyframe nem tocar clipe.
     */
    grantMedia(episodeRoot: string): Promise<string>
    /**
     * Tira de quadros do clipe, montada uma vez e guardada em disco. Recebe a
     * mesma URL media:// que o card já usa — e só atende clipe dentro de uma
     * pasta já liberada, como o próprio media://. Null quando não deu.
     */
    clipStrip(clipUrl: string): Promise<ClipStrip | null>
  }
  settings: {
    get(): Promise<AppSettings>
    set(patch: Partial<AppSettings>): Promise<AppSettings>
  }
  app: {
    info(): Promise<AppInfo>
  }
  update: {
    status(): Promise<UpdateStatus>
    /** Consulta o manifesto no GitHub. */
    check(): Promise<UpdateStatus>
    /** Baixa e valida os pacotes; não mexe na instalação ainda. */
    download(): Promise<UpdateStatus>
    /**
     * Aplica o que foi baixado: pede elevação, fecha o app e deixa o script
     * copiar por cima. Devolve false se o usuário recusar o UAC.
     */
    apply(): Promise<boolean>
    onEvent(handler: (status: UpdateStatus) => void): () => void
  }
  /** Baixar vídeo por link (yt-dlp) pra virar B-roll. */
  link: {
    /** Os vídeos de um link — um de vídeo traz um, um de playlist traz todos. */
    listar(url: string): Promise<{ itens: VideoDoLink[]; erro?: string }>
    baixar(pedido: PedidoDownload): Promise<ResultadoDownload | { erro: string }>
    cancelar(): Promise<void>
    onEvento(handler: (evento: EventoLink) => void): () => void
  }
  shell: {
    reveal(path: string): Promise<void>
    open(path: string): Promise<void>
    /**
     * Começa a arrastar arquivos pra FORA do app. Só funciona chamado de
     * dentro de um `dragstart` do DOM (é a mesma gesto de mouse que o Windows
     * já está acompanhando); `event.preventDefault()` antes, pra o arrasto
     * nativo substituir o do HTML.
     *
     * `icon` é o que o cursor carrega — o keyframe da cena, quando existe.
     */
    startDrag(files: string[], icon?: string | null): void
  }
  window: {
    minimize(): void
    maximizeToggle(): void
    close(): void
    /** Avisa quando a janela maximiza/restaura (troca o ícone do botão). */
    onMaximizedChanged(handler: (maximized: boolean) => void): () => void
  }
}
