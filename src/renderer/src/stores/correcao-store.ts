import { create } from 'zustand'
import { useReforcoStore } from './reforco-store'
import { envelhecerAbas, useResultsStore } from './results-store'
import type { SameFace, TagAntes } from '@shared/types'

/**
 * "Esse não é o Nozel."
 *
 * Tirar uma cena sempre valeu só pra ela, e o mesmo engano estava em outras:
 * o rosto parecido engana do mesmo jeito em todas. Aqui a correção vale mais:
 * a cena sai na hora e, por trás, o motor procura as outras cenas do anime
 * com aquele rosto. Quem decide é a pessoa, numa grade pra bater o olho.
 */
export interface Personagem {
  id: number
  nome: string
}

interface Passo {
  /** As cenas que saíram. */
  ids: number[]
  antes: TagAntes[]
  n: number
  /** Quantas dessas foram pra outro personagem. */
  passou: number
  /** De que episódios saíram, fora o que está aberto. */
  episodios: number[]
}

interface CorrecaoState {
  /** De quem as cenas saíram. null = nada pra mostrar. */
  de: Personagem | null
  /** Pra quem foram, quando a pessoa disse quem é. */
  para: Personagem | null
  /** O que já saiu, na ordem: o Desfazer volta um passo por vez. */
  passos: Passo[]
  ocupado: boolean
  procurando: boolean
  /** null = ainda não procurou. */
  achadas: SameFace['shots'] | null
  prefixo: string
  erro: string
  /** Sobe a cada mudança gravada: quem lista cenas relê. */
  versao: number

  /** Tira as cenas do personagem e, com `para`, passa pra outro. */
  tirar: (ids: number[], de: Personagem, episodeId: number, para?: Partial<Personagem>) => Promise<void>
  desfazer: () => Promise<void>
  /** A resposta da grade: `sim` saem também; `nao` ficam confirmadas. Com
   *  `mover`, as do rosto corrigido agora vão pra quem ela disse que é. */
  responder: (sim: number[], nao: number[], mover: boolean) => Promise<void>
  dispensar: () => void
}

/** Uma ida ao motor por vez: tirar três cenas seguidas são três pedidos. */
let fila: Promise<unknown> = Promise.resolve()
let naFila = 0
/** Muda a cada correção: a resposta de uma busca velha é ignorada. */
let rodada = 0
let espera = 0
let episodioDaBusca = 0

const VAZIO = { de: null, para: null, passos: [], achadas: null, procurando: false, erro: '' }

