import { create } from 'zustand'
import { episodeLabel } from '@/lib/utils'
import type {
  CharacterSummary,
  DeleteResult,
  EpisodeResults,
  EpisodioSemPasta,
  ExplorerChanges,
  MergeResult,
  OrphanEpisode,
  RelinkResult,
  RecentEpisode,
  RemoveCharacter,
  ShotRow
} from '@shared/types'

/**
 * A biblioteca procurou sozinha as pastas que mudaram de lugar nesta abertura
 * do app? Fora do store de propósito: não é estado de tela, e não deve voltar
 * a falso quando a Biblioteca desmonta.
 */
let jaProcurouSozinho = false

interface ResultsState {
  recent: RecentEpisode[]
  loadingRecent: boolean
  /** Episódios no histórico cuja pasta não está mais no disco. */
  missingRoots: number
  /** Quais são (vazio com motor antigo, que só manda a contagem). */
  semPasta: EpisodioSemPasta[]
  /** Pastas que parecem o mesmo anime: a Biblioteca oferece juntar. */
  parecidos: string[][]
  /** Pastas completas no disco que o histórico não conhece. */
  orphans: OrphanEpisode[]
  restoring: string
  /** "Atualizar biblioteca" rodando. */
  religando: boolean
  /** O que a última atualização achou — a tela mostra uma linha com isto. */
  ultimoReligar: RelinkResult | null

  /**
   * Como a Biblioteca está sendo olhada no momento.
   *
   * Mora AQUI, e não na tela, porque trocar de aba desmonta a tela: abrir um
   * episódio e voltar fechava o anime que estava destrinchado, zerava a busca
   * e jogava a pessoa de volta na visão por anime. Quem procura uma cena
   * atravessa vários episódios do mesmo anime, então o caminho de volta era
   * refeito a cada ida — e o trabalho era justamente esse caminho.
   */
  biblioteca: EstadoBiblioteca
  setBiblioteca: (patch: Partial<EstadoBiblioteca>) => void

  /**
   * Episódios abertos, na ordem em que foram abertos.
   *
   * Trocar de episódio significava voltar à Biblioteca, achar o anime, achar
   * a temporada, achar o episódio — pra depois voltar de novo. Quem procura
   * uma cena atravessa vários episódios, e a viagem de volta era o trabalho.
   *
   * O estado da aba ATIVA mora nos campos de sempre (`results`, `shots`...);
   * as outras ficam guardadas em `guardadas`. Assim nenhuma ação do store
   * precisou aprender a existência de abas.
   */
  abas: AbaEpisodio[]

  results: EpisodeResults | null
  /** Prefixo media:// da pasta do episódio — vazio até liberar a raiz. */
  mediaPrefix: string
  selectedCharacter: CharacterSummary | null
  shots: ShotRow[]
  loadingShots: boolean
  /** Cena mostrada no player. */
  activeShot: ShotRow | null
  /** Largura do card na grade, em px (o controle de escala). */
  cardWidth: number

  /** Faxina do Explorer detectada ao abrir o episódio. */
  explorer: ExplorerChanges | null
  /**
   * Última pasta de lixeira criada nesta sessão. Existe só pra a tela
   * poder oferecer "abrir" logo depois de excluir — que é o momento em
   * que a pessoa percebe que errou.
   */
  lastTrashDir: string
  /** Cenas marcadas pra mesclar, por id. */
  selection: number[]
  merging: boolean

