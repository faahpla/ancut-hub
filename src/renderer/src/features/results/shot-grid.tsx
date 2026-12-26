import {
  Check,
  Combine,
  FolderOpen,
  Loader2,
  MessageSquare,
  PlayCircle,
  SquareCheck,
  Star,
  Tag,
  Trash2,
  UserRoundSearch,
  UserX
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ContextMenu } from '@/components/ui/context-menu'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { useCorrecaoStore, type Personagem } from '@/stores/correcao-store'
import { useReforcoStore } from '@/stores/reforco-store'
import { diskPath, mediaUrl, useResultsStore } from '@/stores/results-store'
import { cn } from '@/lib/utils'
import { HoverPreview } from './hover-preview'
import { TagCharacterDialog } from '@/features/library/tag-character-dialog'
import type { CharacterEntry, ShotRow } from '@shared/types'

/**
 * Grade de cenas. O controle de escala é uma variável CSS na grade —
 * `repeat(auto-fill, minmax(<largura>, 1fr))` reflui sozinho e o número de
 * colunas sai da largura disponível, sem cálculo manual.
 */
export function ShotGrid(): JSX.Element {
  const {
    shots,
    loadingShots,
    results,
    selectedCharacter,
    mediaPrefix,
    activeShot,
    setActiveShot,
    cardWidth,
    setCardWidth,
    selection,
    toggleSelected,
    clearSelection,
    selectAll,
    toggleFavorite,
    mergeSelected,
    deleteSelected,
    lastTrashDir,
    merging,
    refresh
  } = useResultsStore()
  const [confirmar, setConfirmar] = useState<'mesclar' | 'excluir' | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; shot: ShotRow } | null>(null)
  /** Cenas que vão receber o nome, quando o diálogo está aberto. */
  const [marcando, setMarcando] = useState<number[] | null>(null)
  /**
   * O elenco do acervo, buscado só quando o diálogo abre.
   *
   * Não pode vir junto com o episódio: é mais uma abertura do processo do
   * motor, e o custo apareceria em toda vez que alguém abre um resultado —
   * inclusive quem nunca vai marcar ninguém.
   */
  const [elenco, setElenco] = useState<CharacterEntry[] | null>(null)

  /** As cenas de `marcando` saem deste personagem ("É outro personagem"). */
  const [saindoDe, setSaindoDe] = useState<Personagem | null>(null)
  const tirar = useCorrecaoStore((s) => s.tirar)
  const corrigido = useReforcoStore((s) => s.corrigido)

  const raiz = results?.episodeRoot ?? ''
  const episodeId = results?.episodeId ?? 0
  /** O personagem da lista aberta — "Todas as cenas" e a pilha do resto não
   *  são de ninguém, e ali não há de quem tirar. */
  const dono: Personagem | null =
    selectedCharacter && selectedCharacter.id > 0
      ? { id: selectedCharacter.id, nome: selectedCharacter.name }
      : null

  /** "Não é o Nozel": vale pras marcadas, ou só pra esta cena. */
  const naoE = (shot: ShotRow | null): void => {
    if (!dono) return
    const alvos = !shot || selection.includes(shot.id) ? alvosDoDelete() : [shot.id]
    void tirar(alvos, dono, episodeId)
  }

  /**
   * O que o Delete apaga: o marcado, ou — se nada estiver marcado — a cena que
   * está no player.
   *
   * Sem essa segunda metade o atalho seria inútil no caso mais comum: clicar
   * na cena, ver que não presta, apagar. Exigir marcar antes transformaria um
   * gesto em três.
   */
  const alvosDoDelete = (): number[] =>
    selection.length > 0 ? selection : activeShot ? [activeShot.id] : []

  /**
   * Abre a escolha de personagem para estas cenas.
   *
   * Mesma regra do Excluir: age no que está marcado, e se a cena do menu não
   * estiver marcada, age só nela — marcar 40 cenas porque o menu abriu sobre
   * uma delas seria a mesma surpresa cara.
   */
  const abrirMarcacao = (shot: ShotRow, de: Personagem | null = null): void => {
    setSaindoDe(de)
    setMarcando(selection.includes(shot.id) ? selection : [shot.id])
    if (elenco === null) {
      void window.ancut.results.characters().then((r) => setElenco(r?.characters ?? []))
    }
  }

  const marcarPersonagem = async (c: CharacterEntry): Promise<void> => {
    const alvos = marcando ?? []
    setMarcando(null)
    if (alvos.length === 0) return
    if (saindoDe) {
      void tirar(alvos, saindoDe, episodeId, { id: c.ids[0], nome: c.name })
      return
    }
    corrigido(episodeId)
    // Uma chamada só pras N cenas — ver `python-service.tagShot`.
    await window.ancut.results.tagShot(alvos, c.ids[0])
    clearSelection()
    // Recarrega porque a cena SAI da lista quando ela é a "Sem personagem":
    // remendar na mão deixaria o card de algo que já não pertence ali.
    await refresh()
  }

  /**
   * Aceita o palpite da repescagem ("Lucy?") de uma cena sem ninguém. Com
   * cenas marcadas, aceita o palpite de cada uma delas que tiver um — é o
   * jeito de limpar a lista "Sem personagem" de uma vez.
   */
  const aceitarPalpite = async (shot: ShotRow): Promise<void> => {
    const alvos = selection.includes(shot.id)
      ? shots.filter((s) => selection.includes(s.id) && s.sugestao)
      : [shot]
    const porPersonagem = new Map<number, number[]>()
    for (const s of alvos) {
      if (!s.sugestao) continue
      porPersonagem.set(s.sugestao.id, [...(porPersonagem.get(s.sugestao.id) ?? []), s.id])
    }
    for (const [cid, ids] of porPersonagem) {
      await window.ancut.results.tagShot(ids, cid)
    }
    corrigido(episodeId)
    clearSelection()
    await refresh()
  }

  /** Marca com um personagem que ainda não existe — criado pelo nome. */
  const marcarNovo = async (nome: string): Promise<void> => {
    const alvos = marcando ?? []
    setMarcando(null)
    if (alvos.length === 0) return
    if (saindoDe) {
      setElenco(null)
      void tirar(alvos, saindoDe, episodeId, { nome })
      return
    }
    corrigido(episodeId)
    await window.ancut.results.tagShotNew(alvos, nome)
    // O índice de personagens mudou (entrou um nome novo): relê da próxima vez.
    setElenco(null)
    clearSelection()
    await refresh()
  }

  /**
   * Atalhos de teclado da grade.
   *
   * No `window`, e não num container com foco: a pessoa acabou de clicar num
   * card, e o foco pode estar em qualquer lugar. O guarda de digitação é o que
   * torna isso seguro — sem ele, apertar "m" no campo de busca abriria o
   * diálogo de mesclar.
   */
  useEffect(() => {
    const tecla = (e: KeyboardEvent): void => {
      const alvo = e.target as HTMLElement | null
      const digitando =
        alvo instanceof HTMLElement &&
        (alvo.isContentEditable ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName))
      // Com um diálogo aberto, quem manda é ele: Delete ali dentro não pode
      // abrir um segundo diálogo por cima do primeiro.
      if (digitando || confirmar !== null || merging) return
      if (document.querySelector('[role="dialog"]')) return

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (alvosDoDelete().length === 0) return
        e.preventDefault()
        setConfirmar('excluir')
        return
      }
      if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.altKey) {
        if (selection.length < 2) return
        e.preventDefault()
        setConfirmar('mesclar')
        return
      }
      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.altKey) {
        // Favorita o que estiver marcado; sem marcação, a cena do player —
        // mesma regra do Delete, pra os dois atalhos não terem lógicas
        // diferentes de "no que isso age".
        const alvos = alvosDoDelete()
        if (alvos.length === 0) return
        e.preventDefault()
        alvos.forEach((id) => void toggleFavorite(id))
        return
      }
      if ((e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.altKey) {
        if (!dono || alvosDoDelete().length === 0) return
        e.preventDefault()
        naoE(null)
        return
      }
      if (e.key === 'Escape' && selection.length > 0) {
        e.preventDefault()
        clearSelection()
        return
      }
      if (e.key === 'a' && e.ctrlKey) {
        e.preventDefault()
        // Marca tudo que está na lista atual — a do personagem aberto, não o
        // episódio inteiro. Numa atualização só: ver `selectAll` no store.
        selectAll()
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, activeShot, shots, confirmar, merging, selectedCharacter])

  /**
   * Arrasta o clipe pra fora do app.
   *
   * Se a cena estiver marcada, vão TODAS as marcadas — arrastar uma de um
   * grupo que você acabou de selecionar quase nunca é o que se quer, e a
   * seleção já é o gesto de "estas aqui" no resto da tela.
   */
  const arrastar = (shot: ShotRow): void => {
    const alvos =
      selection.includes(shot.id) && selection.length > 1
        ? shots.filter((s) => selection.includes(s.id))
        : [shot]
    const arquivos = alvos
      .map((s) => diskPath(raiz, s.file))
      .filter((p): p is string => p !== null)
    if (arquivos.length === 0) return
    window.ancut.shell.startDrag(arquivos, diskPath(raiz, shot.keyframe))
  }

  return (
    <div className="panel flex min-h-0 flex-col overflow-hidden">
      <header className="flex items-center gap-3 px-3.5 pb-2 pt-3">
        <h2 className="truncate text-[13px] font-semibold">
          {selectedCharacter ? selectedCharacter.name : 'Cenas'}
          {selectedCharacter && (
            <span className="ml-2 font-normal text-muted-foreground">
              {shots.length} cenas
            </span>
          )}
        </h2>
        <span className="flex-1" />
        {/* Atalho que ninguém sabe que existe não serve. Fica discreto, mas
            fica — é o único lugar onde a pessoa vai passar o olho. */}
        {shots.length > 0 && (
          <span className="hidden items-center gap-2 whitespace-nowrap text-[10.5px] text-muted-foreground/60 min-[1560px]:flex">
            <Atalho tecla="Del" oque="excluir" />
            <Atalho tecla="F" oque="favoritar" />
            {dono && <Atalho tecla="N" oque={`não é ${dono.nome}`} />}
            <Atalho tecla="M" oque="mesclar" />
            <Atalho tecla="Ctrl+clique" oque="marcar" />
            <Atalho tecla="Shift" oque="intervalo" />
            <Atalho tecla="Ctrl+A" oque="marcar tudo" />
            <Atalho tecla="Esc" oque="limpar" />
          </span>
        )}
        <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
          Escala
          <input
            type="range"
            min={130}
            max={340}
            step={10}
            value={cardWidth}
            onChange={(e) => setCardWidth(Number(e.target.value))}
            className="h-1 w-24 cursor-pointer appearance-none rounded-full bg-muted accent-primary"
          />
        </label>
      </header>

      {selection.length > 0 && (
        <div className="mx-3 mb-2 flex shrink-0 items-center gap-2 rounded-md border border-primary/30 bg-primary/[0.08] px-3 py-2">
          <span className="text-[12.5px] font-semibold text-primary">
            {selection.length} {selection.length === 1 ? 'cena marcada' : 'cenas marcadas'}
          </span>
          <span className="text-[11.5px] text-muted-foreground">
            {selection.length < 2
              ? 'marque mais uma pra poder mesclar'
              : 'mesclar junta tudo num clipe só, em ordem cronológica'}
          </span>
          <span className="flex-1" />
          <Button size="sm" variant="ghost" onClick={clearSelection} disabled={merging}>
            Limpar
          </Button>
          {dono && (
            <Button size="sm" className="gap-1.5" disabled={merging} onClick={() => naoE(null)}>
              <UserX />
              Não é {dono.nome}
            </Button>
          )}
          <Button
            size="sm"
            variant="danger"
            className="gap-1.5"
            disabled={merging}
            onClick={() => setConfirmar('excluir')}
          >
            <Trash2 />
            Excluir
          </Button>
          <Button
            size="sm"
            variant="primary"
            className="gap-1.5"
            disabled={selection.length < 2 || merging}
            onClick={() => setConfirmar('mesclar')}
          >
            {merging ? <Loader2 className="animate-spin" /> : <Combine />}
            Mesclar
          </Button>
        </div>
      )}

      <Dialog open={confirmar !== null} onOpenChange={() => setConfirmar(null)}>
        {confirmar === 'mesclar' && (
          <DialogContent
            title={`Mesclar ${selection.length} cenas num clipe só?`}
            description="Os pedaços saem da pasta shots e o clipe mesclado toma o lugar deles."
            onClose={() => setConfirmar(null)}
            footer={
              <>
                <Button variant="ghost" onClick={() => setConfirmar(null)}>
                  Cancelar
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    setConfirmar(null)
                    void mergeSelected()
                  }}
                >
                  Mesclar
                </Button>
              </>
            }
          >
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">
              As pastas dos personagens não são tocadas — os pedaços continuam
              lá, então nada se perde de verdade.
            </p>
          </DialogContent>
        )}

        {confirmar === 'excluir' && (
          <DialogContent
            title={
              alvosDoDelete().length === 1
                ? 'Excluir esta cena?'
                : `Excluir ${alvosDoDelete().length} cenas?`
            }
            description="O clipe sai das pastas e vai pra lixeira do episódio."
            onClose={() => setConfirmar(null)}
            footer={
              <>
                <Button variant="ghost" onClick={() => setConfirmar(null)}>
                  Cancelar
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    const alvos = alvosDoDelete()
                    setConfirmar(null)
                    void deleteSelected(alvos)
                  }}
                >
                  Mandar pra lixeira
                </Button>
              </>
            }
          >
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">
              Some da pasta shots, das pastas dos personagens e das duplas,
              junto com o keyframe. O arquivo em si não é destruído: vai pra
              uma pasta <span className="font-medium">_lixeira</span> datada,
              dentro do episódio — dá pra arrastar de volta pelo Explorer se
              você mudar de ideia.
            </p>
          </DialogContent>
        )}
      </Dialog>

      {lastTrashDir && (
        <div className="mx-3 mb-2 flex items-center gap-2 rounded-md border border-border bg-surface-hover/50 px-3 py-1.5">
          <Trash2 className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="flex-1 truncate text-[12px] text-muted-foreground">
            As cenas excluídas foram pra lixeira do episódio.
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void window.ancut.shell.reveal(lastTrashDir)}
          >
            Abrir lixeira
          </Button>
        </div>
      )}

      <div className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-3">
        {loadingShots ? (
          <div className="grid h-full place-items-center">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : shots.length === 0 ? (
          <div className="grid h-full place-items-center text-[13px] text-muted-foreground">
            Nenhuma cena para este personagem.
          </div>
        ) : (
          <div
            className="grid gap-2.5"
            style={{
              gridTemplateColumns: `repeat(auto-fill, minmax(${cardWidth}px, 1fr))`
            }}
          >
            {shots.map((shot) => (
              <ShotCard
                key={shot.id}
                shot={shot}
                prefix={mediaPrefix}
                active={activeShot?.id === shot.id}
                marcada={selection.includes(shot.id)}
                onSelect={() => setActiveShot(shot)}
                onToggle={(faixa) => toggleSelected(shot.id, faixa)}
                onCard={(mods) => {
                  // Clique seco só LEVA PRO PLAYER; marcar pede Ctrl ou Shift.
                  //
                  // A primeira versão marcava no clique seco, e o efeito foi
                  // imediato: clicar num clipe pra assistir já o deixava
                  // marcado. Ver é o gesto mais frequente da tela — ele não
                  // pode carregar um efeito colateral. Ctrl marca uma,
                  // Shift fecha o intervalo, como em qualquer lista.
                  setActiveShot(shot)
                  if (mods.ctrl || mods.shift) toggleSelected(shot.id, mods.shift)
                }}
                onDrag={() => arrastar(shot)}
                onMenu={(x, y) => setMenu({ x, y, shot })}
                onFavoritar={() => void toggleFavorite(shot.id)}
                onAceitarPalpite={() => void aceitarPalpite(shot)}
                dono={dono?.nome ?? ''}
                onNaoE={() => naoE(shot)}
              />
            ))}
          </div>
        )}
      </div>

      {marcando && (
        <TagCharacterDialog
          anime={results?.animeFolder ?? ''}
          atuais={[]}
          lista={elenco}
          onFechar={() => setMarcando(null)}
          onEscolher={(c) => void marcarPersonagem(c)}
          onCriar={(nome) => void marcarNovo(nome)}
        />
      )}

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            {
              label: 'Ir para a pasta',
              icon: FolderOpen,
              onSelect: () => {
                const p = diskPath(raiz, menu.shot.file)
                if (p) void window.ancut.shell.reveal(p)
              }
            },
            {
              label: 'Abrir no player',
              icon: PlayCircle,
              onSelect: () => {
                const p = diskPath(raiz, menu.shot.file)
                if (p) void window.ancut.shell.open(p)
              }
            },
            {
              label: selection.includes(menu.shot.id)
                ? `Marcar ${selection.length} cenas como…`
                : 'Marcar personagem…',
              icon: Tag,
              onSelect: () => abrirMarcacao(menu.shot)
            },
            ...(dono
              ? [
                  {
                    label: selection.includes(menu.shot.id)
                      ? `As ${selection.length} não são ${dono.nome}`
                      : `Não é ${dono.nome}`,
                    icon: UserX,
                    onSelect: () => naoE(menu.shot)
                  },
                  {
                    label: `Não é ${dono.nome}, é outro…`,
                    icon: UserRoundSearch,
                    onSelect: () => abrirMarcacao(menu.shot, dono)
                  }
                ]
              : []),
            {
              label: menu.shot.favorite
                ? 'Tirar dos favoritos'
                : 'Favoritar esta cena',
              icon: Star,
              onSelect: () => void toggleFavorite(menu.shot.id)
            },
            {
              label: selection.includes(menu.shot.id) ? 'Desmarcar' : 'Marcar',
              icon: SquareCheck,
              onSelect: () => toggleSelected(menu.shot.id)
            },
            {
              // Clique direito age NESTA cena, não na seleção — a menos que
              // ela já esteja marcada. Apagar 40 cenas porque o menu abriu
              // sobre uma delas seria surpresa cara.
              label: selection.includes(menu.shot.id)
                ? `Excluir ${selection.length} marcadas…`
                : 'Excluir esta cena…',
              icon: Trash2,
              danger: true,
              onSelect: () => {
                if (!selection.includes(menu.shot.id)) {
                  clearSelection()
                  setActiveShot(menu.shot)
                }
                setConfirmar('excluir')
              }
            }
          ]}
        />
      )}
    </div>
  )
}

