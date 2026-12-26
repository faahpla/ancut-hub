import { app, dialog, ipcMain, nativeImage, shell } from 'electron'
import { statfs, unlink } from 'node:fs/promises'
import { basename, dirname, extname, join, parse } from 'node:path'
import { CH } from '../../shared/channels'
import type {
  AcervoAcertado,
  AnalysisRequest,
  AppInfo,
  AppSettings,
  EspacoLevantado,
  EspacoLiberado,
  MediaKind,
  PedidoDownload,
  ReclassifyRequest,
  SceneSearchRequest,
  TagAntes
} from '../../shared/types'
import { allowMediaRoot, caminhoDaMidia, mediaUrlPrefix } from '../register-protocol'
import { Baixador } from '../services/baixador'
import { tiraDoClipe } from '../services/strip-service'
import type { PythonService } from '../services/python-service'
import type { UpdateService } from '../services/update-service'
import { SettingsStore } from '../store/settings-store'
import type { WindowManager } from '../windows/window-manager'

const VIDEO_EXTS = ['mp4', 'mkv', 'mov', 'avi', 'webm', 'ts', 'm2ts']

/** Guardado entre arrastos: ler e redimensionar o PNG toda vez é desperdício. */
let iconeReserva: Electron.NativeImage | null = null

/**
 * O que o cursor carrega durante o arrasto. O Windows EXIGE um ícone não
 * vazio — sem ele o `startDrag` lança e o arrasto nem começa.
 */
function dragIcon(keyframe: string | null): Electron.NativeImage {
  if (keyframe) {
    const img = nativeImage.createFromPath(keyframe)
    // 128px porque o keyframe é um frame inteiro (1920px): arrastar a imagem
    // em tamanho real cobriria a tela.
    if (!img.isEmpty()) return img.resize({ width: 128 })
  }
  iconeReserva ??= nativeImage
    .createFromPath(join(__dirname, '../../resources/icon.png'))
    .resize({ width: 64 })
  return iconeReserva
}

