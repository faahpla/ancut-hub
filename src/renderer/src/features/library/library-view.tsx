import {
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Combine,
  Download,
  Film,
  FolderOpen,
  FolderSearch,
  HardDrive,
  Loader2,
  Move,
  Pin,
  PinOff,
  PlayCircle,
  RefreshCw,
  ScanFace,
  Search,
  Shapes,
  Share2,
  ShieldCheck,
  Trash2,
  UserSearch,
  X
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ContextMenu } from '@/components/ui/context-menu'
import { cn, episodeLabel } from '@/lib/utils'
import { useNav } from '@/stores/nav-store'
import type { ParaRefazer } from '@/stores/queue-store'
import { useResultsStore } from '@/stores/results-store'
import type { RecentEpisode } from '@shared/types'
import { AcervoDialog } from './acervo-dialog'
import { AnalyzeAllDialog, AnalyzeMissingDialog, oQueFalta } from './analyze-missing-dialog'
import { AnimePage } from './anime-page'
import { Capa, Cobertura } from './capa'
import { DeleteEpisodeDialog } from './delete-episode-dialog'
import { FreeSpaceDialog } from './free-space-dialog'
import { agruparPorAnime, filtrar, pastaDoAnime, todosOsEpisodios, type Anime } from './group-episodes'
import { ImportCastDialog } from './import-cast-dialog'
import {
  BarraFina,
  quando,
  Segmentado,
  SeletorOrdem,
  TrocaVisao,
  useLembrado,
  useListaLembrada,
  VISOES,
  type Visao
} from './library-ui'
import { MergeAnimeDialog } from './merge-anime-dialog'
import { OrganizeDialog } from './organize-dialog'
import { SeasonDialog } from './season-dialog'
import { ToBrollDialog } from './to-broll-dialog'

type Filtro = 'tudo' | 'series' | 'filmes'
const ORDENS = [
  ['recentes', 'Analisados por último'],
  ['antigos', 'Analisados primeiro'],
  ['nome', 'Nome (A–Z)'],
  ['nome-desc', 'Nome (Z–A)'],
  ['episodios', 'Mais episódios'],
  ['cenas', 'Mais cenas'],
  ['menos', 'Menos personagens marcados']
] as const
type Ordem = (typeof ORDENS)[number][0]

/**
 * A Biblioteca: o acervo em capas, e — com um anime aberto — a página dele.
 *
 * Era uma lista de texto numa coluna estreita ("S01E01 · 444 cenas"), com
 * cinco ícones sem nome por linha. Na interface nova (11/2026) cada anime é
 * uma capa com a barrinha de quanto dele já tem personagem marcado, e o que
 * ficava espremido dentro da linha virou a página do anime (anime-page.tsx).
 *
 * Os diálogos (juntar, temporada, organizar, excluir, importar) moram aqui e
 * servem às duas telas: abrir um anime não pode perder o que estava aberto.
 *
 * As pastas esquecidas no disco continuam aqui embaixo: procurar episódio e
 * recuperar episódio são a mesma tarefa vista de dois ângulos.
 */
