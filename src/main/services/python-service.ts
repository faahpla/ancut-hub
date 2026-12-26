import { spawn, type ChildProcess, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { app } from 'electron'
import type {
  AnalysisEvent,
  AnalysisRequest,
  DeleteResult,
  EpisodeResults,
  ExplorerApplied,
  ExplorerChanges,
  AnimeFolderInfo,
  AnimeMergePlan,
  BenchmarkCase,
  CharacterIndex,
  CharacterShot,
  EpisodeDeletePlan,
  EspacoEvento,
  EspacoItem,
  AcervoAcertado,
  AcervoItem,
  MediaKind,
  FavToggle,
  SameFace,
  SumidosTirados,
  TagAntes,
  TagShot,
  RemoveCharacter,
  FavoritesIndex,
  CastPackInfo,
  CastPackResult,
  ReclassifyPlan,
  ToBrollPlan,
  ResgateFavoritos,
  RelinkResult,
  ReclassifyRequest,
  SeasonPlan,
  HarvestDone,
  HarvestEvent,
  RepescarEvent,
  RepescarFim,
  SceneSearchEvent,
  SceneSearchRequest,
  SceneSearchResult,
  MergeResult,
  OrphanEpisode,
  RestoreResult,
  RecentEpisode,
  EpisodioSemPasta,
  HistoricoDeEpisodios,
  ShotRow
} from '../../shared/types'

/**
 * Sobe o pipeline Python como processo filho e traduz o stream JSON-lines
 * dele em eventos pro renderer.
 *
 * O Python continua sendo o motor (torch/CUDA, CLIP, YOLO): nada disso migra
 * pro Node. O Electron é só a fachada.
 */

export interface BackendLocation {
  cmd: string
  args: string[]
  cwd: string
  /** De onde veio — aparece na mensagem de erro quando nada é encontrado. */
  origin: string
}

/**
 * Onde mora o backend Python, em ordem de preferência.
 *
 * O backend NÃO é embutido nesta aplicação de propósito. Ele pesa 4,8 GB
 * (torch + CUDA) e o NSIS é 32-bit: não consegue mapear um pacote acima de
 * ~2 GB, então o instalador simplesmente não compila com ele dentro.
 *
 * A separação também é melhor à parte disso: atualizar a interface passa a
 * custar ~100 MB em vez de 2 GB, já que o motor pesado só é instalado uma vez
 * (pelo instalador do app Qt, que usa Inno Setup e aguenta o tamanho).
 */
function resolveBackend(): BackendLocation | null {
  const tryExe = (exe: string, origin: string): BackendLocation | null =>
    existsSync(exe)
      ? { cmd: exe, args: ['--headless'], cwd: dirname(exe), origin }
      : null

  // 1) Override explícito — aponta pra qualquer instalação.
  const override = process.env['ANCUT_BACKEND']
  if (override && existsSync(override)) {
    return { cmd: override, args: ['--headless'], cwd: dirname(override), origin: 'ANCUT_BACKEND' }
  }

  // 2) Instalador único: o motor fica em engine\, irmão do executável da
  //    interface. É o caminho normal do app instalado.
  if (app.isPackaged) {
    const appDir = dirname(app.getPath('exe'))
    const engine = tryExe(join(appDir, 'engine', 'CorteCenas.exe'), 'motor embutido')
    if (engine) return engine
    // Compatibilidade com o empacotamento antigo (extraResources).
    const legacy = tryExe(
      join(process.resourcesPath, 'backend', 'CorteCenas.exe'),
      'recurso empacotado'
    )
    if (legacy) return legacy
  }

  // 3) Instalação do app Qt — o caso normal do app empacotado.
  const programFiles = process.env['ProgramFiles'] ?? 'C:\\Program Files'
  const localApps = join(
    process.env['LOCALAPPDATA'] ?? '',
    'Programs'
  )
  for (const [base, label] of [
    [join(programFiles, 'AnCut HUB'), 'AnCut HUB instalado'],
    [join(programFiles, 'CorteCenas'), 'Corte Cenas instalado'],
    [join(localApps, 'AnCut HUB'), 'AnCut HUB (por usuário)'],
    [join(localApps, 'CorteCenas'), 'Corte Cenas (por usuário)']
  ]) {
    const hit = tryExe(join(base, 'CorteCenas.exe'), label)
    if (hit) return hit
  }

  // 4) Dev: o repositório do motor, irmão deste na árvore de projetos. O venv
  //    roda o módulo direto, então mexer no Python vale na hora — e, sem ele,
  //    serve o que o PyInstaller tiver deixado em dist/ ali mesmo (5).
  //
  //    O caminho é RELATIVO de propósito. Aqui morou um absoluto de máquina
  //    (D:\FAAH\AnCut HUB); quando a máquina foi formatada e os projetos
  //    mudaram de lugar, o dev ficou sem motor e ninguém percebeu — motor
  //    ausente não levanta erro, só faz toda consulta voltar null.
  const repo = join(resolve(__dirname, '../../..'), 'ancut-hub-engine')
  const venvPy = join(repo, '.venv', 'Scripts', 'python.exe')
  if (existsSync(venvPy)) {
    return { cmd: venvPy, args: ['-m', 'app.headless'], cwd: repo, origin: 'venv de dev' }
  }

  // 5) Build direto do PyInstaller, sem instalar.
  const distExe = join(repo, 'dist', 'CorteCenas', 'CorteCenas.exe')
  return tryExe(distExe, 'dist local')
}

const BACKEND_MISSING =
  'Motor de análise não encontrado. O AnCut HUB usa o mesmo backend do app ' +
  'original: instale o AnCut HUB (versão Qt) ou aponte a variável ' +
  'ANCUT_BACKEND para o CorteCenas.exe.'

/**
 * Ambiente dos processos do motor.
 *
 * `PYTHONIOENCODING` não é enfeite: sem ele o Python abre a saída na
 * codificação do Windows em português (cp1252) e escreve "análise" como
 * `61 6E E1`, enquanto este lado sempre leu UTF-8. Resultado: todo acento
 * chegava na tela como "" — "Preparando ambiente de anlise (s na primeira
 * vez)". Vale pro canal de eventos e pros logs.
 */
const ENGINE_ENV: NodeJS.ProcessEnv = { ...process.env, PYTHONIOENCODING: 'utf-8' }

/** Converte a requisição da UI no JSON que o app.headless espera. */
function toWireRequest(req: AnalysisRequest): Record<string, unknown> {
  return {
    videoPath: req.videoPath,
    anime: req.anime,
    season: req.season,
    episode: req.episode,
    kind: req.kind,
    outputDir: req.outputDir,
    outputFolder: req.outputFolder,
    skipHeadSeconds: req.skipHeadSeconds,
    skipTailSeconds: req.skipTailSeconds,
    params: {
      threshold: req.params.threshold,
      margin: req.params.margin,
      minShots: req.params.minShots,
      padding: req.params.padding,
      credit: req.params.credit
    },
    aiReview: req.aiReview,
    discovery: req.discovery,
    cutOnly: req.cutOnly,
    mergePrevious: req.mergePrevious,
    // O motor só confere quando pedem: o Dangai usa o mesmo motor e faz a
    // pergunta dele antes.
    checkExisting: !req.replaceExisting,
    skipCreditShots: req.skipCreditShots,
    skipChapters: req.skipChapters ?? true,
    useDanbooru: req.useDanbooru,
    mediaKind: req.mediaKind,
    renderExportMode: req.renderExportMode,
    titulo: req.titulo ?? '',
    origem: req.origem ?? ''
  }
}

/**
 * Lê um stream de JSON-lines respeitando fronteiras de linha.
 *
 * O chunk que chega do pipe NÃO é uma linha: pode vir cortado no meio de um
 * objeto ou trazer três de uma vez. Sem este buffer o JSON.parse quebra em
 * runs longos — e quebraria justo nos eventos mais compridos.
 */
class LineReader {
  private buffer = ''

  constructor(private readonly onLine: (line: string) => void) {}

  push(chunk: string): void {
    this.buffer += chunk
    let idx = this.buffer.indexOf('\n')
    while (idx >= 0) {
      const line = this.buffer.slice(0, idx).trim()
      this.buffer = this.buffer.slice(idx + 1)
      if (line) this.onLine(line)
      idx = this.buffer.indexOf('\n')
    }
  }

  flush(): void {
    const line = this.buffer.trim()
    this.buffer = ''
    if (line) this.onLine(line)
  }
}

export interface ProbeInfo {
  version: string
  gpuName: string | null
  ffmpeg: boolean
  /** A segunda opinião (CCIP) está de pé? Ela falha em silêncio de
   *  propósito — a análise segue com o CLIP —, então tem que ser visível
   *  em algum lugar, senão ninguém saberia que nunca entrou. */
  ccip: boolean
}

export interface ParsedFilename {
  anime: string
  season: number
  episode: number
  skipHeadSeconds: number
  skipTailSeconds: number
}

export class PythonService {
  private current: ChildProcessWithoutNullStreams | null = null
  private probeCache: ProbeInfo | null = null
  /**
   * O run já emitiu seu evento final e o processo está só terminando de
   * morrer.
   *
   * A distinção importa porque `done` chega ANTES do `close` do processo:
   * quem recebe o "terminei" e manda o próximo na hora — a fila de cortes —
   * batia em "já existe uma análise em andamento" e marcava como falha um
   * episódio que nunca chegou a rodar. Medido: o motor ainda segurava o
   * lugar por alguns instantes depois do `done`.
   *
   * Ocupado de verdade e ocupado terminando merecem respostas diferentes:
   * o primeiro é erro na hora, o segundo é esperar um pouquinho.
   */
  private encerrando = false

  constructor(private readonly emit: (event: AnalysisEvent) => void) {}

  get running(): boolean {
    return this.current !== null
  }

  /**
   * Roda um subcomando de tiro curto e devolve o primeiro evento do tipo
   * esperado. Usado pelas consultas leves (probe, parse, skip-ranges) — todas
   * terminam em menos de 1s, exceto o probe (~4s, por causa do import do torch).
   */
  private runOneShot<T>(args: string[], expectType: string): Promise<T | null> {
    const backend = resolveBackend()
    if (!backend) return Promise.resolve(null)

    return new Promise<T | null>((resolvePromise) => {
      let out = ''
      let settled = false
      const done = (value: T | null): void => {
        if (settled) return
        settled = true
        resolvePromise(value)
      }

      const child = spawn(backend.cmd, [...backend.args, ...args], {
        cwd: backend.cwd,
        windowsHide: true,
        env: ENGINE_ENV
      })
      child.stdout.on('data', (d: Buffer) => {
        out += d.toString('utf-8')
      })
      child.on('error', () => done(null))
      child.on('close', () => {
        for (const line of out.split('\n')) {
          const trimmed = line.trim()
          if (!trimmed) continue
          try {
            const parsed = JSON.parse(trimmed) as { type?: string }
            if (parsed.type === expectType) {
              done(parsed as T)
              return
            }
          } catch {
            /* linha não-JSON: ignora */
          }
        }
        done(null)
      })

      // Rede de segurança: se o backend travar, não deixamos a promise
      // pendurada pra sempre (a interface ficaria esperando sem timeout).
      setTimeout(() => {
        if (!settled) {
          child.kill()
          done(null)
        }
      }, 30_000)
    })
  }

  /** Info de ambiente (versão, GPU, ffmpeg). Cacheada — o probe custa ~4s. */
  async probe(): Promise<ProbeInfo | null> {
    if (this.probeCache) return this.probeCache
    const info = await this.runOneShot<ProbeInfo & { type: string }>(['probe'], 'probe')
    if (info) {
      this.probeCache = {
        version: info.version,
        gpuName: info.gpuName ?? null,
        ffmpeg: info.ffmpeg,
        ccip: Boolean(info.ccip)
      }
    }
    return this.probeCache
  }

  /** Deduz anime/temporada/episódio do nome do arquivo (heurística do Python). */
  parseFilename(path: string): Promise<ParsedFilename | null> {
    return this.runOneShot<ParsedFilename & { type: string }>(['parse', path], 'parsed')
  }

  /** OP/ED salvos pra um anime. */
  skipRanges(
    anime: string
  ): Promise<{ skipHeadSeconds: number; skipTailSeconds: number } | null> {
    return this.runOneShot(['skip-ranges', anime], 'skip-ranges')
  }

  /** Em que subpasta este anime cai, e o que já existe na saída. */
  animeFolder(anime: string): Promise<AnimeFolderInfo | null> {
    return this.runOneShot<AnimeFolderInfo>(['anime-folder', anime], 'anime-folder')
  }

  /** Este episódio já tem resultado salvo? */
  async hasAnalysis(
    source: string,
    anime: string,
    season: number,
    episode: number,
    kind: string
  ): Promise<boolean> {
    const r = await this.runOneShot<{ exists: boolean }>(
      ['has-analysis', source, anime, String(season), String(episode), kind],
      'has-analysis'
    )
    return r?.exists ?? false
  }

  /** Episódios já analisados (o backend preenche a pasta que faltava). */
  /**
   * O histórico inteiro, sem limite.
   *
   * `missingFolders` conta as linhas que o motor pulou porque a pasta não
   * está mais no disco. Elas não podem ser oferecidas (não abrem), mas
   * também não podem desaparecer caladas — foi assim que "episódio sumiu do
   * nada" chegou como suspeita de perda de dado.
   */
  async recentEpisodes(): Promise<HistoricoDeEpisodios> {
    const r = await this.runOneShot<{
      episodes: RecentEpisode[]
      missingFolders?: number
      semPasta?: EpisodioSemPasta[]
      parecidos?: string[][]
    }>(['recent'], 'recent')
    return {
      episodes: r?.episodes ?? [],
      missingFolders: r?.missingFolders ?? 0,
      semPasta: r?.semPasta ?? [],
      parecidos: r?.parecidos ?? []
    }
  }

  explorerScan(episodeId: number): Promise<ExplorerChanges | null> {
    return this.runOneShot<ExplorerChanges>(
      ['explorer-scan', String(episodeId)],
      'explorer-changes'
    )
  }

  explorerApply(episodeId: number, characterIds: number[]): Promise<ExplorerApplied | null> {
    return this.runOneShot<ExplorerApplied>(
      ['explorer-apply', String(episodeId), ...characterIds.map(String)],
      'explorer-applied'
    )
  }

  /** Pastas de episódio completas que o banco não conhece. */
  async orphanEpisodes(): Promise<OrphanEpisode[]> {
    const r = await this.runOneShot<{ episodes: OrphanEpisode[] }>(['orphans'], 'orphans')
    return r?.episodes ?? []
  }

  /** Pacote de personagens. Ver `storage/elenco_pacote.py` no motor. */
  castExport(file: string, episodeIds: number[], nomePasta: string): Promise<CastPackResult | null> {
    return this.runOneShot<CastPackResult>(
      ['cast-export', file, episodeIds.map((i) => String(Math.trunc(i))).join(','), nomePasta],
      'cast-export'
    )
  }

  tagShotNew(shotIds: number[], nome: string): Promise<TagShot | null> {
    return this.runOneShot<TagShot>(
      ['tag-shot-new', shotIds.map((i) => String(Math.trunc(i))).join(','), nome],
      'tag-shot'
    )
  }

  castInspect(file: string): Promise<CastPackInfo | null> {
    return this.runOneShot<CastPackInfo>(['cast-inspect', file], 'cast-inspect')
  }

  castImport(file: string, titulo: string): Promise<CastPackResult | null> {
    return this.runOneShot<CastPackResult>(['cast-import', file, titulo], 'cast-import')
  }

  /** Religa episódios cuja pasta mudou de lugar. Ver `reencontrar.py`. */
  relink(extras: string[]): Promise<RelinkResult | null> {
    return this.runOneShot<RelinkResult>(['relink', ...extras], 'relink')
  }

  restoreEpisode(root: string): Promise<RestoreResult | null> {
    return this.runOneShot<RestoreResult>(['restore', root], 'restored')
  }

  /**
   * Juntar pastas é em dois tempos de propósito: o plano diz o que vai
   * acontecer, a tela mostra, e só então o `apply` move. Mover centenas de
   * clipes sem o usuário ter visto a lista seria decidir por ele.
   */
  mergeAnimePlan(origem: string, destino: string): Promise<AnimeMergePlan | null> {
    return this.runOneShot<AnimeMergePlan>(
      ['merge-anime', origem, destino],
      'merge-anime'
    )
  }

  mergeAnimeApply(origem: string, destino: string): Promise<AnimeMergePlan | null> {
    return this.runOneShot<AnimeMergePlan>(
      ['merge-anime', origem, destino, 'apply'],
      'merge-anime'
    )
  }

  /** Muda a temporada. Dois tempos, igual à junção de pastas. */
  setSeasonPlan(ids: number[], season: number): Promise<SeasonPlan | null> {
    return this.runOneShot<SeasonPlan>(
      ['set-season', String(season), ids.join(',')],
      'set-season'
    )
  }

  setSeasonApply(ids: number[], season: number): Promise<SeasonPlan | null> {
    return this.runOneShot<SeasonPlan>(
      ['set-season', String(season), ids.join(','), 'apply'],
      'set-season'
    )
  }

  /**
   * Muda tipo, número e pasta de vários episódios. Dois tempos, igual à
   * temporada: `aplicar` false só devolve o plano.
   *
   * Os itens vão como `id:TIPO:número` separados por vírgula, e não JSON:
   * aspas dentro de argumento de linha de comando no Windows são loteria.
   */
  reclassify(req: ReclassifyRequest, aplicar: boolean): Promise<ReclassifyPlan | null> {
    const itens = req.itens
      .map((i) => `${Math.trunc(i.episodeId)}:${i.kind || 'E'}:${Math.trunc(i.numero)}`)
      .join(',')
    return this.runOneShot<ReclassifyPlan>(
      [
        'reclassify',
        req.destino,
        String(Math.trunc(req.season)),
        itens,
        ...(aplicar ? ['apply'] : [])
      ],
      'reclassify'
    )
  }

  /** Passa episódios já cortados pra B-roll. Dois tempos, como os outros:
   *  `aplicar` false só devolve o plano. */
  toBroll(ids: number[], aplicar: boolean): Promise<ToBrollPlan | null> {
    const lista = ids.map((i) => String(Math.trunc(i))).join(',')
    return this.runOneShot<ToBrollPlan>(
      ['to-broll', lista, ...(aplicar ? ['apply'] : [])],
      'to-broll'
    )
  }

  favToggle(shotId: number, characterId: number): Promise<FavToggle | null> {
    return this.runOneShot<FavToggle>(
      ['fav-toggle', String(shotId), String(characterId)],
      'fav-toggle'
    )
  }

  /** Uma chamada só pra N cenas: cada ida ao motor abre um processo, e o
   *  primeiro atendimento dele custa segundos. */
  tagShot(
    shotIds: number | number[],
    characterId: number,
    remove: boolean
  ): Promise<TagShot | null> {
    const ids = Array.isArray(shotIds) ? shotIds : [shotIds]
    return this.runOneShot<TagShot>(
      ['tag-shot', ids.join(','), String(characterId), ...(remove ? ['remove'] : [])],
      'tag-shot'
    )
  }

  /** Em pedaços: o pedido vai na linha de comando, que no Windows tem teto. */
  async tagUndo(antes: TagAntes[]): Promise<boolean> {
    // De trás pra frente, como o motor faz dentro de cada pedaço.
    for (let fim = antes.length; fim > 0; fim -= 200) {
      const r = await this.runOneShot<{ count: number }>(
        ['tag-desfazer', JSON.stringify(antes.slice(Math.max(0, fim - 200), fim))],
        'tag-desfazer'
      )
      if (!r) return false
    }
    return true
  }

  sameFace(
    characterId: number,
    episodeId: number,
    agora: number[]
  ): Promise<Omit<SameFace, 'mediaPrefix'> | null> {
    return this.runOneShot<Omit<SameFace, 'mediaPrefix'>>(
      // As últimas bastam: é só pra saber de qual rosto se está falando.
      ['mesmo-rosto', String(characterId), String(episodeId), agora.slice(-500).join(',')],
      'mesmo-rosto'
    )
  }

  removeCharacter(episodeId: number, characterId: number): Promise<RemoveCharacter | null> {
    return this.runOneShot<RemoveCharacter>(
      ['remove-character', String(episodeId), String(characterId)],
      'remove-character'
    )
  }

  favorites(): Promise<FavoritesIndex | null> {
    return this.runOneShot<FavoritesIndex>(['favorites'], 'favorites')
  }

  resgatarFavoritos(aplicar: boolean): Promise<ResgateFavoritos | null> {
    return this.runOneShot<ResgateFavoritos>(
      ['resgatar-favoritos', ...(aplicar ? ['apply'] : [])],
      'resgatar-favoritos'
    )
  }

  /** Personagens do acervo inteiro, já agrupados por identidade. */
  characters(termo: string): Promise<CharacterIndex | null> {
    return this.runOneShot<CharacterIndex>(
      termo ? ['characters', termo] : ['characters'],
      'characters'
    )
  }

  characterShots(
    ids: number[]
  ): Promise<{ shots: CharacterShot[]; outputDir: string } | null> {
    return this.runOneShot<{ shots: CharacterShot[]; outputDir: string }>(
      ['character-shots', ids.join(',')],
      'character-shots'
    )
  }

  /** O que seria apagado. Não apaga nada. */
  deleteEpisodePlan(episodeId: number): Promise<EpisodeDeletePlan | null> {
    return this.runOneShot<EpisodeDeletePlan>(
      ['delete-episode', String(episodeId)],
      'delete-episode'
    )
  }

  /** Apaga a pasta E tira do histórico. Sem lixeira, sem volta. */
  deleteEpisodeApply(episodeId: number): Promise<EpisodeDeletePlan | null> {
    return this.runOneShot<EpisodeDeletePlan>(
      ['delete-episode', String(episodeId), 'apply'],
      'delete-episode'
    )
  }

  /** Tira do histórico os que não têm pasta no disco. Não apaga arquivo. */
  tirarSumidos(episodeIds: number[]): Promise<SumidosTirados | null> {
    return this.runOneShot<SumidosTirados>(['tirar-sumidos', episodeIds.join(',')], 'tirar-sumidos')
  }

  /** Tem análise rodando agora? (Apagar o original no meio dela não pode.) */
  get analisando(): boolean {
    return this.current !== null && !this.encerrando
  }

  /** Vídeos originais que já podem sair do disco. */
  async espaco(): Promise<EspacoItem[] | null> {
    const r = await this.runOneShot<{ itens: EspacoItem[] }>(['espaco'], 'espaco')
    return r?.itens ?? null
  }

  /**
   * A última conferência antes de apagar: o motor abre clipe por clipe. Sem
   * timeout, como a repescagem — são dezenas de milhares de arquivos.
   */
  espacoConferir(
    episodeIds: number[],
    onEvent: (event: EspacoEvento) => void
  ): Promise<{ sim: EspacoItem[]; nao: EspacoItem[] } | null> {
    if (episodeIds.length === 0) return Promise.resolve(null)
    return this.rodarComProgresso(
      ['espaco-conferir', episodeIds.map((i) => String(Math.trunc(i))).join(',')],
      'espaco-conferido',
      'espaco-progresso',
      onEvent
    )
  }

  /** Abre o cabeçalho de todo clipe do acervo (100 mil em ~1 min). Só lê. */
  async acervoConferir(onEvent: (event: EspacoEvento) => void): Promise<AcervoItem[] | null> {
    const r = await this.rodarComProgresso<{ itens: AcervoItem[] }>(
      ['acervo-conferir'],
      'acervo',
      'acervo-progresso',
      onEvent
    )
    return r?.itens ?? null
  }

  acervoAcertar(episodeId: number): Promise<AcervoAcertado | null> {
    return this.runOneShot<AcervoAcertado>(['acervo-acertar', String(Math.trunc(episodeId))], 'acervo-acertado')
  }

  /**
   * Um modo do motor que leva minutos: sem timeout, contando o progresso.
   * Devolve o evento `final`, ou null se o processo acabou sem ele.
   */
  private rodarComProgresso<T>(
    args: string[],
    final: string,
    progresso: string,
    onEvent: (event: EspacoEvento) => void
  ): Promise<T | null> {
    const backend = resolveBackend()
    if (!backend) return Promise.resolve(null)

    return new Promise((resolve) => {
      let resultado: T | null = null
      const child = spawn(backend.cmd, [...backend.args, ...args], {
        cwd: backend.cwd,
        windowsHide: true,
        env: ENGINE_ENV
      })
      const reader = new LineReader((line) => {
        let parsed: { type?: string }
        try {
          parsed = JSON.parse(line) as { type?: string }
        } catch {
          return
        }
        if (parsed.type === final) resultado = parsed as unknown as T
        if (parsed.type === progresso) onEvent(parsed as unknown as EspacoEvento)
      })
      child.stdout.setEncoding('utf-8')
      child.stdout.on('data', (chunk: string) => reader.push(chunk))
      child.stderr.setEncoding('utf-8')
      child.stderr.on('data', (chunk: string) => process.stderr.write(chunk))
      child.on('error', () => resolve(null))
      child.on('close', () => resolve(resultado))
    })
  }

  mergeShots(episodeId: number, shotIds: number[]): Promise<MergeResult | null> {
    return this.runOneShot<MergeResult & { type: string }>(
      ['merge', String(episodeId), ...shotIds.map(String)],
      'merged'
    )
  }

  deleteShots(episodeId: number, shotIds: number[]): Promise<DeleteResult | null> {
    return this.runOneShot<DeleteResult & { type: string }>(
      ['delete', String(episodeId), ...shotIds.map(String)],
      'deleted'
    )
  }

  /**
   * Reforça as refs do anime com este episódio.
   *
   * Não usa `runOneShot`: aquele bufferiza tudo até o processo fechar e tem
   * timeout de segurança, e o harvest carrega CLIP + YOLO antes de varrer as
   * cenas — o timeout mataria no meio e o progresso não chegaria.
   */
  harvest(
    episodeId: number,
    onEvent: (event: HarvestEvent) => void
  ): Promise<HarvestDone | null> {
    const backend = resolveBackend()
    if (!backend) return Promise.resolve(null)

    return new Promise((resolve) => {
      let resultado: HarvestDone | null = null
      const child = spawn(backend.cmd, [...backend.args, 'harvest', String(episodeId)], {
        cwd: backend.cwd,
        windowsHide: true,
        env: ENGINE_ENV
      })
      const reader = new LineReader((line) => {
        let parsed: { type?: string }
        try {
          parsed = JSON.parse(line) as { type?: string }
        } catch {
          return
        }
        if (parsed.type === 'harvest-done') resultado = parsed as HarvestDone
        onEvent(parsed as HarvestEvent)
      })
      child.stdout.setEncoding('utf-8')
      child.stdout.on('data', (chunk: string) => reader.push(chunk))
      child.stderr.setEncoding('utf-8')
      child.stderr.on('data', (chunk: string) => process.stderr.write(chunk))
      child.on('error', () => resolve(null))
      child.on('close', () => resolve(resultado))
    })
  }

  /**
   * Repescagem dos episódios já analisados. Mesmo desenho do harvest: sem
   * timeout (carrega a segunda IA e passa por cada episódio) e com um evento
   * de progresso por episódio.
   */
  repescar(
    episodeIds: number[],
    onEvent: (event: RepescarEvent) => void
  ): Promise<RepescarFim | null> {
    const backend = resolveBackend()
    if (!backend || episodeIds.length === 0) return Promise.resolve(null)

    return new Promise((resolve) => {
      let resultado: RepescarFim | null = null
      const child = spawn(
        backend.cmd,
        [...backend.args, 'repescar', episodeIds.map((i) => String(Math.trunc(i))).join(',')],
        { cwd: backend.cwd, windowsHide: true, env: ENGINE_ENV }
      )
      const reader = new LineReader((line) => {
        let parsed: { type?: string }
        try {
          parsed = JSON.parse(line) as { type?: string }
        } catch {
          return
        }
        if (parsed.type === 'repescar-fim') resultado = parsed as RepescarFim
        if (parsed.type === 'repescar-fim' || parsed.type === 'repescar-progresso') {
          onEvent(parsed as RepescarEvent)
        }
      })
      child.stdout.setEncoding('utf-8')
      child.stdout.on('data', (chunk: string) => reader.push(chunk))
      child.stderr.setEncoding('utf-8')
      child.stderr.on('data', (chunk: string) => process.stderr.write(chunk))
      child.on('error', () => resolve(null))
      child.on('close', () => resolve(resultado))
    })
  }

  /**
   * Busca de cena por descrição. Sem timeout, como a repescagem: no acervo
   * antigo ela indexa antes (uns 20 s por episódio, uma vez só).
   */
  searchScenes(
    req: SceneSearchRequest,
    onEvent: (event: SceneSearchEvent) => void
  ): Promise<SceneSearchResult | null> {
    const backend = resolveBackend()
    if (!backend) return Promise.resolve(null)

    return new Promise((resolve) => {
      let resultado: SceneSearchResult | null = null
      const child = spawn(backend.cmd, [...backend.args, 'cenas-buscar', JSON.stringify(req)], {
        cwd: backend.cwd,
        windowsHide: true,
        env: ENGINE_ENV
      })
      const reader = new LineReader((line) => {
        let parsed: { type?: string }
        try {
          parsed = JSON.parse(line) as { type?: string }
        } catch {
          return
        }
        if (parsed.type === 'cenas-resultado') resultado = parsed as SceneSearchResult
        if (parsed.type === 'cenas-progresso' || parsed.type === 'cenas-parcial') {
          onEvent(parsed as SceneSearchEvent)
        }
      })
      child.stdout.setEncoding('utf-8')
      child.stdout.on('data', (chunk: string) => reader.push(chunk))
      child.stderr.setEncoding('utf-8')
      child.stderr.on('data', (chunk: string) => process.stderr.write(chunk))
      child.on('error', () => resolve(null))
      child.on('close', () => resolve(resultado))
    })
  }

  markBenchmark(episodeId: number, label: string): Promise<BenchmarkCase | null> {
    return this.runOneShot<BenchmarkCase>(
      ['bench-add', String(episodeId), label],
      'benchmark-case'
    )
  }

  loadResults(episodeId: number): Promise<EpisodeResults | null> {
    return this.runOneShot<EpisodeResults & { type: string }>(
      ['results', String(episodeId)],
      'results'
    )
  }

  async loadShots(episodeId: number, characterId: number): Promise<ShotRow[]> {
    const r = await this.runOneShot<{ shots: ShotRow[] }>(
      ['shots', String(episodeId), String(characterId)],
      'shots'
    )
    return r?.shots ?? []
  }

  /**
   * Espera o filho anterior acabar de morrer. Só vale quando ele já emitiu
   * o evento final — para não mascarar uma análise de verdade em curso.
   *
   * Se ele não morrer no prazo, é encerrado à força: já disse que acabou,
   * e um processo que não sai depois disso só serve pra travar o app. Foi o
   * caso do Levi (1.38.1): "anime não encontrado" com o CCIP ainda baixando
   * por trás deixava o motor vivo, e toda análise seguinte dava "já existe
   * uma análise em andamento" até reiniciar o app.
   */
  private async aguardarEncerrar(limiteMs = 15_000): Promise<void> {
    const ate = Date.now() + limiteMs
    while (this.current && this.encerrando && Date.now() < ate) {
      await new Promise((r) => setTimeout(r, 40))
    }
    if (this.current && this.encerrando) this.matar()
  }

  /** Encerra o filho atual à força e libera o lugar na hora. */
  private matar(): void {
    const filho = this.current
    if (!filho) return
    try {
      filho.kill()
    } catch {
      // já tinha morrido
    }
    this.current = null
    this.encerrando = false
  }

  async start(req: AnalysisRequest): Promise<string> {
    await this.aguardarEncerrar()
    if (this.current) throw new Error('Já existe uma análise em andamento.')
    this.encerrando = false

    const backend = resolveBackend()
    if (!backend) throw new Error(BACKEND_MISSING)

    const runId = `run-${Date.now()}`
    const child = spawn(backend.cmd, [...backend.args, 'run'], {
      cwd: backend.cwd,
      windowsHide: true,
      env: ENGINE_ENV
    })
    this.current = child

    const reader = new LineReader((line) => {
      let parsed: unknown
      try {
        parsed = JSON.parse(line)
      } catch {
        // Contaminação do canal — não deveria acontecer (o headless manda
        // todo print pro stderr), mas registrar é melhor que engolir.
        console.error('[python] linha não-JSON no canal de eventos:', line.slice(0, 200))
        return
      }
      // Evento final: daqui pra frente o processo está só terminando de
      // morrer, e quem pedir o próximo run pode esperar em vez de levar erro.
      const tipo = (parsed as { type?: string }).type
      // `needs-input` também é fim: o motor avisa (anime não encontrado,
      // refs faltando) e SAI — quem responde é um run novo. Fora desta
      // lista, a análise seguinte dava erro em vez de esperar ele sair.
      if (tipo === 'done' || tipo === 'failed' || tipo === 'cancelled' || tipo === 'needs-input') {
        this.encerrando = true
      }
      this.emit(parsed as AnalysisEvent)
    })

    child.stdout.setEncoding('utf-8')
    child.stdout.on('data', (chunk: string) => reader.push(chunk))

    // stderr é log humano do pipeline — vai pro terminal, não pra interface.
    child.stderr.setEncoding('utf-8')
    child.stderr.on('data', (chunk: string) => {
      process.stderr.write(chunk)
    })

    child.on('error', (err) => {
      this.emit({ type: 'failed', message: `Falha ao iniciar o backend: ${err.message}` })
      if (this.current === child) {
        this.current = null
        this.encerrando = false
      }
    })

    child.on('close', (code) => {
      reader.flush()
      // Saída não-zero sem ter emitido um evento terminal = morte anormal
      // (crash, OOM, processo morto por fora). Sem isto a interface ficaria
      // girando pra sempre esperando um "done" que nunca vem.
      if (code !== 0 && code !== null) {
        this.emit({
          type: 'failed',
          message: `O backend encerrou inesperadamente (código ${code}).`
        })
      }
      // Só limpa se ainda for ELE: depois de um encerramento à força o lugar
      // já pode ser de um run novo.
      if (this.current === child) {
        this.current = null
        this.encerrando = false
      }
    })

    child.stdin.write(JSON.stringify(toWireRequest(req)) + '\n')
    return runId
  }

  /** O processo que acha os cortes do próximo da fila, e de que vídeo. */
  private adiantado: { filho: ChildProcess; video: string } | null = null

  /**
   * Acha os cortes do próximo vídeo da fila enquanto o atual ainda roda.
   *
   * É um processo à parte, de prioridade baixa: ele grava a resposta no cache
   * do motor, e a análise daquele vídeo a encontra lá — ou espera o que
   * falta, se ele ainda estiver no meio. Falhar aqui não muda nada.
   */
  adiantar(video: string, midia: MediaKind): void {
    if (this.adiantado?.video === video) return
    this.pararAdiantado()
    const backend = resolveBackend()
    if (!backend || !video) return
    const filho = spawn(backend.cmd, [...backend.args, 'adiantar-cortes', video, midia], {
      cwd: backend.cwd,
      windowsHide: true,
      env: ENGINE_ENV,
      stdio: 'ignore'
    })
    this.adiantado = { filho, video }
    const acabou = (): void => {
      if (this.adiantado?.filho === filho) this.adiantado = null
    }
    filho.on('error', acabou)
    filho.on('close', acabou)
  }

  private pararAdiantado(): void {
    try {
      this.adiantado?.filho.kill()
    } catch {
      // já tinha acabado
    }
    this.adiantado = null
  }

  /**
   * Cancelamento cooperativo: o Python para na próxima fronteira de etapa.
   * Pode levar alguns segundos — um corte de ffmpeg ou chamada de API em voo
   * termina antes.
   */
  cancel(): void {
    this.pararAdiantado()
    const filho = this.current
    if (!filho) return
    try {
      filho.stdin.write(JSON.stringify({ cmd: 'cancel' }) + '\n')
    } catch {
      // stdin já fechado: mata direto.
      this.matar()
      return
    }
    // O cancelamento é educado (o motor para na próxima fronteira de
    // etapa). Se em 5 s ele não saiu, sai à força: cancelar nunca pode
    // deixar o app sem saída.
    setTimeout(() => {
      if (this.current === filho) {
        this.matar()
        this.emit({ type: 'cancelled' })
      }
    }, 5_000)
  }

  /**
   * Envia os nomes do batismo. O processo da descoberta ficou vivo esperando
   * este comando — o resultado carrega bytes de imagem e embeddings que não
   * sobreviveriam a uma ida e volta ao disco.
   */
  commitDiscovery(
    names: Record<number, string>,
    removed: Record<number, number[]>
  ): void {
    if (!this.current) {
      // Não é exceção crua: a tela recebe um fim de análise com o motivo e
      // volta a funcionar, em vez de ficar girando esperando um "done".
      this.emit({
        type: 'failed',
        message: 'A descoberta não estava mais ativa (o motor já tinha encerrado). Rode o Modo Descoberta de novo.'
      })
      return
    }
    this.current.stdin.write(
      JSON.stringify({ cmd: 'commit-discovery', names, removed }) + '\n'
    )
  }

  /** Encerra o filho ao fechar o app — senão ele fica órfão segurando a GPU. */
  dispose(): void {
    this.pararAdiantado()
    if (!this.current) return
    this.current.kill()
    this.current = null
    this.encerrando = false
  }
}
