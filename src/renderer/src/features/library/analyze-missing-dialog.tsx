import { ScanFace } from 'lucide-react'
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

/**
 * Quanto leva, por alto. Medido em 12/2026 numa RTX 3060: 339 cenas já
 * cortadas em uns 100 s, com as fotos do elenco já conhecidas.
 */
function demora(cenas: number): string {
  const min = Math.max(1, Math.round((cenas * 0.33) / 60))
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
