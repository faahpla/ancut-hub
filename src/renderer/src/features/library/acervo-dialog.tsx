import { CheckCircle2, Loader2, ShieldCheck, Trash2, Wrench } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { midiaDoEpisodio, saidaDoEpisodio } from '@/lib/identificar'
import { episodeLabel } from '@/lib/utils'
import { useAnalysisStore } from '@/stores/analysis-store'
import { useEpisodeStore } from '@/stores/episode-store'
import type { ParaRefazer } from '@/stores/queue-store'
import type { AcervoItem, EspacoEvento } from '@shared/types'
import { pastaDoAnime } from './group-episodes'

const nomeDaPasta = (pasta: string): string => pasta.split(/[\\/]+/).filter(Boolean).pop() ?? pasta
const quantos = (n: number, um: string, varios: string): string =>
  `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`
const rotuloDe = (i: AcervoItem): string =>
  `${nomeDaPasta(pastaDoAnime(i.episodeRoot))} ${episodeLabel(i.season, i.episode, i.kind, i.titulo)}`

/** O que aconteceu com o episódio, e o que o botão faz — em português. */
function explicar(i: AcervoItem): string {
  if (i.acao === 'sobra' && i.certo) {
    return `Este vídeo já foi cortado de novo como ${episodeLabel(i.certo.season, i.certo.episode, '')}. Esta pasta sobrou, com os clipes errados.`
  }
  if (i.acao === 'nada') {
    return `${quantos(i.estragados, 'clipe não abre', 'clipes não abrem')}, e o vídeo original não está mais no disco. Não tem de onde refazer.`
  }
  if (i.trocados === 0) {
    return `${quantos(i.estragados, 'clipe não abre', 'clipes não abrem')}. O vídeo original está no disco: dá pra refazer.`
  }
  const quanto = `${i.trocados} de ${i.shots} clipes são de outro corte: a cena que aparece não é a que está no arquivo.`
  if (i.acao === 'renumerar' && i.certo) {
    return `${quanto} O nome do vídeo diz que ele é o ${episodeLabel(i.certo.season, i.certo.episode, '')}, então ele vai ser cortado com esse número.`
  }
  if (i.acao === 'acertar-tempos') {
    return `${quanto} O vídeo original não está mais no disco, então o conserto é acertar os tempos do histórico. Os clipes, os personagens e os favoritos ficam.`
  }
  return `${quanto} O vídeo original está no disco: é só cortar de novo.`
}

const naFila = (i: AcervoItem): boolean => i.acao === 'recortar' || i.acao === 'renumerar'

/**
 * Conferir: os clipes de cada episódio são mesmo os que o histórico diz?
 *
 * Nasceu de um caso do FAAH (12/2026): três vídeos lidos como o mesmo
 * episódio, e um ficou com os clipes do outro sem ninguém perceber. Até o
 * motor 0.24 isso podia acontecer calado; agora não acontece mais, e aqui se
 * acha o que ficou de antes.
 */