  loadRecent: () => Promise<void>
  /**
   * Procura de novo as pastas que mudaram de lugar e recarrega. `extra` é uma
   * pasta escolhida pela pessoa pra procurar também.
   */
  atualizarBiblioteca: (extra?: string) => Promise<void>
  /** Reconstrói uma pasta esquecida e já a traz pro histórico. */
  restoreOrphan: (root: string) => Promise<void>
  /** Aplica a faxina do Explorer. `charIds` = pastas confirmadas. */
  applyExplorer: (charIds: number[]) => Promise<void>
  dismissExplorer: () => void
  /** `recarregar`: relê do banco mesmo que já esteja aberto (fim de análise). */
  openEpisode: (episodeId: number, opcoes?: { recarregar?: boolean }) => Promise<void>
  /** Põe outra aba na frente, sem ir ao motor: o estado dela está guardado. */
  trocarAba: (episodeId: number) => void
  /** Fecha a aba. Fechando a ativa, a vizinha assume. */
  fecharAba: (episodeId: number) => void
  selectCharacter: (character: CharacterSummary) => Promise<void>
  /** Tira um personagem do episódio (reconhecimento errado). As cenas ficam. */
  removeCharacter: (characterId: number) => Promise<RemoveCharacter | null>
  /**
   * Relê episódio e cenas do backend, mantendo a lista aberta.
   *
   * Pra depois de marcar personagem: a contagem da lista muda, e na visão
   * "Sem personagem" a cena marcada SAI — remendar na mão deixaria o card de
   * algo que já não pertence ali.
   */
  refresh: () => Promise<void>
  /** Relê o episódio aberto sem mexer no player nem na lista escolhida.
   *  `vale` é perguntado na hora de aplicar: se mudou algo, descarta. */
  refrescar: (vale?: () => boolean) => Promise<void>
  setActiveShot: (shot: ShotRow | null) => void
  setCardWidth: (w: number) => void
  /** Marca/desmarca uma cena. Com `ate`, marca o intervalo inteiro. */
  toggleSelected: (shotId: number, ate?: boolean) => void
  clearSelection: () => void
  /**
   * Marca TODAS as cenas da lista atual, numa atualização só.
   *
   * Não dá pra fazer isso com um `forEach(toggleSelected)`: cada chamada é um
   * `set` do store, e cada `set` re-renderiza a grade inteira. Com 110 cenas
   * já dava pra sentir; com 573 a tela congelava.
   */
  selectAll: () => void
  /**
   * Liga/desliga o favorito de uma cena, no contexto do personagem aberto.
   *
   * A resposta do motor é o estado NOVO, e a lista é remendada com ele em vez
   * de recarregada: recarregar 573 cenas pra acender uma estrela jogaria a
   * rolagem pro topo a cada clique.
   */
  toggleFavorite: (shotId: number) => Promise<void>
  mergeSelected: () => Promise<MergeResult | null>
  /**
   * Exclui as cenas marcadas — ou as de `ids`, quando vierem.
   *
   * O parâmetro existe pro Delete do teclado: apertar Delete com nada marcado
   * apaga a cena que está no player, e exigir marcar antes tornaria o atalho
   * inútil justamente no caso mais comum (vi, não presta, apaga).
   */
  deleteSelected: (ids?: number[]) => Promise<DeleteResult | null>
  close: () => void
}

/**
 * Item "Todas as cenas" da lista.
 *
 * id 0 é combinado com o backend: `shots` com character_id <= 0 devolve o
 * episódio inteiro. Um id real nunca é 0 (AUTOINCREMENT começa em 1).
 */
export const TODAS_AS_CENAS = 0

/**
 * Item "Sem personagem" da lista — as cenas em que ninguém foi reconhecido.
 *
 * -2 é combinado com o backend (`SEM_PERSONAGEM_ID` em headless.py). Negativo
 * porque 0 já significa "todas" e id real é sempre positivo.
 */
export const SEM_PERSONAGEM = -2

/** O estado da Biblioteca que precisa sobreviver a uma ida e volta. */
export interface EstadoBiblioteca {
  /** Em que ângulo o acervo está: por anime, por personagem ou favoritos. */
  modo: 'anime' | 'personagem' | 'favorito' | 'cena'
  busca: string
  /** Animes destrinchados, pelo nome da pasta. */
  abertos: string[]
}

/** Uma aba: qual episódio, e como chamá-lo na tira. */
export interface AbaEpisodio {
  episodeId: number
  rotulo: string
}

