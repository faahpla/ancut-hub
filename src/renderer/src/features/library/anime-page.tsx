import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Combine,
  Film,
  FolderOpen,
  HardDrive,
  Loader2,
  Move,
  ScanFace,
  Search,
  Shapes,
  Share2,
  Square,
  UserSearch,
  Wand2,
  X
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ContextMenu } from '@/components/ui/context-menu'
import { cn, episodeLabel } from '@/lib/utils'
import { useNav } from '@/stores/nav-store'
import type { CharacterEntry, RecentEpisode } from '@shared/types'
import { oQueFalta } from './analyze-missing-dialog'
import { todosOsEpisodios, type Anime } from './group-episodes'
import { Capa, Rosto } from './capa'
import { BarraFina, quando, SeletorOrdem, TrocaVisao, useLembrado, VISOES, type Visao } from './library-ui'

const ORDENS_EP = [
  ['numero', 'Número (do 1 em diante)'],
  ['numero-desc', 'Número (do último pro 1)'],
  ['recentes', 'Analisados por último'],
  ['menos', 'Menos personagens marcados'],
  ['cenas', 'Mais cenas']
] as const
type OrdemEp = (typeof ORDENS_EP)[number][0]

/**
 * O personagens começa fechado e abre no clique — pedido do FAAH (12/2026):
 * "quero que já nasça minimizada, eu que escolho". Aberto, mostra TODOS (não
 * só 10) e cada rosto leva pras cenas daquele personagem.
 */
let personagensAbertos = false

/**
 * A página de um anime (ou filme): capa, quanto dele já tem personagem
 * marcado, as ações com nome, os personagens e os episódios.
 *
 * Repaginada em 12/2026: o cabeçalho encolheu (a capa de 420 px empurrava os
 * episódios pra fora da tela), e os episódios ganharam busca, ordem e três
 * tamanhos — 43 episódios em cartões de 236 px eram rolagem demais pra achar
 * um.
 *
 * O que já existia continua igual por baixo: arrastar um episódio até a aba
 * de outra temporada move ele pra lá, o clique direito tem as opções do
 * episódio, e "Descobrir personagens" marca episódios pro Modo Descoberta em
 * sequência.
 */
