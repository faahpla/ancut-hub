import { ChevronDown, ChevronRight, FolderSearch, HardDrive, Loader2, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { cn, episodeLabel } from '@/lib/utils'
import type { EpisodioSemPasta } from '@shared/types'
import { pastaDoAnime } from './group-episodes'

const nEps = (n: number): string => (n === 1 ? '1 episódio' : `${n} episódios`)

interface Grupo {
  pasta: string
  nome: string
  eps: EpisodioSemPasta[]
}

/** Por anime, como na Biblioteca. O filme pode morar solto na pasta de filmes:
 *  aí a mãe dele não é um anime, e cada um vira a sua linha. */
function agrupar(lista: EpisodioSemPasta[]): Grupo[] {
  const grupos = new Map<string, Grupo>()
  for (const ep of lista) {
    const filme = ep.kind === 'MOVIE'
    const pasta = filme ? ep.episodeRoot : pastaDoAnime(ep.episodeRoot)
    const g = grupos.get(pasta.toLowerCase()) ?? {
      pasta,
      nome: filme ? ep.animeTitle : (pasta.split(/[\\/]+/).filter(Boolean).pop() ?? ep.animeTitle),
      eps: []
    }
    g.eps.push(ep)
    grupos.set(pasta.toLowerCase(), g)
  }
  for (const g of grupos.values()) {
    g.eps.sort(
      (a, b) => a.season - b.season || a.kind.localeCompare(b.kind) || a.episode - b.episode
    )
  }
  return [...grupos.values()].sort((a, b) => b.eps.length - a.eps.length || a.nome.localeCompare(b.nome, 'pt-BR'))
}

/**
 * Episódios que sumiram do disco: uma linha fina, que abre os detalhes.
 *
 * O motor procura sozinho antes de avisar (pasta que mudou de lugar, sobra de
 * análise repetida), então quase tudo que sobra aqui foi apagado de propósito.
 * O FAAH apagou 11 animes pelo Explorer e ganhou 86 linhas com um botão em
 * cada uma: "pq caralhos eu vou ficar apagando um por um?". Agora o "Tirar
 * todos" está na própria linha do aviso, e a lista é por anime.
 *
 * HD externo fora da tomada não é episódio apagado: esses ficam de fora do
 * "Tirar todos", e o motor confere de novo na hora.
 */
export function Sumidos({
  semPasta,
  total,
  religando,
  onProcurar,
  onTirado
}: {
  semPasta: EpisodioSemPasta[]
  /** Com motor antigo só vem a contagem, sem dizer quais. */
  total: number
  religando: boolean
  onProcurar: () => void
  onTirado: (aviso: { ok: boolean; texto: string }) => void
}): JSX.Element | null {
  const [aberto, setAberto] = useState(false)
  const [abertos, setAbertos] = useState<string[]>([])
  const [tirando, setTirando] = useState<{ rotulo: string; eps: EpisodioSemPasta[] } | null>(null)
  const sumidos = useMemo(() => semPasta.filter((e) => !e.desligado), [semPasta])
  const desligados = semPasta.length - sumidos.length
  const grupos = useMemo(() => agrupar(sumidos), [sumidos])
  if (total === 0) return null

  const nSumidos = semPasta.length ? sumidos.length : total
  const discos = [...new Set(semPasta.filter((e) => e.desligado).map((e) => e.episodeRoot.slice(0, 2)))].join(' e ')

  return (
    <section className="rounded-lg border border-border/70 bg-surface/50 text-[12.5px]">
      <div className="flex items-center gap-1 pr-2">
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          aria-expanded={aberto}
          className="flex min-w-0 flex-1 items-center gap-2 px-3.5 py-2 text-left text-muted-foreground hover:text-foreground"
        >
          {nSumidos > 0 ? (
            <FolderSearch className="size-4 shrink-0 text-warning" />
          ) : (
            <HardDrive className="size-4 shrink-0 text-warning" />
          )}
          <span className="flex-1">
            {nSumidos > 0
              ? `${nEps(nSumidos)} do histórico não ${nSumidos === 1 ? 'foi achado' : 'foram achados'} no disco`
              : `O disco ${discos} está desligado: ${nEps(desligados)} de lá não ${desligados === 1 ? 'aparece' : 'aparecem'}`}
          </span>
          <span className="text-primary">{aberto ? 'Esconder' : 'Ver quais'}</span>
          {aberto ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        </button>
        {sumidos.length > 0 && (
          <Button size="sm" onClick={() => setTirando({ rotulo: '', eps: sumidos })}>
            <Trash2 />
            {sumidos.length === 1 ? 'Tirar da lista' : 'Tirar todos da lista'}
          </Button>
        )}
      </div>

      {aberto && (
        <div className="flex flex-col gap-2 border-t border-border/60 px-3.5 py-3">
          {nSumidos > 0 && (
            <p className="max-w-[760px] leading-relaxed text-muted-foreground">
              Se você apagou de propósito, tire da lista: nenhum arquivo é apagado. Se só moveu pra outro lugar,
              clique em “Procurar em outra pasta” e escolha onde está.
            </p>
          )}
          {grupos.map((g) => {
            const um = g.eps.length === 1
            const ver = abertos.includes(g.pasta)
            const rotulo = (ep: EpisodioSemPasta): string =>
              episodeLabel(ep.season, ep.episode, ep.kind, ep.titulo)
            return (
              <div key={g.pasta} className="rounded-md bg-surface-sunken/70">
                <div className="flex items-center gap-3 px-3 py-2">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[13px] font-medium">
                      {g.nome}
                      <span className="font-normal text-muted-foreground"> · {um ? rotulo(g.eps[0]) : nEps(g.eps.length)}</span>
                    </span>
                    <span className="truncate text-[11.5px] text-muted-foreground" title={g.pasta}>
                      Estava em {g.pasta}
                    </span>
                  </span>
                  {!um && (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-expanded={ver}
                      onClick={() => setAbertos(ver ? abertos.filter((p) => p !== g.pasta) : [...abertos, g.pasta])}
                    >
                      {ver ? 'Esconder' : 'Ver episódios'}
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setTirando({ rotulo: g.nome, eps: g.eps })}>
                    {um ? 'Tirar da lista' : `Tirar os ${g.eps.length}`}
                  </Button>
                </div>
                {ver && !um && (
                  <ul className="flex flex-col border-t border-border/50 px-3 py-1">
                    {g.eps.map((ep) => (
                      <li key={ep.episodeId} className="flex items-center gap-3">
                        <span className="min-w-0 flex-1 truncate text-muted-foreground" title={ep.episodeRoot}>
                          {rotulo(ep)}
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setTirando({ rotulo: `${g.nome} · ${rotulo(ep)}`, eps: [ep] })}
                        >
                          Tirar
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
          {desligados > 0 && nSumidos > 0 && (
            <p className="flex items-center gap-2 text-muted-foreground">
              <HardDrive className="size-4 shrink-0" />
              Mais {nEps(desligados)} no disco {discos}, que está desligado. Ligando ele, voltam sozinhos.
            </p>
          )}
          {nSumidos === 0 && (
            <p className="text-muted-foreground">Ligue o disco e abra a Biblioteca de novo: eles voltam sozinhos.</p>
          )}
          {nSumidos > 0 && (
            <div>
              <Button size="sm" disabled={religando} onClick={onProcurar}>
                <FolderSearch className={cn('size-4', religando && 'animate-pulse')} />
                {religando ? 'Procurando…' : 'Procurar em outra pasta'}
              </Button>
            </div>
          )}
        </div>
      )}

      {tirando && (
        <TirarDialog
          rotulo={tirando.rotulo}
          eps={tirando.eps}
          onClose={() => setTirando(null)}
          onTirado={(a) => {
            setTirando(null)
            onTirado(a)
          }}
        />
      )}
    </section>
  )
}

function TirarDialog({
  rotulo,
  eps,
  onClose,
  onTirado
}: {
  rotulo: string
  eps: EpisodioSemPasta[]
  onClose: () => void
  onTirado: (aviso: { ok: boolean; texto: string }) => void
}): JSX.Element {
  const [tirando, setTirando] = useState(false)
  const [falha, setFalha] = useState('')
  const grupos = useMemo(() => agrupar(eps), [eps])

  const tirar = async (): Promise<void> => {
    setTirando(true)
    setFalha('')
    try {
      const r = await window.ancut.results.tirarSumidos(eps.map((e) => e.episodeId))
      if (!r) {
        setFalha('Não consegui tirar da lista. Nada mudou: tente de novo.')
        return
      }
      const ficaram = [
        r.voltaram > 0 ? `${nEps(r.voltaram)}: a pasta voltou pro disco` : '',
        r.desligados > 0 ? `${nEps(r.desligados)}: o disco está desligado` : ''
      ].filter(Boolean)
      onTirado({
        ok: ficaram.length === 0,
        texto:
          `${r.tirados === 1 ? '1 episódio saiu' : `${r.tirados} episódios saíram`} da lista.` +
          (ficaram.length ? ` Ficaram ${ficaram.join('; ')}.` : '')
      })
    } finally {
      setTirando(false)
    }
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        title={rotulo && eps.length === 1 ? `Tirar “${rotulo}” da lista?` : `Tirar ${nEps(eps.length)} da lista?`}
        description="Eles já não estão no disco. Nenhum arquivo é apagado."
        onClose={onClose}
        footer={
          <>
            <Button variant="ghost" onClick={onClose} disabled={tirando}>
              Cancelar
            </Button>
            <Button variant="danger" className="gap-1.5" disabled={tirando} onClick={() => void tirar()}>
              {tirando ? <Loader2 className="animate-spin" /> : <Trash2 />}
              {tirando ? 'Tirando…' : eps.length === 1 ? 'Tirar da lista' : `Tirar os ${eps.length}`}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-[12.5px]">
          <ul className="max-h-[260px] overflow-y-auto rounded-md border border-border bg-surface-sunken px-3 py-2">
            {grupos.map((g) => (
              <li key={g.pasta} className="flex gap-3 py-0.5">
                <span className="min-w-0 flex-1 truncate">{g.nome}</span>
                <span className="text-muted-foreground">{nEps(g.eps.length)}</span>
              </li>
            ))}
          </ul>
          <p className="leading-relaxed text-muted-foreground">
            Os favoritos e as correções que você fez nesses episódios saem junto. Os personagens ficam: se um dia
            você analisar de novo, o app ainda conhece eles.
          </p>
          {falha && (
            <p className="rounded-md border border-danger/40 bg-danger/[0.08] px-3 py-2 text-danger">{falha}</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