/** O que uma aba guarda enquanto não está na frente. */
type Guardado = Pick<
  ResultsState,
  | 'results'
  | 'mediaPrefix'
  | 'selectedCharacter'
  | 'shots'
  | 'activeShot'
  | 'selection'
  | 'explorer'
  | 'lastTrashDir'
>

/**
 * O estado das abas que não estão na frente.
 *
 * Fora do store de propósito: isto não é renderizado por ninguém, e pôr as
 * cenas de cinco episódios dentro do estado observável faria cada tecla
 * digitada comparar arrays de milhares de itens.
 */
const guardadas = new Map<number, Guardado>()

/** "Mushoku Tensei S03E09" — a pasta, não o título da fonte, que é enorme. */
/** Abas guardadas que perderam cena numa correção feita em outro lugar: são
 *  relidas quando a pessoa voltar pra elas. */
const velhas = new Set<number>()

export function envelhecerAbas(episodios: number[]): void {
  for (const id of episodios) if (guardadas.has(id)) velhas.add(id)
}

function rotuloDe(r: EpisodeResults): string {
  const pasta = r.animeFolder || r.animeTitle
  return `${pasta} ${episodeLabel(r.season, r.episode, r.kind, r.titulo)}`
}

function guardarAtual(
  get: () => ResultsState,
  _set: (patch: Partial<ResultsState>) => void
): void {
  const e = get()
  if (!e.results) return
  guardadas.set(e.results.episodeId, {
    results: e.results,
    mediaPrefix: e.mediaPrefix,
    selectedCharacter: e.selectedCharacter,
    shots: e.shots,
    activeShot: e.activeShot,
    selection: e.selection,
    explorer: e.explorer,
    lastTrashDir: e.lastTrashDir
  })
}