/** Um par tecla + o que ela faz, na dica do cabeçalho. */
function Atalho({ tecla, oque }: { tecla: string; oque: string }): JSX.Element {
  return (
    <span className="flex items-center gap-1">
      <kbd className="rounded border border-border bg-surface-sunken px-1 py-px font-sans text-[10px] text-muted-foreground">
        {tecla}
      </kbd>
      {oque}
    </span>
  )
}

function ShotCard({
  shot,
  prefix,
  active,
  marcada,
  onSelect,
  onToggle,
  onCard,
  onDrag,
  onMenu,
  onFavoritar,
  onAceitarPalpite,
  dono,
  onNaoE
}: {
  shot: ShotRow
  prefix: string
  active: boolean
  marcada: boolean
  onSelect: () => void
  /** `faixa` = shift pressionado: marca do último marcado até aqui. */
  onToggle: (faixa: boolean) => void
  /** Clique no corpo do card. `ctrl` marca; `shift` marca até aqui. */
  onCard: (mods: { ctrl: boolean; shift: boolean }) => void
  onDrag: () => void
  onMenu: (x: number, y: number) => void
  onFavoritar: () => void
  onAceitarPalpite: () => void
  /** De quem é a lista aberta; vazio = de ninguém. */
  dono: string
  onNaoE: () => void
}): JSX.Element {
  const thumb = mediaUrl(prefix, shot.keyframe)
  const conf = shot.confidence

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(e) => onCard({ ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey })}
      onKeyDown={(e) => e.key === 'Enter' && onSelect()}
      draggable
      // O `preventDefault` é o ponto: mata o arrasto do HTML (que só carregaria
      // texto) pra o do Windows entrar no lugar, carregando o arquivo de
      // verdade. Sem ele os dois disputam o mesmo gesto e nada sai do app.
      onDragStart={(e) => {
        e.preventDefault()
        onDrag()
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        onMenu(e.clientX, e.clientY)
      }}
      className={cn(
        'group relative cursor-pointer overflow-hidden rounded-md border bg-surface-sunken text-left transition-all',
        marcada
          ? 'border-primary shadow-[0_0_0_2px_hsl(var(--primary)/0.5)]'
          : active
            ? 'border-primary shadow-[0_0_0_1px_hsl(var(--primary)/0.4)]'
            : 'border-border hover:border-muted'
      )}
    >
      {/* A caixa marca sem tecla nenhuma, e é o sinal de quem está marcado
          quando o mouse não está em cima. O clique seco no card pertence a
          quem só quer VER — por isso ele não passa por aqui. */}
      <button
        type="button"
        aria-label={marcada ? 'Desmarcar cena' : 'Marcar cena'}
        title="Marcar esta cena (shift = intervalo)"
        onClick={(e) => {
          e.stopPropagation()
          onToggle(e.shiftKey)
        }}
        className={cn(
          'absolute left-1.5 top-1.5 z-10 grid size-5 place-items-center rounded border transition-all',
          marcada
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-white/40 bg-black/50 opacity-0 group-hover:opacity-100'
        )}
      >
        {marcada && <Check className="size-3.5" strokeWidth={3} />}
      </button>

      {/* A estrela fica SEMPRE visível quando ligada, e só no hover quando
          desligada: favorito é informação, e informação que some não informa.
          Fora do fluxo de clique do card, como a caixinha de marcar. */}
      <button
        type="button"
        aria-label={shot.favorite ? 'Tirar dos favoritos' : 'Favoritar'}
        title={shot.favorite ? 'Tirar dos favoritos' : 'Favoritar (F)'}
        onClick={(e) => {
          e.stopPropagation()
          onFavoritar()
        }}
        className={cn(
          'absolute right-1.5 top-1.5 z-10 grid size-5 place-items-center rounded transition-all',
          shot.favorite
            ? 'bg-black/50 text-warning'
            : 'bg-black/50 text-white/70 opacity-0 hover:text-warning group-hover:opacity-100'
        )}
      >
        <Star className="size-3.5" fill={shot.favorite ? 'currentColor' : 'none'} />
      </button>

      <div className="relative aspect-video w-full overflow-hidden bg-black/40">
        <HoverPreview thumb={thumb} clip={mediaUrl(prefix, shot.file)} />
        {/* Sem selo na visão de todas as cenas: confiança pertence ao par
            (cena, personagem), e ali a cena pode ter vários ou nenhum. */}
        {conf !== null && (
          <span
            className={cn(
              'tabular absolute bottom-1 right-1 rounded px-1.5 py-0.5 text-[10px] font-semibold',
              conf >= 0.9
                ? 'bg-primary/85 text-primary-foreground'
                : conf >= 0.8
                  ? 'bg-surface/90 text-foreground'
                  : 'bg-warning/85 text-warning-foreground'
            )}
          >
            {conf.toFixed(2)}
          </span>
        )}
        {dono && (
          <button
            type="button"
            title={`Não é ${dono}: tira esta cena e procura as outras com o mesmo rosto (N)`}
            onClick={(e) => {
              e.stopPropagation()
              onNaoE()
            }}
            className="absolute bottom-1 left-1 z-10 flex max-w-[calc(100%-3rem)] items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[10.5px] font-medium text-white opacity-0 transition-all hover:bg-danger group-hover:opacity-100"
          >
            <UserX className="size-3 shrink-0" />
            <span className="truncate">Não é {dono}</span>
          </button>
        )}
        {/* O palpite: o nome com "?" e um clique pra virar marcação. Fora do
            clique do card, como a estrela — ver é uma coisa, marcar é outra. */}
        {shot.sugestao && (
          <button
            type="button"
            title={
              shot.sugestao.porFala
                ? `${shot.sugestao.name} está falando nesta cena (pela legenda) — clique pra marcar. Confira: quem fala pode estar fora do quadro.`
                : `Parece ${shot.sugestao.name} — clique pra marcar (com cenas selecionadas, aceita o palpite de todas)`
            }
            onClick={(e) => {
              e.stopPropagation()
              onAceitarPalpite()
            }}
            className="absolute bottom-1 left-1 z-10 flex max-w-[calc(100%-0.5rem)] items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[10.5px] font-medium text-white transition-colors hover:bg-primary hover:text-primary-foreground"
          >
            {shot.sugestao.porFala ? (
              <MessageSquare className="size-3 shrink-0" />
            ) : (
              <Check className="size-3 shrink-0" strokeWidth={3} />
            )}
            <span className="truncate">{shot.sugestao.name}?</span>
          </button>
        )}
      </div>
      <div className="flex items-center justify-between px-2 py-1.5">
        <span className="tabular text-[11px] text-muted-foreground">
          #{String(shot.idx).padStart(4, '0')}
        </span>
        <span className="tabular text-[11px] text-muted-foreground/70">
          {shot.duration.toFixed(1)}s
        </span>
      </div>
    </div>
  )
}