export function LibraryView({
  onOpen,
  onDescobrir,
  onRefazer
}: {
  onOpen: (episodeId: number) => void
  /** Episódios marcados pra identificar em sequência, no Modo Descoberta. */
  onDescobrir: (eps: RecentEpisode[], modo?: 'descobrir' | 'reconhecer') => void
  /** Episódios com clipe trocado: cortar de novo pela fila. */
  onRefazer: (eps: ParaRefazer[]) => void
}): JSX.Element {
  const {
    recent,
    loadingRecent,
    loadRecent,
    orphans,
    restoring,
    restoreOrphan,
    missingRoots,
    semPasta,
    parecidos,
    religando,
    ultimoReligar,
    atualizarBiblioteca
  } = useResultsStore()
  const { busca } = useResultsStore((s) => s.biblioteca)
  const setBiblioteca = useResultsStore((s) => s.setBiblioteca)
  const setBusca = (b: string): void => setBiblioteca({ busca: b })
  const animePasta = useNav((s) => s.animePasta)
  const abrirAnime = useNav((s) => s.abrirAnime)
  const ir = useNav((s) => s.ir)

  const [filtro, setFiltro] = useState<Filtro>('tudo')
  // A ordem, o tamanho das capas e os fixados ficam guardados: a Biblioteca
  // abre do jeito que ele deixou.
  const [ordem, setOrdem] = useLembrado<Ordem>(
    'ancut.biblioteca.ordem',
    'recentes',
    ORDENS.map(([id]) => id)
  )
  const [visao, setVisao] = useLembrado<Visao>('ancut.biblioteca.visao', 'capas', VISOES)
  const [fixados, setFixados] = useListaLembrada('ancut.biblioteca.fixados')
  const fixado = (a: Anime): boolean => fixados.includes(a.pasta.toLowerCase())
  const alternarFixado = (a: Anime): void => {
    const k = a.pasta.toLowerCase()
    setFixados(fixados.includes(k) ? fixados.filter((x) => x !== k) : [...fixados, k])
  }
  /** O quadro dos episódios sumidos começa fechado: é aviso, não é a tela. */
  const [verSumidos, setVerSumidos] = useState(false)

  /** O que o último exportar/importar/repescar fez — uma linha no topo. */
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)

  const exportarPersonagens = async (anime: Anime): Promise<void> => {
    const ids = todosOsEpisodios(anime).map((e) => e.episodeId)
    const r = await window.ancut.results.castExport(ids, anime.nome)
    if (!r) return
    if (r.erro || r.characters === 0) {
      setAviso({
        ok: false,
        texto: r.erro || `“${anime.nome}” ainda não tem personagem batizado pra exportar.`
      })
      return
    }
    // Nunca "ok" calado com pacote pela metade: foi assim que o Black Clover
    // chegou no Levi sem foto nenhuma e ninguém percebeu.
    const semFoto = r.withoutPhotos ?? []
    const base = `Exportado: ${r.characters} personagens de “${anime.nome}”, ${r.photos} fotos${r.merged ? `, ${r.merged} nomes repetidos juntados` : ''}.`
    if (semFoto.length === r.characters) {
      setAviso({
        ok: false,
        texto: `${base} ATENÇÃO: nenhum personagem saiu com foto — este pacote só ajuda no Modo Descoberta.`
      })
    } else if (semFoto.length > 0) {
      setAviso({
        ok: false,
        texto: `${base} ${semFoto.length} sem foto (só ajudam no Modo Descoberta): ${semFoto.slice(0, 5).join(', ')}${semFoto.length > 5 ? '…' : ''}.`
      })
    } else {
      setAviso({
        ok: true,
        texto: `${base} Todos com foto. Mande o .zip pra quem quiser — no AnCut dele, é “Importar personagens” aqui na Biblioteca.`
      })
    }
  }

  /**
   * Repescagem: cena com rosto e sem ninguém ganha o personagem quando as
   * duas IAs concordam. Pros episódios analisados antes dela existir — o
   * acervo do FAAH tinha 1.442 cenas assim só no Cyberpunk.
   */
  const [repescando, setRepescando] = useState<string | null>(null)
  const repescar = async (anime: Anime): Promise<void> => {
    if (repescando) return
    const ids = todosOsEpisodios(anime).map((e) => e.episodeId)
    setRepescando(anime.pasta)
    setAviso({ ok: true, texto: `Procurando personagem nas cenas sem ninguém de “${anime.nome}”...` })
    const parar = window.ancut.results.onRepescarEvent((ev) => {
      if (ev.type !== 'repescar-progresso') return
      setAviso({
        ok: true,
        texto: `Procurando personagem nas cenas sem ninguém de “${anime.nome}”: episódio ${ev.feitos} de ${ev.total}, ${ev.cenas} cenas marcadas até agora...`
      })
    })
    try {
      const r = await window.ancut.results.repescar(ids)
      if (!r) {
        setAviso({ ok: false, texto: 'A procura não terminou — tente de novo.' })
      } else if (r.erro) {
        setAviso({ ok: false, texto: r.erro })
      } else if (r.cenas === 0) {
        setAviso({
          ok: true,
          texto: `“${anime.nome}”: nenhuma cena nova com certeza suficiente. O que sobrou sem ninguém dá pra marcar à mão — o palpite aparece na lista “Sem ninguém” de cada episódio.`
        })
      } else {
        const quem = Object.entries(r.porPersonagem)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
          .map(([n, c]) => `${n} (${c})`)
          .join(', ')
        setAviso({
          ok: true,
          texto: `“${anime.nome}”: mais ${r.cenas} cenas com personagem em ${r.episodios} episódios — ${quem}${Object.keys(r.porPersonagem).length > 6 ? '…' : ''}.`
        })
        void loadRecent()
      }
    } finally {
      parar()
      setRepescando(null)
    }
  }

  /** Pacote escolhido pra importar: a janela mostra o que ele traz e pergunta o anime. */
  const [importando, setImportando] = useState<string | null>(null)
  const importarPersonagens = async (): Promise<void> => {
    const arq = await window.ancut.results.castPick()
    if (arq) setImportando(arq)
  }

  /** Procurar também numa pasta escolhida — pro acervo que foi pra longe. */
  const procurarEmOutraPasta = async (): Promise<void> => {
    const pasta = await window.ancut.dialog.pickFolder()
    if (pasta) await atualizarBiblioteca(pasta)
  }

  /** Anime que o usuário quer fazer sumir dentro de outro. */
  const [juntando, setJuntando] = useState<Anime | null>(null)
  /** Destino já escolhido quando a junção vem do aviso de "parecem o mesmo". */
  const [juntarEm, setJuntarEm] = useState<string | undefined>(undefined)
  /** Episódios que vão mudar de temporada, e o rótulo do que são. */
  const [mudandoTemporada, setMudandoTemporada] = useState<{
    ids: number[]
    rotulo: string
    atual: number
    /** Só quando vem de arrasto: a temporada onde ele soltou. */
    destino?: number
  } | null>(null)
  /** Clique direito num episódio: posição e o episódio em questão. */
  const [menu, setMenu] = useState<{
    x: number
    y: number
    ep: RecentEpisode
    temporada: number
  } | null>(null)
  /** Clique direito numa capa de anime. */
  const [menuAnime, setMenuAnime] = useState<{ x: number; y: number; anime: Anime } | null>(null)
  const [excluindo, setExcluindo] = useState<{ id: number; rotulo: string } | null>(null)
  /** Episódios na janela de passar pra B-roll. */
  const [paraBroll, setParaBroll] = useState<{ ids: number[]; rotulo: string } | null>(null)
  /** "Analisar o que falta" de um anime. */
  const [analisandoFalta, setAnalisandoFalta] = useState<Anime | null>(null)
  /** Janela de liberar espaço: '' = o acervo todo, ou a pasta de um anime. */
  const [liberando, setLiberando] = useState<string | null>(null)
  /** "Conferir": procurar episódio com clipe de outro corte. */
  const [conferindo, setConferindo] = useState(false)
  /** "Analisar o que falta" da Biblioteca toda. */
  const [analisandoTudo, setAnalisandoTudo] = useState(false)
  /** Episódios na janela de organizar (tipo, número e pasta). */
  const [organizando, setOrganizando] = useState<RecentEpisode[] | null>(null)

  useEffect(() => {
    void loadRecent()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const animes = useMemo(() => agruparPorAnime(recent), [recent])
  const buscando = busca.trim() !== ''
  const visiveis = useMemo(() => {
    const lista = filtrar(animes, busca).filter(
      (a) => filtro === 'tudo' || (filtro === 'filmes' ? a.filme : !a.filme)
    )
    const pct = (a: Anime): number => (a.cenas ? a.marcadas / a.cenas : 0)
    const nome = (a: Anime, b: Anime): number => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true })
    const comparar: Record<Ordem, (a: Anime, b: Anime) => number> = {
      recentes: (a, b) => b.recente.localeCompare(a.recente),
      antigos: (a, b) => a.recente.localeCompare(b.recente),
      nome,
      'nome-desc': (a, b) => nome(b, a),
      episodios: (a, b) => b.episodios + b.broll.length - (a.episodios + a.broll.length) || nome(a, b),
      cenas: (a, b) => b.cenas - a.cenas,
      menos: (a, b) => pct(a) - pct(b)
    }
    return [...lista].sort(comparar[ordem] ?? comparar.recentes)
  }, [animes, busca, filtro, ordem])
  // Os fixados vêm primeiro, na ordem em que foram fixados.
  const naFrente = useMemo(
    () =>
      fixados
        .map((k) => visiveis.find((a) => a.pasta.toLowerCase() === k))
        .filter((a): a is Anime => !!a),
    [fixados, visiveis]
  )
  const resto = useMemo(() => visiveis.filter((a) => !fixados.includes(a.pasta.toLowerCase())), [visiveis, fixados])
  const nFilmes = animes.filter((a) => a.filme).length
  const nFalta = useMemo(
    () => animes.filter((a) => !a.filme).reduce((s, a) => s + oQueFalta(a).length, 0),
    [animes]
  )
  const aberto = animePasta ? animes.find((a) => a.pasta === animePasta) ?? null : null

  // Só engole a tela na PRIMEIRA carga. Nas outras a lista que já está aqui
  // continua valendo enquanto o motor responde.
  if (loadingRecent && recent.length === 0 && orphans.length === 0) {
    return (
      <div className="grid h-full place-items-center">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  // Pastas que são o mesmo anime (respondem pelo mesmo pacote importado):
  // some a menor dentro da maior, pelo "Juntar" de sempre.
  /** "D:\Animes" — a pasta que guarda a pasta do anime. */
  const lugarDe = (a: Anime): string => a.pasta.replace(/[\\/][^\\/]+$/, '')
  const mesmoNome = Object.values(
    animes.reduce<Record<string, Anime[]>>((acc, a) => {
      ;(acc[a.nome.toLowerCase()] ??= []).push(a)
      return acc
    }, {})
  ).filter((lista) => lista.length >= 2)
  const paresParecidos = [
    ...mesmoNome,
    ...parecidos.map((nomes) =>
      nomes.map((n) => animes.find((a) => a.nome === n)).filter((a): a is Anime => !!a)
    )
  ]
    .filter((lista) => lista.length >= 2)
    .map((lista) => [...lista].sort((a, b) => b.episodios + b.broll.length - (a.episodios + a.broll.length)))

  const avisos = (
    <>
      {paresParecidos.map(([maior, ...menores]) =>
        menores.map((menor) => (
          <p
            key={`${maior.pasta}|${menor.pasta}`}
            className="flex flex-wrap items-center gap-3 rounded-lg border border-warning/40 bg-warning/[0.08] px-3.5 py-2.5 text-[12.5px]"
          >
            <span className="flex-1">
              {menor.nome.toLowerCase() === maior.nome.toLowerCase() ? (
                <>
                  <b>“{maior.nome}”</b> está em dois lugares: {menor.episodios + menor.broll.length} episódios em{' '}
                  <b>{lugarDe(menor)}</b> e {maior.episodios + maior.broll.length} em <b>{lugarDe(maior)}</b>.
                  Acontece quando o “Salvar em” muda entre um corte e outro.
                </>
              ) : (
                <>
                  <b>“{menor.nome}”</b> e <b>“{maior.nome}”</b> parecem o mesmo anime (o mesmo pacote de
                  personagens responde pelos dois). Juntando, os episódios e os personagens viram um só.
                </>
              )}
            </span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setJuntarEm(maior.pasta)
                setJuntando(menor)
              }}
            >
              {menor.nome.toLowerCase() === maior.nome.toLowerCase()
                ? `Juntar tudo em ${lugarDe(maior)}`
                : `Juntar em “${maior.nome}”`}
            </Button>
          </p>
        ))
      )}
      {aviso && (
        <p
          className={cn(
            'flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-[12.5px] leading-relaxed',
            aviso.ok
              ? 'border-primary/40 bg-primary/[0.08] text-foreground'
              : 'border-warning/40 bg-warning/[0.08] text-muted-foreground'
          )}
        >
          <span className="flex-1">{aviso.texto}</span>
          <button
            type="button"
            aria-label="Fechar aviso"
            onClick={() => setAviso(null)}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        </p>
      )}
      {ultimoReligar && ultimoReligar.religados.length > 0 && (
        <p className="rounded-lg border border-primary/40 bg-primary/[0.08] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
          <span className="font-medium text-primary">
            {ultimoReligar.religados.length}{' '}
            {ultimoReligar.religados.length === 1 ? 'episódio reencontrado' : 'episódios reencontrados'}
          </span>{' '}
          no lugar novo — o histórico já aponta pra lá.
        </p>
      )}
    </>
  )

  const dialogos = (
    <>
      {juntando && (
        <MergeAnimeDialog
          origem={juntando}
          animes={animes}
          destinoSugerido={juntarEm}
          onClose={() => {
            setJuntando(null)
            setJuntarEm(undefined)
          }}
          onDone={() => {
            setJuntando(null)
            setJuntarEm(undefined)
            // A pasta de origem sumiu: voltar pra grade em vez de mostrar uma
            // página de anime que não existe mais.
            ir('biblioteca')
            void loadRecent()
          }}
        />
      )}

      {mudandoTemporada && (
        <SeasonDialog
          episodeIds={mudandoTemporada.ids}
          rotulo={mudandoTemporada.rotulo}
          temporadaAtual={mudandoTemporada.atual}
          temporadaDestino={mudandoTemporada.destino}
          onClose={() => setMudandoTemporada(null)}
          onDone={() => {
            setMudandoTemporada(null)
            void loadRecent()
          }}
        />
      )}

      {paraBroll && (
        <ToBrollDialog
          episodeIds={paraBroll.ids}
          rotulo={paraBroll.rotulo}
          onClose={() => setParaBroll(null)}
          onDone={() => {
            setParaBroll(null)
            void loadRecent()
          }}
        />
      )}

      {menu && menu.ep.kind === 'BROLL' && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            { label: 'Abrir', icon: PlayCircle, onSelect: () => onOpen(menu.ep.episodeId) },
            {
              label: 'Abrir a pasta',
              icon: FolderOpen,
              onSelect: () => void window.ancut.shell.reveal(menu.ep.episodeRoot)
            },
            {
              label: 'Excluir…',
              icon: Trash2,
              danger: true,
              onSelect: () =>
                setExcluindo({
                  id: menu.ep.episodeId,
                  rotulo: episodeLabel(menu.ep.season, menu.ep.episode, menu.ep.kind, menu.ep.titulo)
                })
            }
          ]}
        />
      )}

      {menu && menu.ep.kind !== 'BROLL' && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            { label: 'Abrir', icon: PlayCircle, onSelect: () => onOpen(menu.ep.episodeId) },
            {
              label: 'Abrir a pasta',
              icon: FolderOpen,
              onSelect: () => void window.ancut.shell.reveal(menu.ep.episodeRoot)
            },
            {
              label: 'Mudar a temporada…',
              icon: Move,
              onSelect: () =>
                setMudandoTemporada({
                  ids: [menu.ep.episodeId],
                  rotulo: episodeLabel(menu.ep.season, menu.ep.episode, menu.ep.kind),
                  atual: menu.temporada
                })
            },
            {
              label: 'Mudar o tipo (abertura, encerramento)…',
              icon: Shapes,
              onSelect: () => setOrganizando([menu.ep])
            },
            {
              label: 'Passar pra B-roll…',
              icon: Film,
              onSelect: () =>
                setParaBroll({
                  ids: [menu.ep.episodeId],
                  rotulo: episodeLabel(menu.ep.season, menu.ep.episode, menu.ep.kind)
                })
            },
            {
              label: 'Excluir…',
              icon: Trash2,
              danger: true,
              onSelect: () =>
                setExcluindo({
                  id: menu.ep.episodeId,
                  rotulo: episodeLabel(menu.ep.season, menu.ep.episode, menu.ep.kind)
                })
            }
          ]}
        />
      )}

      {menuAnime && (
        <ContextMenu
          x={menuAnime.x}
          y={menuAnime.y}
          onClose={() => setMenuAnime(null)}
          items={[
            { label: 'Abrir', icon: PlayCircle, onSelect: () => abrirAnime(menuAnime.anime.pasta) },
            fixado(menuAnime.anime)
              ? { label: 'Tirar do topo', icon: PinOff, onSelect: () => alternarFixado(menuAnime.anime) }
              : { label: 'Fixar no topo', icon: Pin, onSelect: () => alternarFixado(menuAnime.anime) },
            ...(oQueFalta(menuAnime.anime).length > 0
              ? [
                  {
                    label: `Analisar o que falta (${oQueFalta(menuAnime.anime).length})…`,
                    icon: ScanFace,
                    onSelect: () => setAnalisandoFalta(menuAnime.anime)
                  }
                ]
              : []),
            {
              label: 'Achar quem ficou sem marca',
              icon: UserSearch,
              onSelect: () => void repescar(menuAnime.anime)
            },
            {
              label: 'Exportar personagens…',
              icon: Share2,
              onSelect: () => void exportarPersonagens(menuAnime.anime)
            },
            ...(animes.length > 1
              ? [{ label: 'Juntar com outra pasta…', icon: Combine, onSelect: () => setJuntando(menuAnime.anime) }]
              : []),
            {
              label: 'Liberar espaço…',
              icon: HardDrive,
              onSelect: () => setLiberando(menuAnime.anime.pasta)
            },
            {
              label: 'Abrir a pasta',
              icon: FolderOpen,
              onSelect: () => void window.ancut.shell.reveal(menuAnime.anime.pasta)
            }
          ]}
        />
      )}

      {analisandoFalta && (
        <AnalyzeMissingDialog
          anime={analisandoFalta}
          onClose={() => setAnalisandoFalta(null)}
          onConfirmar={(eps) => {
            setAnalisandoFalta(null)
            onDescobrir(eps, 'reconhecer')
          }}
        />
      )}

      {analisandoTudo && (
        <AnalyzeAllDialog
          animes={animes}
          onClose={() => setAnalisandoTudo(false)}
          onConfirmar={(eps) => {
            setAnalisandoTudo(false)
            onDescobrir(eps, 'reconhecer')
          }}
        />
      )}

      {conferindo && (
        <AcervoDialog
          onClose={() => setConferindo(false)}
          onMudou={() => void loadRecent()}
          onRefazer={(eps) => {
            setConferindo(false)
            onRefazer(eps)
          }}
          onApagar={(id, rotulo) => {
            setConferindo(false)
            setExcluindo({ id, rotulo })
          }}
        />
      )}

      {liberando !== null && (
        <FreeSpaceDialog
          pasta={liberando || undefined}
          onClose={() => setLiberando(null)}
          onMudou={() => void loadRecent()}
          onAnalisar={(pasta) => {
            const anime = animes.find((a) => a.pasta.toLowerCase() === pasta.toLowerCase())
            if (!anime) return
            setLiberando(null)
            setAnalisandoFalta(anime)
          }}
        />
      )}

      {importando && (
        <ImportCastDialog
          file={importando}
          sugestoes={animes.map((a) => a.nome)}
          onClose={() => setImportando(null)}
          onDone={(r) => {
            setImportando(null)
            const semFoto = r.withoutPhotos ?? []
            setAviso({
              ok: semFoto.length < r.characters,
              texto:
                `Importado: ${r.characters} personagens ligados a “${r.title}”, ${r.photos} fotos novas. ` +
                (semFoto.length === r.characters
                  ? 'Nenhum veio com foto: eles só ajudam no Modo Descoberta.'
                  : 'A próxima análise desse anime — de qualquer temporada — já reconhece eles.')
            })
          }}
        />
      )}

      {organizando && (
        <OrganizeDialog
          episodios={organizando}
          animes={animes}
          onClose={() => setOrganizando(null)}
          onDone={() => {
            setOrganizando(null)
            void loadRecent()
          }}
        />
      )}

      {excluindo && (
        <DeleteEpisodeDialog
          episodeId={excluindo.id}
          rotulo={excluindo.rotulo}
          onClose={() => setExcluindo(null)}
          onDone={() => {
            setExcluindo(null)
            void loadRecent()
          }}
        />
      )}
    </>
  )

  if (aberto) {
    return (
      <div className="animate-rise-in mx-auto flex w-full max-w-[1500px] flex-col gap-4">
        {avisos}
        <AnimePage
          anime={aberto}
          onVoltar={() => ir('biblioteca')}
          onOpen={onOpen}
          podeJuntar={animes.length > 1}
          onJuntar={() => setJuntando(aberto)}
          onMudarTemporada={setMudandoTemporada}
          onMenu={(x, y, ep, temporada) => setMenu({ x, y, ep, temporada })}
          onDescobrir={onDescobrir}
          onAnalisarFalta={() => setAnalisandoFalta(aberto)}
          onLiberar={() => setLiberando(aberto.pasta)}
          onExportar={() => void exportarPersonagens(aberto)}
          onRepescar={() => void repescar(aberto)}
          repescando={repescando === aberto.pasta}
          ocupado={repescando !== null}
          onOrganizar={() => setOrganizando(aberto.temporadas.flatMap((t) => t.episodios))}
          onBroll={(ids, rotulo) => setParaBroll({ ids, rotulo })}
        />
        {dialogos}
      </div>
    )
  }

  const recentes = recent.slice(0, 5)
  const nSumidos = semPasta.length || missingRoots

  /** Uma lista de títulos no jeito de ver escolhido. */
  const grade = (lista: Anime[]): JSX.Element =>
    visao === 'lista' ? (
      <div className="flex flex-col overflow-hidden rounded-xl border border-border/70 bg-surface/60">
        {lista.map((anime) => (
          <LinhaAnime
            key={anime.pasta}
            anime={anime}
            fixado={fixado(anime)}
            repescando={repescando === anime.pasta}
            onAbrir={() => abrirAnime(anime.pasta)}
            onMenu={(x, y) => setMenuAnime({ x, y, anime })}
          />
        ))}
      </div>
    ) : (
      <div
        className={cn(
          'grid gap-3.5',
          visao === 'compacto'
            ? 'grid-cols-[repeat(auto-fill,minmax(158px,1fr))]'
            : 'grid-cols-[repeat(auto-fill,minmax(208px,1fr))] gap-4'
        )}
      >
        {lista.map((anime) => (
          <CartaoAnime
            key={anime.pasta}
            anime={anime}
            compacto={visao === 'compacto'}
            fixado={fixado(anime)}
            repescando={repescando === anime.pasta}
            onAbrir={() => abrirAnime(anime.pasta)}
            onMenu={(x, y) => setMenuAnime({ x, y, anime })}
          />
        ))}
      </div>
    )

  return (
    <div className="animate-rise-in mx-auto flex w-full max-w-[1500px] flex-col gap-5">
      <header className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-[240px] flex-1 flex-col">
          <h1 className="text-[26px] font-bold tracking-tight">Biblioteca</h1>
          <p className="text-[13.5px] text-muted-foreground">
            {animes.length} {animes.length === 1 ? 'título' : 'títulos'} · {recent.length}{' '}
            {recent.length === 1 ? 'episódio' : 'episódios'} ·{' '}
            {recent.reduce((s, e) => s + e.shotCount, 0).toLocaleString('pt-BR')} cenas
          </p>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Procurar anime, filme ou série…"
            className="h-10 w-64 rounded-lg border border-border bg-surface-sunken/80 pl-9 pr-8 text-[13.5px] outline-none placeholder:text-muted-foreground/70 focus:border-primary/60"
          />
          {busca && (
            <button
              type="button"
              onClick={() => setBusca('')}
              aria-label="Limpar busca"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
        {nFalta > 0 && (
          <Button
            className="h-10 gap-1.5"
            title="Passa pela Análise rápida os episódios que estão só cortados, de todos os animes. Você escolhe quais."
            onClick={() => setAnalisandoTudo(true)}
          >
            <ScanFace />
            Analisar o que falta
            <span className="rounded bg-primary/15 px-1.5 py-px text-[11px] font-semibold tabular-nums text-primary">
              {nFalta}
            </span>
          </Button>
        )}
        <Button
          className="h-10 gap-1.5"
          title="Apaga o vídeo original dos episódios que já foram cortados e reconhecidos. Os cortes ficam."
          onClick={() => setLiberando('')}
        >
          <HardDrive />
          Liberar espaço
        </Button>
        <Button
          variant="ghost"
          className="h-10 gap-1.5"
          title="Vê se os clipes de cada episódio são mesmo os dele, e conserta os que não forem. Leva perto de um minuto."
          onClick={() => setConferindo(true)}
        >
          <ShieldCheck />
          Conferir
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-10"
          aria-label="Atualizar pastas"
          disabled={religando}
          title="Atualizar pastas: procura de novo as pastas dos episódios — pra quando você mudou anime de pasta no Explorer. Nada é movido nem apagado."
          onClick={() => void atualizarBiblioteca()}
        >
          <RefreshCw className={cn(religando && 'animate-spin')} />
        </Button>
        <Button
          variant="ghost"
          className="h-10 gap-1.5"
          title="Abre um pacote de personagens exportado por outro AnCut: nomes, fotos de rosto e o reconhecimento de cada um. Só soma — nada daqui é apagado."
          onClick={() => void importarPersonagens()}
        >
          <Download />
          Importar personagens
        </Button>
      </header>

      {avisos}

      {/*
        EPISODIOS QUE SUMIRAM DO DISCO. Desde o motor 0.24.8 o motor procura
        sozinho antes de avisar (pasta que mudou de lugar e sobra de analise
        repetida, que era o caso da Apotecaria do FAAH). O que sobra aqui sumiu
        de verdade -- uma linha fina, que abre os detalhes no clique.
      */}
      {nSumidos > 0 && (
        <section className="rounded-lg border border-border/70 bg-surface/50 text-[12.5px]">
          <button
            type="button"
            onClick={() => setVerSumidos((v) => !v)}
            aria-expanded={verSumidos}
            className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-muted-foreground hover:text-foreground"
          >
            <FolderSearch className="size-4 shrink-0 text-warning" />
            <span className="flex-1">
              {nSumidos === 1
                ? '1 episódio do histórico não foi achado no disco'
                : `${nSumidos} episódios do histórico não foram achados no disco`}
            </span>
            <span className="text-primary">{verSumidos ? 'Esconder' : 'Ver qual'}</span>
            {verSumidos ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
          </button>
          {verSumidos && (
            <div className="flex flex-col gap-2 border-t border-border/60 px-3.5 py-3">
              <p className="max-w-[760px] leading-relaxed text-muted-foreground">
                O AnCut procurou nas pastas da Biblioteca e não achou. Se você moveu pra outro lugar, clique em
                “Procurar em outra pasta” e escolha onde está. Se apagou de propósito, tire da lista — nenhum
                arquivo é apagado.
              </p>
              {semPasta.map((ep) => {
                const rotulo = `${ep.animeTitle} · ${episodeLabel(ep.season, ep.episode, ep.kind, ep.titulo)}`
                return (
                  <div key={ep.episodeId} className="flex items-center gap-3 rounded-md bg-surface-sunken/70 px-3 py-2">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[13px] font-medium">{rotulo}</span>
                      <span className="truncate text-[11.5px] text-muted-foreground" title={ep.episodeRoot}>
                        Estava em {ep.episodeRoot}
                      </span>
                    </span>
                    <Button size="sm" variant="ghost" onClick={() => setExcluindo({ id: ep.episodeId, rotulo })}>
                      Tirar da lista
                    </Button>
                  </div>
                )
              })}
              <div>
                <Button size="sm" disabled={religando} onClick={() => void procurarEmOutraPasta()}>
                  <FolderSearch className={cn('size-4', religando && 'animate-pulse')} />
                  {religando ? 'Procurando…' : 'Procurar em outra pasta'}
                </Button>
              </div>
            </div>
          )}
        </section>
      )}

      {recent.length === 0 && orphans.length === 0 ? (
        <div className="grid min-h-[320px] place-items-center">
          <div className="flex max-w-[360px] flex-col items-center gap-2 text-center">
            <Clapperboard className="size-9 text-muted-foreground/50" />
            <p className="text-[15px] font-semibold">Biblioteca vazia</p>
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Corte um episódio ou um filme em “Novo corte”. Ele entra aqui com capa,
              organizado por título e temporada.
            </p>
            <Button variant="primary" className="mt-2" onClick={() => ir('novo')}>
              Novo corte
            </Button>
          </div>
        </div>
      ) : (
        <>
          {!buscando && recentes.length > 0 && (
            <section className="flex flex-col gap-1.5">
              <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground/80">
                Continuar de onde parou
              </h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-1.5">
                {recentes.map((ep) => (
                  <button
                    key={ep.episodeId}
                    type="button"
                    onClick={() => onOpen(ep.episodeId)}
                    title={`${ep.animeTitle} · ${episodeLabel(ep.season, ep.episode, ep.kind, ep.titulo)} · ${ep.shotCount} cenas`}
                    className="flex items-center gap-2.5 rounded-lg border border-transparent p-1.5 text-left transition-colors hover:border-border/70 hover:bg-surface/80"
                  >
                    <Capa url={ep.coverUrl} className="h-9 w-16 shrink-0 rounded-[5px]" />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-[13px] font-medium">{nomeDaPasta(ep)}</span>
                      <span className="truncate text-[11.5px] text-muted-foreground">
                        {episodeLabel(ep.season, ep.episode, ep.kind, ep.titulo)} · {quando(ep.processedAt)}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* A barra de ferramentas da grade: filtro, ordem e o tamanho. */}
          <div className="sticky top-0 z-10 -mx-2 flex flex-wrap items-center gap-3 rounded-xl bg-background/85 px-2 py-2 backdrop-blur">
            <Segmentado
              valor={filtro}
              onChange={setFiltro}
              opcoes={[
                { id: 'tudo', rotulo: 'Tudo', n: animes.length },
                { id: 'series', rotulo: 'Animes', n: animes.length - nFilmes },
                { id: 'filmes', rotulo: 'Filmes', n: nFilmes }
              ]}
            />
            <SeletorOrdem valor={ordem} opcoes={ORDENS} onChange={setOrdem} />
            <span className="flex-1" />
            {buscando && visiveis.length > 0 && (
              <Button
                size="sm"
                className="gap-1.5"
                title="Mudar o tipo (episódio, abertura, encerramento), o número e a pasta de tudo que apareceu na busca, de uma vez"
                onClick={() => setOrganizando(visiveis.flatMap((a) => a.temporadas.flatMap((t) => t.episodios)))}
              >
                <Shapes />
                Organizar o que apareceu
              </Button>
            )}
            <span className="text-[12px] text-muted-foreground">Clique direito num título pra fixar no topo</span>
            <TrocaVisao valor={visao} onChange={setVisao} />
          </div>

          {visiveis.length === 0 ? (
            <p className="py-8 text-center text-[13px] text-muted-foreground">
              {buscando ? `Nada com “${busca}”.` : 'Nada aqui ainda.'}
            </p>
          ) : (
            <>
              {naFrente.length > 0 && (
                <section className="flex flex-col gap-2.5">
                  <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-muted-foreground">
                    <Pin className="size-3.5" />
                    Fixados
                  </h2>
                  {grade(naFrente)}
                </section>
              )}
              {resto.length > 0 && (
                <section className="flex flex-col gap-2.5">
                  {naFrente.length > 0 && (
                    <h2 className="text-[13px] font-semibold text-muted-foreground">
                      {filtro === 'filmes' ? 'Filmes' : filtro === 'series' ? 'Animes' : 'Tudo no acervo'}
                    </h2>
                  )}
                  {grade(resto)}
                </section>
              )}
            </>
          )}
        </>
      )}

      {orphans.length > 0 && (
        <section className="mt-2 flex flex-col gap-2">
          <header className="flex items-center gap-2">
            <FolderSearch className="size-4 text-muted-foreground" />
            <h2 className="text-[14px] font-semibold">Pastas encontradas na saída</h2>
            <span className="text-[12px] text-muted-foreground">({orphans.length})</span>
          </header>
          <p className="text-[12.5px] leading-relaxed text-muted-foreground">
            Episódios que já foram analisados e continuam completos no disco, mas
            sumiram do histórico. Trazer de volta é leitura de arquivo — nada é
            cortado de novo.
          </p>
          {orphans.map((o) => (
            <div key={o.root} className="panel flex items-center gap-3 px-3.5 py-2.5" title={o.root}>
              <FolderSearch className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{o.anime}</span>
              <span className="tabular shrink-0 text-[12px] text-muted-foreground">
                {episodeLabel(o.season, o.episode, o.kind)}
              </span>
              <span className="tabular w-20 shrink-0 text-right text-[12px] text-muted-foreground/70">
                {o.shots} cenas
              </span>
              <Button size="sm" disabled={restoring !== ''} onClick={() => void restoreOrphan(o.root)}>
                {restoring === o.root ? 'Trazendo…' : 'Trazer de volta'}
              </Button>
            </div>
          ))}
        </section>
      )}

      {dialogos}
    </div>
  )
}

/** O nome que a Biblioteca mostra pro episódio: o da pasta do anime. */
function nomeDaPasta(ep: RecentEpisode): string {
  return pastaDoAnime(ep.episodeRoot).split(/[\\/]/).filter(Boolean).at(-1) || ep.animeTitle
}

/** O selo do canto da capa: quantas temporadas, filme ou B-roll. */
function seloDe(anime: Anime): string {
  const t = anime.temporadas.length
  return t === 0 && anime.broll.length > 0
    ? 'B-roll'
    : anime.filme
      ? 'Filme'
      : `${t} ${t === 1 ? 'temporada' : 'temporadas'}`
}

function resumoDe(anime: Anime): string {
  return [
    anime.episodios > 0 && `${anime.episodios} ${anime.episodios === 1 ? 'episódio' : 'episódios'}`,
    anime.broll.length > 0 && `${anime.broll.length} de B-roll`,
    `${anime.cenas.toLocaleString('pt-BR')} cenas`
  ]
    .filter(Boolean)
    .join(' · ')
}

interface PropsTitulo {
  anime: Anime
  fixado: boolean
  repescando: boolean
  onAbrir: () => void
  onMenu: (x: number, y: number) => void
}

function CartaoAnime({
  anime,
  compacto,
  fixado,
  repescando,
  onAbrir,
  onMenu
}: PropsTitulo & { compacto: boolean }): JSX.Element {
  const pct = anime.cenas ? Math.round((anime.marcadas / anime.cenas) * 100) : 0
  return (
    <button
      type="button"
      onClick={onAbrir}
      onContextMenu={(e) => {
        e.preventDefault()
        onMenu(e.clientX, e.clientY)
      }}
      title={anime.titulos.length > 1 ? `Títulos no histórico:\n${anime.titulos.join('\n')}` : anime.pasta}
      className="group flex flex-col overflow-hidden rounded-xl border border-border/70 bg-surface/80 text-left shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/40"
    >
      <span className="relative block">
        <Capa url={anime.capaUrl} className="aspect-video w-full" />
        {!compacto && (
          <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white">
            {seloDe(anime)}
          </span>
        )}
        {fixado && (
          <span className="absolute right-2 top-2 grid size-6 place-items-center rounded-full bg-black/70 text-primary" title="Fixado no topo">
            <Pin className="size-3.5" />
          </span>
        )}
        {repescando && (
          <span className="absolute bottom-2 right-2 grid size-7 place-items-center rounded-full bg-black/70 text-primary">
            <Loader2 className="size-4 animate-spin" />
          </span>
        )}
        {compacto && (
          // No compacto a barrinha vira a borda de baixo da capa.
          <BarraFina marcadas={anime.marcadas} cenas={anime.cenas} className="absolute inset-x-0 bottom-0 h-[3px] rounded-none bg-black/50" />
        )}
      </span>
      {compacto ? (
        <span className="flex flex-col px-2.5 pb-2 pt-1.5">
          <span className="truncate text-[13px] font-semibold">{anime.nome}</span>
          <span className="truncate text-[11.5px] text-muted-foreground">
            {anime.filme ? 'Filme' : `${anime.episodios || anime.broll.length} ${anime.episodios ? 'eps.' : 'B-roll'}`} ·{' '}
            {pct}%
          </span>
        </span>
      ) : (
        <span className="flex flex-col gap-1.5 px-3 pb-3 pt-2.5">
          <span className="truncate text-[14px] font-semibold">{anime.nome}</span>
          <span className="truncate text-[12px] text-muted-foreground">{resumoDe(anime)}</span>
          <Cobertura marcadas={anime.marcadas} cenas={anime.cenas} />
        </span>
      )}
    </button>
  )
}

/** Uma linha da vista em lista: tudo que o cartão diz, numa altura de 60 px. */
function LinhaAnime({ anime, fixado, repescando, onAbrir, onMenu }: PropsTitulo): JSX.Element {
  const pct = anime.cenas ? Math.round((anime.marcadas / anime.cenas) * 100) : 0
  return (
    <button
      type="button"
      onClick={onAbrir}
      onContextMenu={(e) => {
        e.preventDefault()
        onMenu(e.clientX, e.clientY)
      }}
      title={anime.pasta}
      className="group grid grid-cols-[96px_minmax(0,1fr)_minmax(0,280px)_150px_86px_16px] items-center gap-4 border-b border-border/50 px-3 py-2 text-left transition-colors last:border-b-0 hover:bg-surface-hover/60"
    >
      <Capa url={anime.capaUrl} className="aspect-video w-24 rounded-md" />
      <span className="flex min-w-0 flex-col">
        <span className="flex items-center gap-1.5 truncate text-[14px] font-semibold">
          {fixado && <Pin className="size-3.5 shrink-0 text-primary" />}
          <span className="truncate">{anime.nome}</span>
          {repescando && <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" />}
        </span>
        <span className="truncate text-[12px] text-muted-foreground">{seloDe(anime)}</span>
      </span>
      <span className="truncate text-[12.5px] text-muted-foreground">{resumoDe(anime)}</span>
      <span className="flex items-center gap-2">
        <BarraFina marcadas={anime.marcadas} cenas={anime.cenas} className="flex-1" />
        <span className="w-9 shrink-0 text-right text-[12px] tabular-nums text-muted-foreground">{pct}%</span>
      </span>
      <span className="text-right text-[12px] text-muted-foreground">{quando(anime.recente)}</span>
      <ChevronRight className="size-4 text-muted-foreground/60 group-hover:text-foreground" />
    </button>
  )
}