export const useResultsStore = create<ResultsState>((set, get) => ({
  recent: [],
  loadingRecent: false,
  missingRoots: 0,
  semPasta: [],
  parecidos: [],
  orphans: [],
  religando: false,
  ultimoReligar: null,
  restoring: '',
  biblioteca: { modo: 'anime', busca: '', abertos: [] },
  abas: [],
  results: null,
  mediaPrefix: '',
  selectedCharacter: null,
  shots: [],
  loadingShots: false,
  activeShot: null,
  // 180px cabe em 3 colunas na largura padrão da janela. Acima disso a grade
  // cai pra 2 e a revisão fica lenta — o pedido original era "3 ou mais".
  cardWidth: 180,
  explorer: null,
  lastTrashDir: '',
  selection: [],
  merging: false,

  setBiblioteca: (patch) => set({ biblioteca: { ...get().biblioteca, ...patch } }),

  loadRecent: async () => {
    set({ loadingRecent: true })
    try {
      let r = await window.ancut.results.recent()
      // Episódio sem pasta quase sempre é pasta MOVIDA pelo Explorer (o Ajk
      // reorganiza o acervo). Procura sozinho uma vez por abertura do app,
      // antes de mostrar "N sem pasta" — sem isto ele precisava saber que
      // existe um botão. Uma vez só: o que foi apagado de verdade continua
      // sem pasta, e procurar a cada volta pra Biblioteca seria disco à toa.
      if (r.missingFolders > 0 && !jaProcurouSozinho) {
        jaProcurouSozinho = true
        const rl = await window.ancut.results.relink()
        if (rl && rl.religados.length > 0) {
          set({ ultimoReligar: rl })
          r = await window.ancut.results.recent()
        }
      }
      set({
        recent: r.episodes,
        missingRoots: r.missingFolders,
        semPasta: r.semPasta,
        parecidos: r.parecidos ?? []
      })
      // Depois do histórico, e sem travar a tela: a varredura lê o disco e
      // só interessa quando a lista já está lá pra comparar.
      set({ orphans: await window.ancut.results.orphans() })
    } finally {
      set({ loadingRecent: false })
    }
  },

  atualizarBiblioteca: async (extra) => {
    if (get().religando) return
    set({ religando: true })
    try {
      const rl = await window.ancut.results.relink(extra ? [extra] : [])
      set({ ultimoReligar: rl })
      await get().loadRecent()
    } finally {
      set({ religando: false })
    }
  },

  restoreOrphan: async (root) => {
    set({ restoring: root })
    try {
      const r = await window.ancut.results.restore(root)
      if (!r) return
      // Recarrega em vez de remendar a lista na mão: o episódio restaurado
      // precisa entrar no lugar certo da ordenação por data.
      await get().loadRecent()
    } finally {
      set({ restoring: '' })
    }
  },

  openEpisode: async (episodeId, opcoes) => {
    // Recém-analisado: o que está na tela (ou guardado na aba) é de ANTES da
    // análise. Foi o "identifiquei e continuou 0 personagens" do FAAH: a
    // identificação rodou a partir do próprio episódio aberto, e no fim ele
    // só voltava pra frente, sem reler nada.
    if (opcoes?.recarregar) {
      guardadas.delete(episodeId)
      if (get().results?.episodeId === episodeId) {
        const novo = await window.ancut.results.load(episodeId)
        if (!novo) return
        set({
          results: novo,
          selection: [],
          activeShot: null,
          explorer: null,
          abas: get().abas.map((a) =>
            a.episodeId === episodeId ? { ...a, rotulo: rotuloDe(novo) } : a
          )
        })
        await get().selectCharacter({
          id: TODAS_AS_CENAS,
          name: 'Todas as cenas',
          shotCount: novo.totalShots
        })
        return
      }
      set({ abas: get().abas.filter((a) => a.episodeId !== episodeId) })
    }
    // Já está aberto: é só trazer pra frente. Recarregar jogaria fora a
    // seleção e a rolagem de quem só queria voltar pro episódio de antes.
    if (get().results?.episodeId === episodeId) return
    if (get().abas.some((a) => a.episodeId === episodeId)) {
      get().trocarAba(episodeId)
      return
    }

    const results = await window.ancut.results.load(episodeId)
    if (!results) return
    guardarAtual(get, set)
    // Libera a pasta pro esquema media:// ANTES de renderizar: sem isso os
    // <img> disparam e levam 403.
    const mediaPrefix = await window.ancut.results.grantMedia(results.episodeRoot)
    set({
      results,
      mediaPrefix,
      selectedCharacter: null,
      shots: [],
      activeShot: null,
      explorer: null,
      lastTrashDir: '',
      selection: [],
      abas: [...get().abas, { episodeId, rotulo: rotuloDe(results) }]
    })
    // SEMPRE "Todas as cenas", nunca um personagem.
    //
    // Abrir no primeiro da lista escondia o episódio atrás de uma escolha que
    // ninguém fez: terminar uma análise e cair na lista de um personagem
    // qualquer dá a impressão de que o corte rendeu só aquilo. O panorama
    // vem primeiro; filtrar por personagem é o segundo passo, e é um clique.
    await get().selectCharacter({
      id: TODAS_AS_CENAS,
      name: 'Todas as cenas',
      shotCount: results.totalShots
    })

    // A varredura do disco vem por último, sem bloquear a abertura: ela lê
    // centenas de arquivos e o episódio já está utilizável sem ela.
    const explorer = await window.ancut.results.explorerScan(episodeId)
    // Só avisa se ainda for o mesmo episódio e se houver algo pra dizer.
    if (get().results?.episodeId !== episodeId) return
    if (
      explorer &&
      explorer.safe &&
      (explorer.missingClips > 0 ||
        explorer.unlinkedPairs.length > 0 ||
        explorer.missingFolders.length > 0 ||
        (explorer.newPairs?.length ?? 0) > 0)
    ) {
      set({ explorer })
    }
  },

  trocarAba: (episodeId) => {
    const alvo = guardadas.get(episodeId)
    if (!alvo || get().results?.episodeId === episodeId) return
    guardarAtual(get, set)
    guardadas.delete(episodeId)
    set({ ...alvo, loadingShots: false })
    if (velhas.delete(episodeId)) void get().refrescar()
  },

  fecharAba: (episodeId) => {
    const { abas, results } = get()
    const restantes = abas.filter((a) => a.episodeId !== episodeId)
    guardadas.delete(episodeId)
    set({ abas: restantes })
    if (results?.episodeId !== episodeId) return

    // Fechou a que estava na frente: assume a vizinha à esquerda — a de
    // antes, que é de onde a pessoa veio. Sem vizinha, a tela volta a ser a
    // de "nenhum episódio aberto".
    const i = abas.findIndex((a) => a.episodeId === episodeId)
    const vizinha = restantes[Math.max(0, i - 1)]
    if (!vizinha) {
      get().close()
      return
    }
    const alvo = guardadas.get(vizinha.episodeId)
    guardadas.delete(vizinha.episodeId)
    if (alvo) set({ ...alvo, loadingShots: false })
    if (velhas.delete(vizinha.episodeId)) void get().refrescar()
  },

  selectCharacter: async (character) => {
    const results = get().results
    if (!results) return
    // Trocar de lista limpa a seleção: marcar cenas de um personagem e mesclar
    // vendo outro seria mesclar às cegas.
    set({
      selectedCharacter: character,
      loadingShots: true,
      activeShot: null,
      selection: []
    })
    try {
      const shots = await window.ancut.results.shots(results.episodeId, character.id)
      // Só aplica se o usuário não trocou de personagem no meio do caminho —
      // senão uma resposta lenta sobrescreve a seleção nova.
      if (get().selectedCharacter?.id !== character.id) return
      set({ shots, activeShot: shots[0] ?? null })
    } finally {
      if (get().selectedCharacter?.id === character.id) set({ loadingShots: false })
    }
  },

  setActiveShot: (shot) => set({ activeShot: shot }),
  setCardWidth: (w) => set({ cardWidth: w }),

  toggleSelected: (shotId, ate = false) => {
    const { selection, shots } = get()
    if (ate && selection.length > 0) {
      // Shift: fecha o intervalo entre a última marcada e esta. É o gesto que
      // importa aqui — mesclar quase sempre é juntar uma sequência contígua.
      const ordem = shots.map((s) => s.id)
      const de = ordem.indexOf(selection[selection.length - 1])
      const ateIdx = ordem.indexOf(shotId)
      if (de >= 0 && ateIdx >= 0) {
        const [ini, fim] = de < ateIdx ? [de, ateIdx] : [ateIdx, de]
        const faixa = ordem.slice(ini, fim + 1)
        return set({ selection: [...new Set([...selection, ...faixa])] })
      }
    }
    set({
      selection: selection.includes(shotId)
        ? selection.filter((i) => i !== shotId)
        : [...selection, shotId]
    })
  },

  clearSelection: () => set({ selection: [] }),

  selectAll: () => set({ selection: get().shots.map((s) => s.id) }),

  toggleFavorite: async (shotId) => {
    const { selectedCharacter, shots } = get()
    // 0 = visão "Todas as cenas": favorito sem personagem em contexto.
    const cid = selectedCharacter && selectedCharacter.id > 0 ? selectedCharacter.id : 0
    const r = await window.ancut.results.favToggle(shotId, cid)
    if (!r) return
    set({
      shots: shots.map((x) => (x.id === shotId ? { ...x, favorite: r.favorite } : x))
    })
  },

  mergeSelected: async () => {
    const { results, selection, selectedCharacter } = get()
    if (!results || selection.length < 2) return null
    set({ merging: true })
    try {
      const r = await window.ancut.results.merge(results.episodeId, selection)
      if (!r) return null
      await recarregar(set, results.episodeId, selectedCharacter)
      return r
    } finally {
      set({ merging: false })
    }
  },

  deleteSelected: async (ids) => {
    const { results, selection, selectedCharacter } = get()
    const alvos = ids && ids.length > 0 ? ids : selection
    if (!results || alvos.length === 0) return null
    set({ merging: true })
    try {
      const r = await window.ancut.results.remove(results.episodeId, alvos)
      if (!r) return null
      set({ lastTrashDir: r.trashDir ?? '' })
      await recarregar(set, results.episodeId, selectedCharacter)
      return r
    } finally {
      set({ merging: false })
    }
  },

  removeCharacter: async (characterId) => {
    const { results } = get()
    if (!results) return null
    const r = await window.ancut.results.removeCharacter(results.episodeId, characterId)
    if (!r || r.error) return r
    // Volta pra "Todas as cenas": a lista que estava aberta pode ser
    // justamente a do personagem que acabou de deixar de existir. As cenas
    // dele continuam todas ali — o que saiu foi o nome.
    await recarregar(set, results.episodeId, null)
    const atual = get().results
    await get().selectCharacter({
      id: TODAS_AS_CENAS,
      name: 'Todas as cenas',
      shotCount: atual?.totalShots ?? 0
    })
    return r
  },

  refrescar: async (vale = () => true) => {
    const { results, selectedCharacter } = get()
    if (!results) return
    const id = results.episodeId
    const [novo, shots] = await Promise.all([
      window.ancut.results.load(id),
      selectedCharacter ? window.ancut.results.shots(id, selectedCharacter.id) : null
    ])
    if (!vale() || get().results?.episodeId !== id) return
    if (novo) set({ results: novo })
    if (!shots || get().selectedCharacter?.id !== selectedCharacter?.id) return
    const ativa = get().activeShot
    set({ shots, activeShot: ativa ? (shots.find((s) => s.id === ativa.id) ?? null) : null })
  },

  refresh: async () => {
    const { results, selectedCharacter } = get()
    if (!results) return
    await recarregar(set, results.episodeId, selectedCharacter)
  },

  applyExplorer: async (charIds) => {
    const { results, selectedCharacter } = get()
    if (!results) return
    await window.ancut.results.explorerApply(results.episodeId, charIds)
    set({ explorer: null })
    await recarregar(set, results.episodeId, selectedCharacter)
  },

  dismissExplorer: () => set({ explorer: null }),

  close: () => {
    guardadas.clear()
    set({
      abas: [],
      results: null,
      explorer: null,
      lastTrashDir: '',
      mediaPrefix: '',
      selectedCharacter: null,
      shots: [],
      activeShot: null,
      selection: []
    })
  }
}))