export const useCorrecaoStore = create<CorrecaoState>((set, get) => {
  const enfileirar = async (tarefa: () => Promise<void>): Promise<void> => {
    naFila++
    set({ ocupado: true })
    const minha = fila.then(tarefa).catch((e) => {
      console.error('[correção]', e)
      set({ erro: 'Não consegui gravar. Tente de novo.' })
    })
    fila = minha
    await minha
    naFila--
    if (naFila > 0) return
    // Só relê quando a última acabou: no meio, a lista traria de volta a
    // cena que ainda está saindo.
    await useResultsStore.getState().refrescar(() => naFila === 0)
    if (naFila > 0) return
    set({ ocupado: false, versao: get().versao + 1 })
  }

  const procurarDepois = (episodeId: number): void => {
    const minha = ++rodada
    episodioDaBusca = episodeId
    window.clearTimeout(espera)
    // Um respiro: quem está tirando várias seguidas só quer a busca no fim.
    espera = window.setTimeout(() => {
      const de = get().de
      if (!de || minha !== rodada) return
      set({ procurando: true, achadas: null })
      void fila
        .then(() => window.ancut.results.sameFace(de.id, episodeId, get().passos.flatMap((p) => p.ids)))
        .then((r) => {
          if (minha !== rodada) return
          set({ procurando: false, achadas: r?.shots ?? [], prefixo: r?.mediaPrefix ?? '' })
        })
        .catch(() => minha === rodada && set({ procurando: false }))
    }, 1200)
  }

  /** Some da tela na hora; o motor grava por trás. */
  const tirarDaTela = (ids: number[], de: Personagem): void => {
    const r = useResultsStore.getState()
    if (r.selectedCharacter?.id !== de.id) return
    const fora = new Set(ids)
    const onde = r.shots.findIndex((s) => fora.has(s.id))
    const shots = r.shots.filter((s) => !fora.has(s.id))
    const ativa = r.activeShot && fora.has(r.activeShot.id)
      ? (shots[Math.min(Math.max(onde, 0), shots.length - 1)] ?? null)
      : r.activeShot
    useResultsStore.setState({ shots, activeShot: ativa, selection: [] })
  }

  const gravar = async (
    ids: number[],
    de: Personagem,
    para?: Partial<Personagem>,
    episodios: number[] = []
  ): Promise<void> => {
    const antes: TagAntes[] = []
    if (ids.length === 0) return
    const saiu = await window.ancut.results.tagShot(ids, de.id, true)
    if (!saiu || saiu.error) {
      set({ erro: saiu?.error || 'Não consegui tirar a cena. Tente de novo.' })
      return
    }
    antes.push(...(saiu.antes ?? []))
    let destino: Personagem | null = null
    if (para?.nome) {
      const foi = para.id
        ? await window.ancut.results.tagShot(ids, para.id)
        : await window.ancut.results.tagShotNew(ids, para.nome)
      if (foi && !foi.error) {
        antes.push(...(foi.antes ?? []))
        destino = { id: foi.characterId, nome: foi.character }
      } else {
        set({ erro: `Tirei de ${de.nome}, mas não consegui passar pra ${para.nome}.` })
      }
    }
    set({
      // O id que o motor usou: o personagem do anime DESTA cena.
      de: { id: saiu.characterId, nome: de.nome },
      para: destino ?? get().para,
      passos: [...get().passos, { ids, antes, n: saiu.count ?? ids.length, passou: destino ? ids.length : 0, episodios }]
    })
  }

  return {
    ...VAZIO,
    ocupado: false,
    prefixo: '',
    versao: 0,

    tirar: async (ids, de, episodeId, para) => {
      if (ids.length === 0) return
      // Outro personagem: a barra recomeça.
      if (get().de?.nome !== de.nome) set({ ...VAZIO })
      // `para` só vale quando a pessoa disse quem é NESTA correção.
      set({ de, erro: '', achadas: null, para: null })
      rodada++
      tirarDaTela(ids, de)
      await enfileirar(() => gravar(ids, de, para))
      useReforcoStore.getState().corrigido(episodeId)
      procurarDepois(episodeId)
    },

    desfazer: async () => {
      if (!get().de) return
      rodada++
      set({ achadas: null, procurando: false })
      await enfileirar(async () => {
        // Lido na vez dele: dois Ctrl+Z seguidos desfazem dois passos.
        const ultimo = get().passos.at(-1)
        if (!ultimo) return
        if (!(await window.ancut.results.tagUndo(ultimo.antes))) {
          set({ erro: 'Não consegui desfazer. Tente de novo.' })
          return
        }
        envelhecerAbas([episodioDaBusca, ...ultimo.episodios])
        const resto = get().passos.slice(0, -1)
        set(resto.length > 0 ? { passos: resto } : { ...VAZIO })
      })
      if (get().passos.length > 0) procurarDepois(episodioDaBusca)
    },

    responder: async (sim, nao, mover) => {
      const { de, para, achadas } = get()
      if (!de) return
      rodada++
      envelhecerAbas((achadas ?? []).map((s) => s.episodeId))
      set({ achadas: null })
      if (sim.length > 0) tirarDaTela(sim, de)
      await enfileirar(async () => {
        // As desmarcadas são dele mesmo: confirmar protege elas da próxima.
        if (nao.length > 0) await window.ancut.results.tagShot(nao, de.id)
        if (sim.length > 0) {
          const episodios = (achadas ?? []).map((s) => s.episodeId)
          const deAgora = new Set((achadas ?? []).filter((s) => s.deAgora).map((s) => s.id))
          const vao = mover && para ? sim.filter((i) => deAgora.has(i)) : []
          await gravar(sim.filter((i) => !vao.includes(i)), de, undefined, [...new Set(episodios)])
          await gravar(vao, de, para ?? undefined, [...new Set(episodios)])
        }
      })
      // Com mais exemplos ele acha outras: procura até não ter mais nada.
      if (sim.length > 0) procurarDepois(episodioDaBusca)
    },

    dispensar: () => {
      rodada++
      set({ ...VAZIO })
    }
  }
})
