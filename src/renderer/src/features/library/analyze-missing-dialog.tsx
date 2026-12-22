import { ScanFace } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { episodeLabel } from '@/lib/utils'
import type { RecentEpisode } from '@shared/types'
import { todosOsEpisodios, type Anime } from './group-episodes'

/**
 * O que falta analisar de um anime: episódio cortado sem nenhum personagem.
 * B-roll não conta — trailer e gameplay não têm elenco.
 */
export function oQueFalta(anime: Anime): RecentEpisode[] {
  return todosOsEpisodios(anime).filter((e) => e.kind !== 'BROLL' && !e.tagged)
}

const SEGUNDOS_POR_CENA = 0.33

/**
 * Quanto leva, por alto. Medido em 12/2026 numa RTX 3060: 339 cenas já
 * cortadas em uns 100 s, com as fotos do elenco já conhecidas.
 */
function demora(cenas: number): string {
  const min = Math.max(1, Math.round((cenas * SEGUNDOS_POR_CENA) / 60))
  if (min < 60) return min === 1 ? 'perto de 1 minuto' : `perto de ${min} minutos`
  const h = Math.floor(min / 60)
  const m = Math.round((min % 60) / 10) * 10
  return `perto de ${m === 60 ? h + 1 : h}h${m > 0 && m < 60 ? m : ''}`
}

/**
 * "Analisar o que falta": a Análise rápida em tudo que está só cortado,
 * um episódio depois do outro (FAAH, 12/2026). Antes era marcar um por um
 * no "Descobrir personagens", catando quais eram na grade.
 */
export function AnalyzeMissingDialog({
  anime,
  onClose,
  onConfirmar
}: {
  anime: Anime
  onClose: () => void
  onConfirmar: (eps: RecentEpisode[]) => void
}): JSX.Element {
  const eps = oQueFalta(anime)
  const n = eps.length
  const cenas = eps.reduce((s, e) => s + e.shotCount, 0)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`Analisar o que falta de “${anime.nome}”?`}
        description={
          n === 1
            ? `1 episódio está só cortado (${cenas.toLocaleString('pt-BR')} cenas).`
            : `${n} episódios estão só cortados (${cenas.toLocaleString('pt-BR')} cenas no total).`
        }
        onClose={onClose}
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="primary" className="gap-1.5" disabled={n === 0} onClick={() => onConfirmar(eps)}>
              <ScanFace />
              {n === 1 ? 'Analisar 1 episódio' : `Analisar ${n} episódios`}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-[13px] leading-relaxed">
          <p className="text-muted-foreground">
            Cada um passa pela Análise rápida, um depois do outro. O que já tem personagem não é mexido, e nada é
            cortado de novo. Deve levar {demora(cenas)} — pode parar no meio e continuar depois.
          </p>
          <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
            {eps.map((e) => (
              <span
                key={e.episodeId}
                className="rounded-md bg-surface-sunken px-2 py-1 text-[12px] tabular-nums text-muted-foreground"
              >
                {episodeLabel(e.season, e.episode, e.kind, e.titulo)}
              </span>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * O mesmo, da Biblioteca inteira de uma vez, escolhendo os animes.
 *
 * Filme começa desmarcado: quase sempre é só pra cortar, e gente de verdade
 * pede o reconhecimento de filme. Quem quiser, marca.
 */
export function AnalyzeAllDialog({
  animes,
  onClose,
  onConfirmar
}: {
  animes: Anime[]
  onClose: () => void
  onConfirmar: (eps: RecentEpisode[]) => void
}): JSX.Element {
  const linhas = animes
    .map((anime) => ({ anime, eps: oQueFalta(anime) }))
    .filter((l) => l.eps.length > 0)
    .sort((a, b) => b.eps.length - a.eps.length || a.anime.nome.localeCompare(b.anime.nome, 'pt-BR'))
  const [marcados, setMarcados] = useState<Set<string>>(
    () => new Set(linhas.filter((l) => !l.anime.filme).map((l) => l.anime.pasta))
  )
  const eps = linhas.filter((l) => marcados.has(l.anime.pasta)).flatMap((l) => l.eps)
  const cenas = eps.reduce((s, e) => s + e.shotCount, 0)
  const todos = marcados.size === linhas.length
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Analisar tudo o que falta"
        description="Os episódios que estão só cortados, sem nenhum personagem."
        className="w-[min(560px,94vw)]"
        onClose={onClose}
        footer={
          <>
            <span className="mr-auto self-center text-[12.5px] text-muted-foreground">
              {eps.length > 0 && `Deve levar ${demora(cenas)}`}
            </span>
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="primary" className="gap-1.5" disabled={eps.length === 0} onClick={() => onConfirmar(eps)}>
              <ScanFace />
              {eps.length === 1 ? 'Analisar 1 episódio' : `Analisar ${eps.length} episódios`}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-[13px] leading-relaxed">
          <p className="text-muted-foreground">
            Passam pela Análise rápida, um depois do outro. O que já tem personagem não é mexido, e nada é cortado de
            novo. Pode parar no meio e continuar depois.
          </p>
          <div className="flex max-h-[46vh] flex-col overflow-y-auto rounded-lg border border-border/70">
            {linhas.length > 1 && (
              <label className="flex cursor-pointer items-center gap-3 border-b border-border/70 bg-surface-sunken/60 px-3 py-2 font-medium">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={todos}
                  onChange={() => setMarcados(todos ? new Set() : new Set(linhas.map((l) => l.anime.pasta)))}
                />
                Todos
              </label>
            )}
            {linhas.map(({ anime, eps: seus }) => (
              <label
                key={anime.pasta}
                className="flex cursor-pointer items-center gap-3 border-b border-border/50 px-3 py-2 last:border-b-0 hover:bg-surface-elevated/50"
              >
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={marcados.has(anime.pasta)}
                  onChange={() =>
                    setMarcados((a) => {
                      const n = new Set(a)
                      if (!n.delete(anime.pasta)) n.add(anime.pasta)
                      return n
                    })
                  }
                />
                <span className="min-w-0 flex-1 truncate">{anime.nome}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {seus.length} {anime.filme ? (seus.length === 1 ? 'filme' : 'filmes') : seus.length === 1 ? 'episódio' : 'episódios'}
                </span>
              </label>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
