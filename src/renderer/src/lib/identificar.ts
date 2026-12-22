import type { AnalysisRequest, EpisodeResults, MatchParams, MediaKind } from '@shared/types'

/** O que vem das preferências da aba Analisar. */
export interface PrefsIdentificacao {
  params: MatchParams
  skipCreditShots: boolean
  useDanbooru: boolean
  mediaKind: MediaKind
  /** As pastas de saída de cada tipo (Configurações). */
  saidas?: { anime: string; live: string }
}

/**
 * A pasta de saída, deduzida da pasta do episódio.
 *
 * `episodeRoot` é `<saída>/<anime>/<S04E17>`, então subir dois níveis dá a
 * raiz. Deduzir daqui, e não ler das configurações, é o que garante que o
 * episódio seja reidentificado ONDE ELE ESTÁ: se a pasta de saída mudou
 * desde o corte, ler das configurações recortaria tudo num lugar novo.
 */
export function saidaDoEpisodio(episodeRoot: string): string {
  const sep = episodeRoot.includes('\\') ? '\\' : '/'
  return episodeRoot.split(sep).slice(0, -2).join(sep)
}

/** "D:/Animes/" e "d:\animes" são a mesma pasta. */
const normal = (p: string): string =>
  p.trim().replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()

/**
 * Anime ou filme, pela pasta onde o episódio MORA — e não pelo botão do
 * formulário de Novo corte.
 *
 * Identificar um filme com o formulário em "Anime" usava o reconhecimento de
 * desenho em gente de verdade (e o contrário também). Quando as duas pastas
 * de saída são diferentes, a pasta do episódio responde; quando são a mesma
 * (ou o episódio está noutro lugar), fica o que o formulário diz.
 */
export function midiaDoEpisodio(episodeRoot: string, prefs: PrefsIdentificacao): MediaKind {
  const raiz = normal(saidaDoEpisodio(episodeRoot))
  const anime = normal(prefs.saidas?.anime ?? '')
  const live = normal(prefs.saidas?.live ?? '')
  if (anime && live && anime !== live) {
    if (raiz === live) return 'live'
    if (raiz === anime) return 'anime'
  }
  return prefs.mediaKind
}

/**
 * O pedido pra identificar um episódio que já foi cortado.
 *
 * Mora fora do botão porque a fila de descoberta precisa do MESMO pedido:
 * cada detalhe aqui existe pra o episódio ser reidentificado no lugar em que
 * já está, reaproveitando o corte — uma segunda cópia montando o pedido do
 * jeito dela é como nasce duplicata.
 */
export function pedidoDeIdentificacao(
  results: EpisodeResults,
  prefs: PrefsIdentificacao,
  descoberta: boolean
): AnalysisRequest {
  return {
    videoPath: results.sourceFile,
    anime: results.animeTitle,
    season: results.season,
    episode: results.episode,
    kind: results.kind,
    outputDir: saidaDoEpisodio(results.episodeRoot),
    // Explícito: a pasta em que o episódio JÁ mora. Deixar o motor decidir
    // de novo poderia mandá-lo pra outra (a memória de pastas muda com o
    // tempo) e o episódio nasceria duplicado.
    outputFolder: results.animeFolder,
    skipHeadSeconds: 0,
    skipTailSeconds: 0,
    params: prefs.params,
    aiReview: false,
    discovery: descoberta,
    cutOnly: false,
    // O corte já existe e é o mesmo: não há nada pra mesclar com nada.
    mergePrevious: false,
    skipCreditShots: prefs.skipCreditShots,
    useDanbooru: prefs.useDanbooru,
    mediaKind: midiaDoEpisodio(results.episodeRoot, prefs),
    // O formato do DISCO, não o da tela. É isto que preserva o cache do
    // corte — ver `cutExportMode` em EpisodeResults.
    renderExportMode: results.cutExportMode,
    // É o próprio episódio, na pasta dele: não há em cima de quem gravar.
    replaceExisting: true,
    // B-roll: sem o título a pasta "B-roll 03 - Trailer" viraria uma
    // "B-roll 03" nova do lado dela.
    titulo: results.titulo,
    origem: results.origem
  }
}