/**
 * Relê episódio e cenas do backend depois de mexer no acervo.
 *
 * Mesclar e excluir alteram o banco (linhas somem, às vezes entra uma), e
 * remendar a lista em memória divergiria do disco na primeira divergência.
 * Um só lugar faz isso pras duas operações não se comportarem diferente.
 */
async function recarregar(
  set: (patch: Partial<ResultsState>) => void,
  episodeId: number,
  personagem: CharacterSummary | null
): Promise<void> {
  set({ selection: [], activeShot: null })
  const atual = await window.ancut.results.load(episodeId)
  if (atual) set({ results: atual })
  if (personagem) {
    set({ shots: await window.ancut.results.shots(episodeId, personagem.id) })
  }
}

/**
 * Caminho REAL no disco de um arquivo do episódio.
 *
 * O `media://` serve pra exibir e tocar dentro do app; pra arrastar pra fora
 * ou abrir no Explorer, quem recebe é o Windows, e ele só entende o caminho
 * de verdade. O separador sai do próprio `episodeRoot` em vez de ser fixo:
 * é ele que diz como a máquina que analisou escreve caminho.
 */
export function diskPath(episodeRoot: string, relative: string | null): string | null {
  if (!episodeRoot || !relative) return null
  const sep = episodeRoot.includes('\\') ? '\\' : '/'
  return episodeRoot.replace(/[\\/]+$/, '') + sep + relative
}

/** Monta a URL media:// de um caminho relativo dentro do episódio. */
export function mediaUrl(prefix: string, relative: string | null): string | null {
  if (!prefix || !relative) return null
  return prefix + encodeURIComponent(relative)
}
