import {
  ChevronRight,
  Clapperboard,
  Ellipsis,
  FolderOpen,
  Images,
  Library,
  Ruler,
  Sparkles,
  X
} from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { MenuBotao } from '@/components/ui/menu-botao'
import { cn, episodeLabel } from '@/lib/utils'
import { useNav } from '@/stores/nav-store'
import { useResultsStore } from '@/stores/results-store'
import { pastaDoAnime } from '../library/group-episodes'
import { CharacterList } from './character-list'
import { ExplorerSyncBar } from './explorer-sync-bar'
import { BenchmarkDialog } from './benchmark-button'
import { CorrecaoBar } from './correcao-bar'
import { HarvestDialog } from './harvest-button'
import { IdentifyButton } from './identify-button'
import { NextEpisodeButton } from './next-episode-button'
import { PreviewPlayer } from './preview-player'
import { ShotGrid } from './shot-grid'

export function ResultsView({
  onBrowse,
  onAnalyze
}: {
  onBrowse: () => void
  /** Leva pra aba Analisar — é lá que mora a tela de progresso. */
  onAnalyze: () => void
}): JSX.Element {
  const { results, close, abas, trocarAba, fecharAba } = useResultsStore()
  const abrirAnime = useNav((s) => s.abrirAnime)
  const [janela, setJanela] = useState<'reforcar' | 'gabarito' | null>(null)

  if (!results) return <SemEpisodio onBrowse={onBrowse} />

  // A pasta, e não o título, é a identidade do anime na Biblioteca — ver
  // `pastaDoAnime`. O nome mostrado é o da pasta pelo mesmo motivo.
  const pasta = pastaDoAnime(results.episodeRoot)
  const nomeDaPasta = pasta.split(/[\\/]/).filter(Boolean).at(-1) || results.animeTitle

  return (
    <div className="animate-fade-in flex h-full flex-col gap-2.5">
      {/* A tira só nasce a partir do SEGUNDO episódio: com um aberto ela
          repetiria o título que já está logo abaixo. Ela aparece exatamente
          no instante em que passa a servir pra alguma coisa. */}
      {abas.length > 1 && (
        <div className="scrollbar-thin flex shrink-0 items-center gap-1 overflow-x-auto pb-0.5">
          {abas.map((a) => {
            const ativa = a.episodeId === results.episodeId
            return (
              <div
                key={a.episodeId}
                role="button"
                tabIndex={0}
                onClick={() => trocarAba(a.episodeId)}
                onKeyDown={(e) => e.key === 'Enter' && trocarAba(a.episodeId)}
                // Botão do meio fecha, como em qualquer navegador. É o gesto
                // de quem está limpando a tira sem parar de ler.
                onAuxClick={(e) => {
                  if (e.button === 1) {
                    e.preventDefault()
                    fecharAba(a.episodeId)
                  }
                }}
                className={cn(
                  'group flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 transition-colors',
                  ativa
                    ? 'border-primary/50 bg-primary/[0.12] text-foreground'
                    : 'border-border bg-surface-sunken text-muted-foreground hover:bg-surface-hover'
                )}
              >
                <span className="max-w-[220px] truncate text-[12px] font-medium">
                  {a.rotulo}
                </span>
                <button
                  type="button"
                  aria-label={`Fechar ${a.rotulo}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    fecharAba(a.episodeId)
                  }}
                  className={cn(
                    'grid size-4 shrink-0 place-items-center rounded transition-all',
                    'hover:bg-surface-elevated hover:text-foreground',
                    ativa ? 'opacity-70' : 'opacity-0 group-hover:opacity-100'
                  )}
                >
                  <X className="size-3" />
                </button>
              </div>
            )
          })}
        </div>
      )}

      {/* Duas linhas: em cima o caminho de volta (Biblioteca › anime), em
          baixo o episódio e as ações. Numa linha só, título de B-roll ("Petite
          Meller ft Oslo Green — Watson (from the Netflix series…)") não
          cabia e passava por baixo dos botões. Agora o título é o único que
          encolhe, com reticências; o resto fica do tamanho dele. */}
      <header className="flex shrink-0 flex-col gap-1">
        <nav className="flex min-w-0 items-center gap-1.5 text-[12.5px]">
          <button
            type="button"
            onClick={onBrowse}
            className="shrink-0 font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            Biblioteca
          </button>
          <ChevronRight className="size-3 shrink-0 text-muted-foreground/60" />
          <button
            type="button"
            onClick={() => abrirAnime(pasta)}
            title={results.animeTitle}
            className="min-w-0 truncate font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            {nomeDaPasta}
          </button>
        </nav>
        <div className="flex min-w-0 items-center gap-3">
          <h1
            className="min-w-0 truncate text-[17px] font-bold leading-tight"
            title={episodeLabel(results.season, results.episode, results.kind, results.titulo)}
          >
            {episodeLabel(results.season, results.episode, results.kind, results.titulo)}
          </h1>
          <span className="shrink-0 whitespace-nowrap text-[12px] text-muted-foreground">
            {results.totalShots} cenas · {results.characters.length}{' '}
            {results.characters.length === 1 ? 'personagem' : 'personagens'}
          </span>
          <NextEpisodeButton />
          <span className="min-w-0 flex-1" />
          <div className="flex shrink-0 items-center gap-2">
        <IdentifyButton results={results} onStarted={onAnalyze} />
        <Button
          size="sm"
          className="gap-1.5"
          onClick={() => void window.ancut.shell.reveal(results.episodeRoot)}
        >
          <FolderOpen />
          Abrir pasta
        </Button>
        <MenuBotao
          size="sm"
          variant="ghost"
          aria-label="Mais opções"
          title="Mais opções"
          items={[
            {
              label: 'Reforçar refs agora',
              dica: 'Guarda os melhores rostos deste episódio como foto de referência. Já roda sozinho quando você corrige o episódio.',
              icon: Sparkles,
              onSelect: () => setJanela('reforcar')
            },
            ...(results.refsDir
              ? [
                  {
                    label: 'Pasta de refs',
                    dica: 'As fotos usadas pra reconhecer os personagens deste anime.',
                    icon: Images,
                    onSelect: () => void window.ancut.shell.open(results.refsDir as string)
                  }
                ]
              : []),
            {
              label: 'Marcar como gabarito',
              dica: 'Este episódio está certo: serve de régua pra medir se o reconhecimento melhora.',
              icon: Ruler,
              onSelect: () => setJanela('gabarito')
            }
          ]}
        >
          <Ellipsis />
        </MenuBotao>
        <Button
          size="sm"
          variant="ghost"
          title={
            abas.length > 1
              ? 'Fechar este episódio'
              : 'Fechar e voltar à Biblioteca'
          }
          onClick={() => {
            // Com outras abas abertas, fechar é fechar ESTA — a vizinha
            // assume e a Biblioteca não tem por que entrar no caminho.
            if (abas.length > 1) {
              fecharAba(results.episodeId)
              return
            }
            close()
            onBrowse()
          }}
        >
          <X />
        </Button>
          </div>
        </div>
      </header>

      <ExplorerSyncBar />
      <CorrecaoBar />
      {janela === 'reforcar' && (
        <HarvestDialog episodeId={results.episodeId} onFechar={() => setJanela(null)} />
      )}
      {janela === 'gabarito' && (
        <BenchmarkDialog
          episodeId={results.episodeId}
          label={`${results.animeTitle} ${episodeLabel(results.season, results.episode, results.kind, results.titulo)}`}
          onFechar={() => setJanela(null)}
        />
      )}

      <div className="grid min-h-0 flex-1 grid-cols-[210px_1fr_330px] gap-2.5">
        <CharacterList />
        <ShotGrid />
        <PreviewPlayer />
      </div>
    </div>
  )
}

/**
 * O que a aba Resultados mostra quando nenhum episódio está aberto.
 *
 * Antes daqui saía a lista inteira do histórico. Ela virou a aba Biblioteca,
 * onde os episódios ficam em árvore por anime e temporada — manter uma
 * segunda cópia da mesma lista aqui obrigaria as duas a concordarem pra
 * sempre, e a primeira divergência apareceria como "sumiu um episódio".
 */
function SemEpisodio({ onBrowse }: { onBrowse: () => void }): JSX.Element {
  return (
    <div className="grid h-full place-items-center">
      <div className="flex max-w-[320px] flex-col items-center gap-2.5 text-center">
        <Clapperboard className="size-8 text-muted-foreground/50" />
        <p className="text-[14px] font-semibold">Nenhum episodio aberto</p>
        <p className="text-[12.5px] leading-relaxed text-muted-foreground">
          Escolha um episodio na Biblioteca pra revisar as cenas, mesclar,
          excluir e conferir os personagens.
        </p>
        <Button size="sm" variant="primary" className="mt-1 gap-1.5" onClick={onBrowse}>
          <Library />
          Ir para a Biblioteca
        </Button>
      </div>
    </div>
  )
}