export function AcervoDialog({
  onClose,
  onRefazer,
  onApagar,
  onMudou
}: {
  onClose: () => void
  /** Manda pra fila os que precisam ser cortados de novo. */
  onRefazer: (eps: ParaRefazer[]) => void
  /** Abre o "excluir episódio" de sempre, com a confirmação dele. */
  onApagar: (id: number, rotulo: string) => void
  onMudou: () => void
}): JSX.Element {
  const [andamento, setAndamento] = useState<EspacoEvento | null>(null)
  const [itens, setItens] = useState<AcervoItem[] | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [consertando, setConsertando] = useState(false)
  const [feitos, setFeitos] = useState<Record<number, string>>({})
  const total = useRef(0)
  const analisando = useAnalysisStore((s) => s.status === 'running')

  useEffect(() => {
    let vivo = true
    const parar = window.ancut.results.onAcervoEvento((ev) => {
      total.current = ev.total
      if (vivo) setAndamento(ev)
    })
    void window.ancut.results.conferirAcervo().then((r) => {
      if (!vivo) return
      if (r) setItens(r)
      else setFalhou(true)
    })
    return () => {
      vivo = false
      parar()
    }
  }, [])

  const praFila = (i: AcervoItem): ParaRefazer => ({
    episodeId: i.episodeId,
    anime: nomeDaPasta(pastaDoAnime(i.episodeRoot)),
    season: i.certo?.season ?? i.season,
    episode: i.certo?.episode ?? i.episode,
    kind: i.kind,
    reconhecer: i.tagged > 0,
    novo:
      i.acao === 'renumerar'
        ? {
            videoPath: i.source,
            pastaAnime: nomeDaPasta(pastaDoAnime(i.episodeRoot)),
            saida: saidaDoEpisodio(i.episodeRoot),
            midia: midiaDoEpisodio(i.episodeRoot, useEpisodeStore.getState())
          }
        : undefined
  })

  const consertar = async (quais: AcervoItem[]): Promise<void> => {
    setConsertando(true)
    // Primeiro o que se resolve aqui mesmo; a fila troca de tela.
    let mudou = false
    for (const i of quais.filter((x) => x.acao === 'acertar-tempos')) {
      const r = await window.ancut.results.acertarAcervo(i.episodeId)
      mudou ||= Boolean(r?.ok)
      setFeitos((f) => ({
        ...f,
        [i.episodeId]: r?.ok
          ? `Consertado: ${quantos(r.acertadas ?? 0, 'cena acertada', 'cenas acertadas')}` +
            (r.novas ? ` e ${quantos(r.novas, 'que estava escondida voltou', 'que estavam escondidas voltaram')}.` : '.')
          : (r?.message ?? 'Não consegui consertar. Nada foi mexido.')
      }))
    }
    if (mudou) onMudou()
    setConsertando(false)
    const fila = quais.filter(naFila)
    if (fila.length > 0) onRefazer(fila.map(praFila))
  }

  const pendentes = (itens ?? []).filter((i) => (naFila(i) || i.acao === 'acertar-tempos') && !feitos[i.episodeId])
  const pct = andamento && andamento.total > 0 ? Math.round((andamento.feitos / andamento.total) * 100) : 0

  return (
    <Dialog open onOpenChange={(o) => !o && !consertando && onClose()}>
      <DialogContent
        title="Conferir a Biblioteca"
        description="Vê se os clipes de cada episódio são mesmo os dele. Só olha: nada é mudado sem você mandar."
        className="w-[min(640px,94vw)]"
        travado={consertando}
        onClose={consertando ? undefined : onClose}
        footer={
          <>
            <Button variant="ghost" disabled={consertando} onClick={onClose}>
              Fechar
            </Button>
            {pendentes.length > 1 && (
              <Button
                variant="primary"
                className="gap-1.5"
                disabled={consertando || analisando}
                title={analisando ? 'Espere a análise que está rodando terminar' : undefined}
                onClick={() => void consertar(pendentes)}
              >
                {consertando ? <Loader2 className="animate-spin" /> : <Wrench />}
                Consertar os {pendentes.length}
              </Button>
            )}
          </>
        }
      >
        {!itens && !falhou && (
          <div className="flex flex-col gap-2.5 py-4">
            <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              {andamento
                ? `Conferindo ${andamento.feitos.toLocaleString('pt-BR')} de ${andamento.total.toLocaleString('pt-BR')} clipes…`
                : 'Abrindo o histórico…'}
            </p>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}

        {falhou && <p className="py-4 text-[13px] text-danger">Não consegui conferir. Feche e tente de novo.</p>}

        {itens?.length === 0 && (
          <p className="flex items-center gap-2.5 rounded-lg border border-primary/40 bg-primary/[0.08] px-3.5 py-3 text-[13.5px]">
            <ShieldCheck className="size-5 shrink-0 text-primary" />
            Tudo certo: {quantos(total.current, 'clipe conferido', 'clipes conferidos')}, nenhum fora do lugar.
          </p>
        )}

        {itens && itens.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-[13px] text-muted-foreground">
              {quantos(total.current, 'clipe conferido', 'clipes conferidos')}.{' '}
              {quantos(itens.length, 'episódio precisa', 'episódios precisam')} de atenção:
            </p>
            {itens.map((i) => (
              <div key={i.episodeId} className="flex items-start gap-3 rounded-lg border border-border/70 bg-surface-sunken/50 px-3.5 py-3">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate text-[13.5px] font-semibold">{rotuloDe(i)}</span>
                  <span className="text-[12.5px] leading-relaxed text-muted-foreground">
                    {feitos[i.episodeId] ?? explicar(i)}
                  </span>
                </div>
                {feitos[i.episodeId] ? (
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" />
                ) : i.acao === 'sobra' ? (
                  <Button size="sm" className="shrink-0 gap-1.5" onClick={() => onApagar(i.episodeId, rotuloDe(i))}>
                    <Trash2 />
                    Apagar…
                  </Button>
                ) : i.acao === 'nada' ? null : (
                  <Button
                    size="sm"
                    className="shrink-0 gap-1.5"
                    disabled={consertando || analisando}
                    title={analisando ? 'Espere a análise que está rodando terminar' : undefined}
                    onClick={() => void consertar([i])}
                  >
                    <Wrench />
                    {naFila(i) ? 'Cortar de novo' : 'Acertar'}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