export function registerIpc(
  windows: WindowManager,
  settings: SettingsStore,
  python: PythonService,
  updates: UpdateService
): void {
  // ------------------------------------------------------- atualização
  ipcMain.handle(CH.updateStatus, async () => updates.getStatus())
  ipcMain.handle(CH.updateCheck, async () => updates.check())
  ipcMain.handle(CH.updateDownload, async () => updates.download())
  ipcMain.handle(CH.updateApply, async () => updates.apply())

  // ---------------------------------------------------------- settings
  ipcMain.handle(CH.settingsGet, async (): Promise<AppSettings> => settings.get())
  ipcMain.handle(
    CH.settingsSet,
    async (_e, patch: Partial<AppSettings>): Promise<AppSettings> => settings.set(patch)
  )

  // ------------------------------------------------------------- app
  ipcMain.handle(CH.appInfo, async (): Promise<AppInfo> => {
    // Quem sabe da GPU é o Python (torch.cuda). O probe custa ~4s na
    // primeira chamada e fica cacheado depois.
    const probe = await python.probe()
    return {
      version: app.getVersion(),
      isPackaged: app.isPackaged,
      gpuName: probe?.gpuName ?? null
    }
  })

  // ---------------------------------------------------------- diálogos
  ipcMain.handle(CH.pickVideo, async (): Promise<string | null> => {
    const win = windows.getMain()
    const opts: Electron.OpenDialogOptions = {
      title: 'Selecionar episódio',
      properties: ['openFile'],
      filters: [{ name: 'Vídeo', extensions: VIDEO_EXTS }]
    }
    const res = win
      ? await dialog.showOpenDialog(win, opts)
      : await dialog.showOpenDialog(opts)
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0]
  })

  ipcMain.handle(CH.pickVideos, async (): Promise<string[]> => {
    const win = windows.getMain()
    const opts: Electron.OpenDialogOptions = {
      title: 'Selecionar episódios pra fila',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Vídeo', extensions: VIDEO_EXTS }]
    }
    const res = win
      ? await dialog.showOpenDialog(win, opts)
      : await dialog.showOpenDialog(opts)
    return res.canceled ? [] : res.filePaths
  })

  ipcMain.handle(CH.pickFolder, async (_e, current?: string): Promise<string | null> => {
    const win = windows.getMain()
    const opts: Electron.OpenDialogOptions = {
      title: 'Pasta de saída',
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: current || undefined
    }
    const res = win
      ? await dialog.showOpenDialog(win, opts)
      : await dialog.showOpenDialog(opts)
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0]
  })

  // -------------------------------------------- consultas de episódio
  ipcMain.handle(CH.parseFilename, async (_e, path: string) =>
    python.parseFilename(path)
  )
  ipcMain.handle(CH.skipRanges, async (_e, anime: string) => python.skipRanges(anime))

  ipcMain.handle(CH.animeFolder, async (_e, anime: string) => python.animeFolder(anime))
  ipcMain.handle(
    CH.hasAnalysis,
    async (
      _e,
      source: string,
      anime: string,
      season: number,
      episode: number,
      kind: string
    ) => python.hasAnalysis(source, anime, season, episode, kind)
  )

  // -------------------------------------------------------- resultados
  // A capa de cada episódio vira URL aqui, e a pasta dele é liberada pro
  // media:// — a Biblioteca nova mostra o acervo por imagem.
  ipcMain.handle(CH.recentEpisodes, async () => {
    const r = await python.recentEpisodes()
    return {
      ...r,
      episodes: r.episodes.map((e) => {
        if (!e.cover || !e.episodeRoot) return e
        allowMediaRoot(e.episodeRoot)
        return { ...e, coverUrl: mediaUrlPrefix(e.episodeRoot) + encodeURIComponent(e.cover) }
      })
    }
  })
  ipcMain.handle(CH.explorerScan, async (_e, episodeId: number) =>
    python.explorerScan(episodeId)
  )
  ipcMain.handle(
    CH.explorerApply,
    async (_e, episodeId: number, characterIds: number[]) =>
      python.explorerApply(episodeId, characterIds)
  )
  ipcMain.handle(CH.orphanScan, async () => python.orphanEpisodes())
  ipcMain.handle(CH.orphanRestore, async (_e, root: string) => python.restoreEpisode(root))
  ipcMain.handle(
    CH.castExport,
    async (_e, episodeIds: number[], nomeSugerido: string) => {
      const win = windows.getMain()
      const seguro = String(nomeSugerido || 'anime').replace(/[<>:"/\\|?*]+/g, ' ').trim()
      const opts: Electron.SaveDialogOptions = {
        title: 'Exportar personagens',
        defaultPath: join(app.getPath('desktop'), `${seguro} - personagens AnCut.zip`),
        filters: [{ name: 'Pacote de personagens do AnCut', extensions: ['zip'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return null
      const ids = Array.isArray(episodeIds) ? episodeIds.filter((i) => Number.isInteger(i)) : []
      return python.castExport(res.filePath, ids, String(nomeSugerido || ''))
    }
  )
  ipcMain.handle(CH.tagShotNew, async (_e, shotIds: number[], nome: string) =>
    Array.isArray(shotIds) && typeof nome === 'string' && nome.trim()
      ? python.tagShotNew(shotIds.filter((i) => Number.isInteger(i)), nome.trim())
      : null
  )
  ipcMain.handle(CH.castPick, async () => {
    const win = windows.getMain()
    const opts: Electron.OpenDialogOptions = {
      title: 'Importar personagens',
      properties: ['openFile'],
      filters: [{ name: 'Pacote de personagens do AnCut', extensions: ['zip'] }]
    }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0]
  })
  ipcMain.handle(CH.castInspect, async (_e, file: string) =>
    typeof file === 'string' ? python.castInspect(file) : null
  )
  ipcMain.handle(CH.castImport, async (_e, file: string, titulo: string) =>
    typeof file === 'string' ? python.castImport(file, String(titulo || '')) : null
  )
  ipcMain.handle(CH.relink, async (_e, extras: string[]) =>
    python.relink(Array.isArray(extras) ? extras.filter((e) => typeof e === 'string') : [])
  )
  ipcMain.handle(CH.mergeAnimePlan, async (_e, origem: string, destino: string) =>
    python.mergeAnimePlan(origem, destino)
  )
  ipcMain.handle(CH.mergeAnimeApply, async (_e, origem: string, destino: string) =>
    python.mergeAnimeApply(origem, destino)
  )
  ipcMain.handle(CH.setSeasonPlan, async (_e, ids: number[], season: number) =>
    python.setSeasonPlan(ids, season)
  )
  ipcMain.handle(CH.setSeasonApply, async (_e, ids: number[], season: number) =>
    python.setSeasonApply(ids, season)
  )
  ipcMain.handle(CH.reclassifyPlan, async (_e, req: ReclassifyRequest) =>
    python.reclassify(req, false)
  )
  ipcMain.handle(CH.reclassifyApply, async (_e, req: ReclassifyRequest) =>
    python.reclassify(req, true)
  )
  ipcMain.handle(CH.toBrollPlan, async (_e, ids: number[]) => python.toBroll(ids, false))
  ipcMain.handle(CH.toBrollApply, async (_e, ids: number[]) => python.toBroll(ids, true))

  // ------------------------------------------------------- baixar por link
  const baixador = new Baixador((evento) => windows.send(CH.linkEvento, evento))
  ipcMain.handle(CH.linkListar, async (_e, url: string) => baixador.listar(String(url)))
  ipcMain.handle(CH.linkBaixar, async (_e, pedido: PedidoDownload) => baixador.baixar(pedido))
  ipcMain.handle(CH.linkCancelar, async () => baixador.cancelar())
  // Fechar o app no meio de um download não pode deixar o yt-dlp (e o
  // ffmpeg dele) rodando sozinho.
  app.on('before-quit', () => baixador.cancelar())

  /**
   * A grade de um personagem mistura episódios de vários animes, então a raiz
   * liberada pro `media://` é a pasta de SAÍDA inteira — um prefixo por
   * episódio não cobriria a lista.
   */
  ipcMain.handle(CH.favToggle, async (_e, shotId: number, characterId: number) =>
    python.favToggle(shotId, characterId)
  )

  ipcMain.handle(
    CH.tagShot,
    async (_e, shotIds: number | number[], characterId: number, remove: boolean) =>
      python.tagShot(shotIds, characterId, remove)
  )

  ipcMain.handle(CH.tagUndo, async (_e, antes: TagAntes[]) =>
    Array.isArray(antes) ? python.tagUndo(antes) : false
  )

  ipcMain.handle(CH.sameFace, async (_e, characterId: number, episodeId: number, agora: number[]) => {
    if (!Number.isInteger(characterId) || !Number.isInteger(episodeId)) return null
    const cenas = Array.isArray(agora) ? agora.filter((i) => Number.isInteger(i)) : []
    const r = await python.sameFace(characterId, episodeId, cenas)
    if (!r) return null
    allowMediaRoot(r.outputDir)
    return { ...r, mediaPrefix: mediaUrlPrefix(r.outputDir) }
  })

  ipcMain.handle(CH.removeCharacter, async (_e, episodeId: number, characterId: number) =>
    python.removeCharacter(episodeId, characterId)
  )

  /** Igual à busca por personagem: a raiz do media:// é a saída inteira. */
  ipcMain.handle(CH.resgatarFavoritos, async (_e, aplicar: boolean) =>
    python.resgatarFavoritos(Boolean(aplicar))
  )

  ipcMain.handle(CH.favorites, async () => {
    const r = await python.favorites()
    if (r?.outputDir) allowMediaRoot(r.outputDir)
    return r ? { ...r, mediaPrefix: mediaUrlPrefix(r.outputDir) } : null
  })

  ipcMain.handle(CH.characters, async (_e, termo: string) => {
    const r = await python.characters(termo)
    if (r?.outputDir) allowMediaRoot(r.outputDir)
    if (!r) return null
    // O rosto de cada personagem mora no cache do motor, fora da saída.
    const pastas = new Set<string>()
    const characters = r.characters.map((c) => {
      if (!c.avatar) return c
      const pasta = dirname(c.avatar)
      if (!pastas.has(pasta)) {
        allowMediaRoot(pasta)
        pastas.add(pasta)
      }
      return { ...c, avatarUrl: mediaUrlPrefix(pasta) + encodeURIComponent(basename(c.avatar)) }
    })
    return { ...r, characters, mediaPrefix: mediaUrlPrefix(r.outputDir) }
  })

  ipcMain.handle(CH.characterShots, async (_e, ids: number[]) => {
    const r = await python.characterShots(ids)
    if (r?.outputDir) allowMediaRoot(r.outputDir)
    return r?.shots ?? []
  })

  // -------------------------------------------------- liberar espaço
  ipcMain.handle(CH.espacoLevantar, async (): Promise<EspacoLevantado | null> => {
    const itens = await python.espaco()
    if (!itens) return null
    const raizes = [...new Set(itens.map((i) => parse(i.source).root.toUpperCase()))].filter(Boolean)
    const discos: EspacoLevantado['discos'] = []
    for (const r of raizes) {
      try {
        const s = await statfs(r)
        discos.push({ nome: r.replace(/[\\/]+$/, ''), livre: s.bavail * s.bsize, total: s.blocks * s.bsize })
      } catch {
        /* disco que saiu do lugar: a lista vale sem ele */
      }
    }
    return { itens, discos }
  })

  /**
   * Apaga o vídeo ORIGINAL dos episódios escolhidos. Os cortes ficam.
   *
   * A tela manda só os números dos episódios: o caminho do que vai ser
   * apagado sai do motor, que confere tudo de novo na hora (os cortes estão
   * inteiros? já tem personagem? o vídeo não é de outro episódio?).
   */
  ipcMain.handle(
    CH.espacoLiberar,
    async (_e, episodeIds: number[], deVez: boolean): Promise<EspacoLiberado> => {
      const nada = (erro: string): EspacoLiberado => ({ erro, apagados: 0, bytes: 0, falhas: [] })
      if (python.analisando) return nada('Tem uma análise rodando. Espere ela terminar e tente de novo.')
      const r = await python.espacoConferir(episodeIds, (ev) => windows.send(CH.espacoEvento, ev))
      if (!r) return nada('Não consegui conferir os cortes. Nada foi apagado.')
      // A conferência leva uns segundos: uma análise pode ter começado nela.
      if (python.analisando) return nada('Uma análise começou agora. Espere ela terminar e tente de novo.')

      const saida: EspacoLiberado = { apagados: 0, bytes: 0, falhas: [] }
      for (const i of r.nao) {
        saida.falhas.push({
          episodeId: i.episodeId,
          arquivo: basename(i.source),
          motivo:
            i.estado === 'falta-corte'
              ? 'tem corte faltando ou estragado na pasta'
              : i.estado === 'trocado'
                ? 'os clipes da pasta são de outro corte — use Manutenção › Conferir clipes, na Biblioteca'
                : i.estado === 'so-cortado'
                  ? 'ainda não tem personagem'
                  : 'o vídeo é usado por outro episódio'
        })
      }
      const vistos = new Set<string>()
      for (const i of r.sim) {
        const chave = i.source.toLowerCase()
        if (vistos.has(chave)) continue
        vistos.add(chave)
        // Última trava: só arquivo de vídeo.
        if (!VIDEO_EXTS.includes(extname(i.source).slice(1).toLowerCase())) {
          saida.falhas.push({ episodeId: i.episodeId, arquivo: basename(i.source), motivo: 'não é um vídeo' })
          continue
        }
        try {
          if (deVez) await unlink(i.source)
          else await shell.trashItem(i.source)
          saida.apagados++
          saida.bytes += i.bytes
        } catch {
          saida.falhas.push({
            episodeId: i.episodeId,
            arquivo: basename(i.source),
            motivo: 'está aberto em outro programa (BitTorrent?)'
          })
        }
      }
      return saida
    }
  )

  // -------------------------------------------------- conferir acervo
  ipcMain.handle(CH.acervoConferir, async () =>
    python.acervoConferir((ev) => windows.send(CH.acervoEvento, ev))
  )
  ipcMain.handle(CH.acervoAcertar, async (_e, episodeId: number): Promise<AcervoAcertado | null> => {
    if (python.analisando) {
      return { ok: false, message: 'Tem uma análise rodando. Espere ela terminar e tente de novo.' }
    }
    return python.acervoAcertar(episodeId)
  })

  ipcMain.handle(CH.deleteEpisodePlan, async (_e, episodeId: number) =>
    python.deleteEpisodePlan(episodeId)
  )

  /**
   * Excluir episódio: apaga a pasta E tira do histórico, de vez.
   *
   * Sem lixeira, por escolha do FAAH depois de eu levantar a questão. A
   * exclusão inteira mora no motor, junto da trava de caminho — não faz
   * sentido o host apagar pasta e o motor decidir se podia.
   */
  ipcMain.handle(CH.deleteEpisodeApply, async (_e, episodeId: number) =>
    python.deleteEpisodeApply(episodeId)
  )
  ipcMain.handle(CH.tirarSumidos, async (_e, episodeIds: number[]) => python.tirarSumidos(episodeIds))
  ipcMain.handle(CH.loadResults, async (_e, episodeId: number) =>
    python.loadResults(episodeId)
  )
  ipcMain.handle(
    CH.loadShots,
    async (_e, episodeId: number, characterId: number) =>
      python.loadShots(episodeId, characterId)
  )
  ipcMain.handle(
    CH.mergeShots,
    async (_e, episodeId: number, shotIds: number[]) =>
      python.mergeShots(episodeId, shotIds)
  )
  ipcMain.handle(
    CH.deleteShots,
    async (_e, episodeId: number, shotIds: number[]) =>
      python.deleteShots(episodeId, shotIds)
  )
  ipcMain.handle(CH.benchmarkAdd, async (_e, episodeId: number, label: string) =>
    python.markBenchmark(episodeId, label ?? '')
  )

  /** A raiz do media:// é a saída inteira, como na busca por personagem. */
  ipcMain.handle(CH.scenesSearch, async (_e, req: SceneSearchRequest) => {
    if (!req || !Array.isArray(req.episodios)) return null
    const r = await python.searchScenes(
      {
        consulta: String(req.consulta ?? '').slice(0, 300),
        episodios: req.episodios.filter((i) => Number.isInteger(i)),
        ordem: req.ordem === 'beleza' || req.ordem === 'fala' ? req.ordem : 'relevancia',
        limite: Math.min(Math.max(Number(req.limite) || 300, 1), 2000)
      },
      (event) => {
        if (event.type === 'cenas-parcial') {
          allowMediaRoot(event.outputDir)
          event = { ...event, mediaPrefix: mediaUrlPrefix(event.outputDir) }
        }
        windows.send(CH.scenesEvent, event)
      }
    )
    if (r?.outputDir) allowMediaRoot(r.outputDir)
    return r ? { ...r, mediaPrefix: mediaUrlPrefix(r.outputDir) } : null
  })
  ipcMain.handle(CH.repescarStart, async (_e, episodeIds: number[]) =>
    Array.isArray(episodeIds)
      ? python.repescar(
          episodeIds.filter((i) => Number.isInteger(i)),
          (event) => windows.send(CH.repescarEvent, event)
        )
      : null
  )
  ipcMain.handle(CH.harvestStart, async (_e, episodeId: number) =>
    python.harvest(episodeId, (event) => windows.send(CH.harvestEvent, event))
  )
  ipcMain.handle(CH.clipStrip, async (_e, clipUrl: string) => {
    // Só clipe que o media:// já serviria — ver `caminhoDaMidia`.
    const caminho = caminhoDaMidia(clipUrl)
    if (!caminho) return null
    try {
      return await tiraDoClipe(caminho)
    } catch (err) {
      // Sem tira o card continua com a miniatura: prévia a menos, nada quebra.
      console.error('[tira] não consegui montar a tira de', caminho, err)
      return null
    }
  })

  ipcMain.handle(CH.mediaUrls, async (_e, episodeRoot: string): Promise<string> => {
    // Liberar a raiz é o que autoriza o renderer a ler dali via media://.
    allowMediaRoot(episodeRoot)
    return mediaUrlPrefix(episodeRoot)
  })

  // ------------------------------------------------------------- shell
  ipcMain.handle(CH.revealPath, async (_e, path: string): Promise<void> => {
    shell.showItemInFolder(path)
  })
  ipcMain.handle(CH.openPath, async (_e, path: string): Promise<void> => {
    await shell.openPath(path)
  })

  // `on` e não `handle`: o arrasto tem que começar DENTRO do gesto de mouse
  // que o sistema já está acompanhando. Um `invoke` devolveria a promessa
  // depois, e o Windows já teria desistido do arrasto.
  ipcMain.on(CH.startDrag, (event, files: string[], icon: string | null) => {
    if (!Array.isArray(files) || files.length === 0) return
    try {
      event.sender.startDrag({ file: files[0], files, icon: dragIcon(icon) })
    } catch (err) {
      // Ícone vazio faz o startDrag lançar. Melhor perder o arrasto do que
      // derrubar o processo principal com o app inteiro junto.
      console.error('[drag] não consegui iniciar o arrasto:', err)
    }
  })

  // ---------------------------------------------------- janela frameless
  ipcMain.on(CH.winMinimize, () => windows.getMain()?.minimize())
  ipcMain.on(CH.winMaximizeToggle, () => {
    const win = windows.getMain()
    if (!win) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })
  ipcMain.on(CH.winClose, () => windows.getMain()?.close())

  // ---------------------------------------------------------- análise
  ipcMain.handle(
    CH.analysisStart,
    async (_e, req: AnalysisRequest): Promise<{ runId: string }> => {
      // Persiste o que o usuário escolheu ANTES de rodar: se a análise
      // quebrar, os campos continuam preenchidos na próxima abertura.
      //
      // A pasta e o episódio só quando o pedido veio do formulário de Novo
      // corte. Identificar pela Biblioteca manda a pasta de onde o episódio
      // MORA, com o Anime/Filme que estiver marcado no formulário: identificar
      // um filme com o formulário em Anime gravava a pasta de filmes como a
      // de animes, e o próximo anime ia parar lá (FAAH, 12/2026).
      await settings.set({
        ...(req.doFormulario
          ? {
              // Cada tipo lembra a sua pasta: a do filme não pode virar a do
              // anime seguinte (era o que dividia o Black Clover em dois lugares).
              ...(req.mediaKind === 'live' ? { outputDirFilme: req.outputDir } : { outputDir: req.outputDir }),
              lastAnime: req.anime,
              // B-roll vai com número 0 (o motor escolhe): gravar isso faria o
              // próximo episódio abrir o formulário em "Episódio 0".
              ...(req.kind === 'BROLL' ? {} : { lastSeason: req.season, lastEpisode: req.episode })
            }
          : {}),
        params: req.params,
        useDanbooru: req.useDanbooru
      })
      // O "pular o que o arquivo marca" vem das configurações, não da tela
      // que pediu: análise, fila e identificação montam o pedido cada uma no
      // seu canto, e o interruptor tem que valer igual pras três.
      const { skipChapters } = await settings.get()
      return { runId: await python.start({ ...req, skipChapters }) }
    }
  )

  ipcMain.handle(CH.analysisAdiantar, async (_e, videoPath: string, midia: MediaKind): Promise<void> => {
    python.adiantar(videoPath, midia)
  })

  ipcMain.handle(CH.analysisCancel, async (): Promise<void> => {
    python.cancel()
  })

  ipcMain.handle(
    CH.commitDiscovery,
    async (
      _e,
      names: Record<number, string>,
      removed: Record<number, number[]>
    ): Promise<void> => {
      python.commitDiscovery(names, removed)
    }
  )
}