export function AnimePage({
  anime,
  onVoltar,
  onOpen,
  podeJuntar,
  onJuntar,
  onMudarTemporada,
  onMenu,
  onDescobrir,
  onAnalisarFalta,
  onLiberar,
  onExportar,
  onRepescar,
  repescando,
  ocupado,
  onOrganizar,
  onBroll
}: {
  anime: Anime
  onVoltar: () => void
  onOpen: (episodeId: number) => void
  podeJuntar: boolean
  onJuntar: () => void
  onMudarTemporada: (alvo: { ids: number[]; rotulo: string; atual: number; destino?: number }) => void
  onMenu: (x: number, y: number, ep: RecentEpisode, temporada: number) => void
  onDescobrir: (eps: RecentEpisode[], modo?: 'descobrir' | 'reconhecer') => void
  /** Análise rápida em todo episódio só cortado deste anime. */
  onAnalisarFalta: () => void
  /** Apagar os vídeos originais dos episódios prontos deste anime. */
  onLiberar: () => void
  onExportar: () => void
  onRepescar: () => void
  repescando: boolean
  ocupado: boolean
  onOrganizar: () => void
  /** Passar episódios pra B-roll (o conserto dos trailers cortados como episódio). */
  onBroll: (ids: number[], rotulo: string) => void
}): JSX.Element {
  const abrirPersonagem = useNav((s) => s.abrirPersonagem)
  /** A aba aberta: o número da temporada, ou 'broll'. */
  const [temporada, setTemporada] = useState<number | 'broll'>(
    anime.temporadas[0]?.numero ?? 'broll'
  )
  const [alvoArrasto, setAlvoArrasto] = useState<number | null>(null)
  const [mais, setMais] = useState<{ x: number; y: number } | null>(null)
  const [gente, setGente] = useState<CharacterEntry[] | null>(null)
  const [verGente, setVerGente] = useState(personagensAbertos)
  const alternarGente = (): void => {
    personagensAbertos = !verGente
    setVerGente(!verGente)
  }
  const [ordem, setOrdem] = useLembrado<OrdemEp>(
    'ancut.anime.ordem',
    'numero',
    ORDENS_EP.map(([id]) => id)
  )
  const [visao, setVisao] = useLembrado<Visao>('ancut.anime.visao', 'compacto', VISOES)
  /** "Ir pra episódio": filtra por número ou nome, em todas as temporadas. */
  const [procura, setProcura] = useState('')

  /**
   * Marcando episódios pro Modo Descoberta em sequência. A sequência é de UM
   * anime: a tela de batismo sugere nomes a partir do elenco dele.
   */
  const [marcando, setMarcando] = useState(false)
  const [marcados, setMarcados] = useState<Set<number>>(new Set())
  const todos = useMemo(() => todosOsEpisodios(anime), [anime])
  const nFalta = useMemo(() => oQueFalta(anime).length, [anime])

  useEffect(() => {
    const existe =
      temporada === 'broll' ? anime.broll.length > 0 : anime.temporadas.some((t) => t.numero === temporada)
    if (!existe) setTemporada(anime.temporadas[0]?.numero ?? 'broll')
  }, [anime, temporada])

  useEffect(() => {
    let vivo = true
    void window.ancut.results.characters().then((r) => {
      if (!vivo || !r) return
      setGente(
        r.characters
          .map((c) => ({ c, n: c.byAnime?.find((x) => x.anime === anime.nome)?.shots ?? 0 }))
          .filter((x) => x.n > 0)
          .sort((a, b) => b.n - a.n)
          .map((x) => ({ ...x.c, shots: x.n }))
      )
    })
    return () => {
      vivo = false
    }
  }, [anime.nome])

  const naBroll = temporada === 'broll'
  const atual = naBroll
    ? undefined
    : (anime.temporadas.find((t) => t.numero === temporada) ?? anime.temporadas[0])
  const procurando = procura.trim() !== ''

  /** O que aparece: a aba aberta (ou a procura em todas), na ordem escolhida. */
  const lista = useMemo(() => {
    const alvo = procura.trim().toLowerCase().replace(/^e(p)?\s*/, '')
    const base = procurando
      ? todos.filter((e) => {
          const rotulo = episodeLabel(e.season, e.episode, e.kind, e.titulo).toLowerCase()
          return (
            rotulo.includes(procura.trim().toLowerCase()) ||
            String(e.episode) === alvo ||
            String(e.episode).padStart(2, '0') === alvo ||
            (e.titulo ?? '').toLowerCase().includes(alvo)
          )
        })
      : naBroll
        ? anime.broll
        : (atual?.episodios ?? [])
    const pct = (e: RecentEpisode): number => (e.shotCount ? (e.tagged ?? 0) / e.shotCount : 0)
    const ordenada = [...base]
    if (ordem === 'numero-desc') ordenada.reverse()
    else if (ordem === 'recentes') ordenada.sort((a, b) => (b.processedAt ?? '').localeCompare(a.processedAt ?? ''))
    else if (ordem === 'menos') ordenada.sort((a, b) => pct(a) - pct(b))
    else if (ordem === 'cenas') ordenada.sort((a, b) => b.shotCount - a.shotCount)
    return ordenada
  }, [procura, procurando, todos, naBroll, anime.broll, atual, ordem])

  const abas = anime.temporadas.length + (anime.broll.length > 0 ? 1 : 0)
  const resumo = [
    anime.temporadas.length > 0 &&
      `${anime.temporadas.length} ${anime.temporadas.length === 1 ? 'temporada' : 'temporadas'}`,
    anime.episodios > 0 && `${anime.episodios} ${anime.episodios === 1 ? 'episódio' : 'episódios'}`,
    anime.broll.length > 0 && `${anime.broll.length} de B-roll`,
    `${anime.cenas.toLocaleString('pt-BR')} cenas`
  ].filter(Boolean)
  const semNinguem = anime.cenas - anime.marcadas
  const pct = anime.cenas ? Math.round((anime.marcadas / anime.cenas) * 100) : 0

  const alternarMarcado = (id: number): void =>
    setMarcados((a) => {
      const n = new Set(a)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const sairDaMarcacao = (): void => {
    setMarcando(false)
    setMarcados(new Set())
  }

  const verPersonagem = (p: CharacterEntry): void =>
    abrirPersonagem({ nome: p.name, anime: anime.nome, voltarPara: anime.pasta })

  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Caminho" className="flex items-center gap-1.5 text-[13.5px] text-muted-foreground">
        <button type="button" onClick={onVoltar} className="text-primary hover:underline">
          Biblioteca
        </button>
        <ChevronRight className="size-3.5" />
        <span className="truncate text-foreground/90">{anime.nome}</span>
      </nav>

      <section className="flex flex-wrap items-start gap-6">
        <Capa url={anime.capaUrl} className="aspect-video w-[300px] max-w-full shrink-0 rounded-xl shadow-elevated" />
        <div className="flex min-w-[340px] flex-1 flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h1 className="text-[26px] font-bold leading-tight tracking-tight">{anime.nome}</h1>
            <p className="text-[13.5px] text-muted-foreground">
              {resumo.join(' · ')}
              {gente && gente.length > 0 && ` · ${gente.length} ${gente.length === 1 ? 'personagem' : 'personagens'}`}
              {anime.titulos.length > 1 && (
                <span title={anime.titulos.join('\n')}> · {anime.titulos.length} títulos no histórico</span>
              )}
            </p>
          </div>

          <div className="flex max-w-[560px] flex-col gap-1.5">
            <div className="flex flex-wrap justify-between gap-2 text-[13px]">
              <span>
                <span className="font-semibold">{pct}%</span>{' '}
                <span className="text-muted-foreground">das cenas têm personagem marcado</span>
              </span>
              {semNinguem > 0 && (
                <span className="text-warning">{semNinguem.toLocaleString('pt-BR')} sem ninguém</span>
              )}
            </div>
            <BarraFina marcadas={anime.marcadas} cenas={anime.cenas} className="h-[6px]" />
          </div>

          <div className="flex flex-wrap gap-2">
            {/* Com episódio só cortado, o próximo passo é analisar: o verde é dele. */}
            {nFalta > 0 && (
              <Button
                variant="primary"
                className="gap-2"
                onClick={onAnalisarFalta}
                title="Passa a Análise rápida em todos os episódios que estão só cortados, um depois do outro."
              >
                <ScanFace />
                Analisar o que falta ({nFalta})
              </Button>
            )}
            <Button
              variant={nFalta > 0 ? 'secondary' : 'primary'}
              className="gap-2"
              disabled={ocupado}
              onClick={onRepescar}
              title="Procura personagem nas cenas que ficaram sem ninguém: compara com quem já está marcado e só marca quando as duas IAs concordam. O que não tiver certeza vira palpite."
            >
              {repescando ? <Loader2 className="animate-spin" /> : <UserSearch />}
              Achar quem ficou sem marca
            </Button>
            <Button
              variant={marcando ? 'primary' : 'secondary'}
              className="gap-2"
              title="Marque episódios pra identificar um depois do outro no Modo Descoberta: o app junta os rostos e você dá os nomes."
              onClick={() => (marcando ? sairDaMarcacao() : setMarcando(true))}
            >
              <Wand2 />
              Descobrir personagens
            </Button>
            <Button
              className="gap-2"
              title="Um .zip com os nomes, as fotos de rosto e o reconhecimento de cada personagem, pra outra pessoa importar no AnCut dela"
              onClick={onExportar}
            >
              <Share2 />
              Exportar personagens
            </Button>
            <Button className="gap-2" title={anime.pasta} onClick={() => void window.ancut.shell.reveal(anime.pasta)}>
              <FolderOpen />
              Abrir pasta
            </Button>
            <Button
              className="gap-1.5"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                setMais({ x: r.left, y: r.bottom + 4 })
              }}
            >
              Mais
              <ChevronDown />
            </Button>
          </div>
        </div>
      </section>

      {gente && gente.length > 0 && (
        <section className="rounded-xl border border-border/70 bg-surface/60">
          <button
            type="button"
            onClick={alternarGente}
            aria-expanded={verGente}
            className="flex w-full items-center gap-3 px-4 py-2.5 text-left"
          >
            <ChevronRight
              className={cn('size-4 shrink-0 text-muted-foreground transition-transform', verGente && 'rotate-90')}
            />
            <span className="text-[14.5px] font-semibold">Personagens</span>
            <span className="text-[12.5px] text-muted-foreground">{gente.length}</span>
            {!verGente && (
              <span className="flex -space-x-2">
                {gente.slice(0, 8).map((p) => (
                  <span key={p.name} className="rounded-full ring-2 ring-background" title={p.name}>
                    <Rosto url={p.avatarUrl} nome={p.name} tamanho={26} />
                  </span>
                ))}
              </span>
            )}
            <span className="flex-1" />
            <span className="text-[12.5px] text-primary">{verGente ? 'Esconder' : 'Mostrar'}</span>
          </button>
          {verGente && (
            <div className="flex flex-wrap gap-2 border-t border-border/60 px-4 pb-4 pt-3">
              {gente.map((p) => (
                <button
                  type="button"
                  key={p.name}
                  onClick={() => verPersonagem(p)}
                  className="flex items-center gap-2.5 rounded-full border border-border/70 bg-surface/80 py-1 pl-1 pr-3.5 text-left transition-colors hover:border-primary/50 hover:bg-surface-hover"
                  title={`Ver as ${p.shots} cenas de ${p.name}${p.aliases.length ? ` (também: ${p.aliases.join(', ')})` : ''}`}
                >
                  <Rosto url={p.avatarUrl} nome={p.name} tamanho={32} />
                  <span className="flex flex-col leading-tight">
                    <span className="text-[13px] font-semibold">{p.name}</span>
                    <span className="text-[11px] text-muted-foreground">{p.shots} cenas</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-[16px] font-semibold">
            {anime.temporadas.length === 0 ? 'B-roll' : anime.filme ? 'Arquivos' : 'Episódios'}
          </h2>
          {abas > 1 && !procurando && (
            <div className="inline-flex flex-wrap gap-0.5 rounded-lg border border-border/70 bg-surface-sunken/70 p-0.5">
              {anime.temporadas.map((t) => (
                <button
                  key={t.numero}
                  type="button"
                  onClick={() => setTemporada(t.numero)}
                  // Soltar um episódio aqui move ele PRA ESTA temporada.
                  onDragOver={(e) => {
                    if (!e.dataTransfer.types.includes('application/x-ancut-episodio')) return
                    e.preventDefault()
                    setAlvoArrasto(t.numero)
                  }}
                  onDragLeave={() => setAlvoArrasto(null)}
                  onDrop={(e) => {
                    e.preventDefault()
                    setAlvoArrasto(null)
                    const cru = e.dataTransfer.getData('application/x-ancut-episodio')
                    if (!cru) return
                    const info = JSON.parse(cru) as { id: number; rotulo: string; season: number }
                    if (info.season === t.numero) return
                    onMudarTemporada({ ids: [info.id], rotulo: info.rotulo, atual: info.season, destino: t.numero })
                  }}
                  className={cn(
                    'h-8 rounded-md px-3 text-[13px] font-semibold transition-colors',
                    temporada === t.numero ? 'bg-surface-hover text-foreground' : 'text-muted-foreground hover:text-foreground',
                    alvoArrasto === t.numero && 'bg-primary/20 text-primary ring-1 ring-primary/50'
                  )}
                >
                  Temporada {t.numero} <span className="font-medium text-muted-foreground">{t.episodios.length}</span>
                </button>
              ))}
              {anime.broll.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTemporada('broll')}
                  title="Trailers, gameplay e teasers baixados pra edição"
                  className={cn(
                    'flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-semibold transition-colors',
                    naBroll ? 'bg-surface-hover text-foreground' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Film className="size-3.5" />
                  B-roll <span className="font-medium text-muted-foreground">{anime.broll.length}</span>
                </button>
              )}
            </div>
          )}
          <span className="flex-1" />
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={procura}
              onChange={(e) => setProcura(e.target.value)}
              placeholder="Ir pro episódio… (ex.: 44)"
              className="h-9 w-52 rounded-lg border border-border bg-surface-sunken/80 pl-8 pr-7 text-[13px] outline-none placeholder:text-muted-foreground/70 focus:border-primary/60"
            />
            {procura && (
              <button
                type="button"
                onClick={() => setProcura('')}
                aria-label="Limpar"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          <SeletorOrdem valor={ordem} opcoes={ORDENS_EP} onChange={setOrdem} />
          <TrocaVisao valor={visao} onChange={setVisao} />
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[12px] text-muted-foreground">
          <span>
            {procurando
              ? `${lista.length} ${lista.length === 1 ? 'encontrado' : 'encontrados'} em todas as abas`
              : naBroll
                ? 'Clique direito num vídeo pra mais opções'
                : anime.temporadas.length > 1
                  ? 'Arraste um episódio até outra temporada pra mover · clique direito pra mais opções'
                  : 'Clique direito num episódio pra mais opções'}
          </span>
          {atual && !procurando && (
            <button
              type="button"
              title={`Mudar a temporada destes ${atual.episodios.length} episódios`}
              onClick={() =>
                onMudarTemporada({
                  ids: atual.episodios.map((e) => e.episodeId),
                  rotulo: `Temporada ${atual.numero} inteira (${atual.episodios.length} episódios)`,
                  atual: atual.numero
                })
              }
              className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 hover:bg-surface-hover hover:text-foreground"
            >
              <Move className="size-3.5" />
              Mudar a temporada inteira
            </button>
          )}
        </div>

        {lista.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-muted-foreground">
            {procurando ? `Nenhum episódio com “${procura}”.` : 'Nada nesta aba.'}
          </p>
        ) : visao === 'lista' ? (
          <div className="flex flex-col overflow-hidden rounded-xl border border-border/70 bg-surface/60">
            {lista.map((ep) => (
              <EpisodioItem
                key={ep.episodeId}
                modo="lista"
                ep={ep}
                temporada={ep.season}
                onOpen={onOpen}
                onMenu={onMenu}
                marcado={marcando ? marcados.has(ep.episodeId) : undefined}
                onMarcar={() => alternarMarcado(ep.episodeId)}
              />
            ))}
          </div>
        ) : (
          <div
            className={cn(
              'grid',
              visao === 'compacto'
                ? 'grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5'
                : 'grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4'
            )}
          >
            {lista.map((ep) => (
              <EpisodioItem
                key={ep.episodeId}
                modo={visao}
                ep={ep}
                temporada={ep.season}
                onOpen={onOpen}
                onMenu={onMenu}
                marcado={marcando ? marcados.has(ep.episodeId) : undefined}
                onMarcar={() => alternarMarcado(ep.episodeId)}
              />
            ))}
          </div>
        )}
      </section>

      {marcando && (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-xl border border-primary/40 bg-surface-elevated/95 px-4 py-3 shadow-elevated backdrop-blur">
          <Wand2 className="size-4 shrink-0 text-primary" />
          <span className="text-[13px]">
            {marcados.size === 0
              ? 'Clique nos episódios pra marcar'
              : `${marcados.size} ${marcados.size === 1 ? 'marcado' : 'marcados'}`}
          </span>
          <button
            type="button"
            className="text-[12.5px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            onClick={() =>
              setMarcados(marcados.size === todos.length ? new Set() : new Set(todos.map((e) => e.episodeId)))
            }
          >
            {marcados.size === todos.length ? 'Desmarcar todos' : 'Marcar todos (todas as abas)'}
          </button>
          <span className="flex-1" />
          <Button size="sm" variant="ghost" onClick={sairDaMarcacao}>
            Cancelar
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="gap-1.5"
            disabled={marcados.size === 0}
            title="Marca sozinho quem o app já conhece (AniList e quem você batizou no Modo Descoberta), sem parar em nenhum episódio. Soma com o que já está marcado."
            onClick={() => {
              onDescobrir(todos.filter((e) => marcados.has(e.episodeId)), 'reconhecer')
              sairDaMarcacao()
            }}
          >
            <ScanFace />
            Análise rápida
          </Button>
          <Button
            size="sm"
            variant="primary"
            className="gap-1.5"
            disabled={marcados.size === 0}
            title="Junta os rostos de cada episódio e pede os nomes. Na fila, só para quando aparece gente nova."
            onClick={() => {
              // Na ordem do anime, não na ordem em que foram clicados.
              onDescobrir(todos.filter((e) => marcados.has(e.episodeId)))
              sairDaMarcacao()
            }}
          >
            <Wand2 />
            Modo Descoberta em {marcados.size || ''} {marcados.size === 1 ? 'episódio' : 'episódios'}
          </Button>
        </div>
      )}

      {mais && (
        <ContextMenu
          x={mais.x}
          y={mais.y}
          onClose={() => setMais(null)}
          items={[
            ...(podeJuntar
              ? [{ label: 'Juntar com outra pasta…', icon: Combine, onSelect: onJuntar }]
              : []),
            { label: 'Liberar espaço (apagar os vídeos originais)…', icon: HardDrive, onSelect: onLiberar },
            { label: 'Organizar os episódios (tipo, número, pasta)…', icon: Shapes, onSelect: onOrganizar },
            ...(anime.episodios > 0
              ? [
                  {
                    label: 'Passar episódios pra B-roll…',
                    icon: Film,
                    onSelect: () =>
                      onBroll(
                        anime.temporadas.flatMap((t) => t.episodios.map((e) => e.episodeId)),
                        `Os ${anime.episodios} episódios de “${anime.nome}”`
                      )
                  }
                ]
              : [])
          ]}
        />
      )}
    </div>
  )
}

/** Um episódio, em cartão grande, capa pequena ou linha de lista. */
function EpisodioItem({
  modo,
  ep,
  temporada,
  onOpen,
  onMenu,
  marcado,
  onMarcar
}: {
  modo: Visao
  ep: RecentEpisode
  temporada: number
  onOpen: (episodeId: number) => void
  onMenu: (x: number, y: number, ep: RecentEpisode, temporada: number) => void
  /** Definido só no modo de marcação — aí o clique marca em vez de abrir. */
  marcado?: boolean
  onMarcar: () => void
}): JSX.Element {
  const broll = ep.kind === 'BROLL'
  const rotulo = episodeLabel(ep.season, ep.episode, ep.kind, ep.titulo)
  const curto = broll ? `B-roll ${String(ep.episode).padStart(2, '0')}` : rotulo
  const marcando = marcado !== undefined
  const pct = ep.shotCount ? Math.round(((ep.tagged ?? 0) / ep.shotCount) * 100) : 0
  const corPct = pct >= 60 ? 'text-primary' : pct > 0 ? 'text-warning' : 'text-muted-foreground'

  const comum = {
    type: 'button' as const,
    onClick: () => (marcando ? onMarcar() : onOpen(ep.episodeId)),
    title: marcando
      ? 'Clique pra marcar ou desmarcar'
      : broll
        ? rotulo
        : `${rotulo} · ${ep.shotCount} cenas — arraste até outra temporada pra mover`,
    draggable: !marcando && !broll,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault()
      onMenu(e.clientX, e.clientY, ep, temporada)
    },
    // Arrasto interno da tela (mover de temporada), não de arquivo pro
    // Windows: tipo próprio pra a aba saber que o que vem é um episódio.
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData('application/x-ancut-episodio', JSON.stringify({ id: ep.episodeId, rotulo, season: temporada }))
      e.dataTransfer.effectAllowed = 'move'
    }
  }
  const caixa = marcando ? (
    <span className="grid size-6 shrink-0 place-items-center rounded-md bg-black/70">
      {marcado ? <CheckSquare className="size-4 text-primary" /> : <Square className="size-4 text-white/80" />}
    </span>
  ) : null
  const borda = marcando
    ? marcado
      ? 'border-primary ring-2 ring-primary/40'
      : 'border-border/70 hover:border-muted'
    : 'border-border/70 hover:border-primary/40'

  if (modo === 'lista') {
    return (
      <button
        {...comum}
        className={cn(
          'group grid grid-cols-[auto_80px_minmax(0,1fr)_90px_150px_80px] items-center gap-4 border-b border-border/50 px-3 py-1.5 text-left transition-colors last:border-b-0 hover:bg-surface-hover/60',
          marcado && 'bg-primary/10'
        )}
      >
        {caixa ?? <span />}
        <Capa url={ep.coverUrl} className="aspect-video w-20 rounded" />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-[13.5px] font-semibold">{broll ? ep.titulo || curto : rotulo}</span>
          {broll && <span className="truncate text-[11.5px] text-muted-foreground">{curto}</span>}
        </span>
        <span className="text-right text-[12.5px] tabular-nums text-muted-foreground">{ep.shotCount} cenas</span>
        <span className="flex items-center gap-2">
          <BarraFina marcadas={ep.tagged ?? 0} cenas={ep.shotCount} className="flex-1" />
          <span className={cn('w-16 shrink-0 text-right text-[12px]', corPct)}>
            {ep.tagged ? `${pct}%` : 'só cortado'}
          </span>
        </span>
        <span className="text-right text-[12px] text-muted-foreground">{quando(ep.processedAt)}</span>
      </button>
    )
  }

  const compacto = modo === 'compacto'
  return (
    <button
      {...comum}
      className={cn(
        'group flex flex-col overflow-hidden rounded-xl border bg-surface/80 text-left transition-all',
        borda,
        !marcando && 'hover:-translate-y-0.5'
      )}
    >
      <span className="relative block">
        <Capa url={ep.coverUrl} className="aspect-video w-full" />
        <span
          className={cn(
            'absolute bottom-1.5 left-1.5 rounded-md bg-black/75 font-bold text-white',
            compacto ? 'px-1.5 py-px text-[11px]' : 'px-2 py-0.5 text-[12px]'
          )}
        >
          {curto}
        </span>
        {caixa && <span className="absolute right-1.5 top-1.5">{caixa}</span>}
        {compacto && (
          <BarraFina
            marcadas={ep.tagged ?? 0}
            cenas={ep.shotCount}
            className="absolute inset-x-0 bottom-0 h-[3px] rounded-none bg-black/50"
          />
        )}
      </span>
      {broll && !compacto && (
        <span className="line-clamp-2 px-3 pt-2.5 text-[13px] font-semibold leading-snug">{rotulo}</span>
      )}
      <span
        className={cn(
          'flex items-center justify-between gap-2',
          compacto ? 'px-2 py-1.5 text-[11px]' : 'px-3 py-2.5 text-[12px]'
        )}
      >
        <span className="truncate text-muted-foreground">
          {compacto && broll ? ep.titulo || `${ep.shotCount} cenas` : `${ep.shotCount} cenas`}
        </span>
        <span className={cn('shrink-0', corPct)}>
          {ep.tagged ? (compacto ? `${pct}%` : `${pct}% com personagem`) : 'só cortado'}
        </span>
      </span>
    </button>
  )
}
