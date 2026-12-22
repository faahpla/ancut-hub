import { CheckCircle2, ChevronDown, ChevronRight, HardDrive, Loader2, ScanFace, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { cn, episodeLabel } from '@/lib/utils'
import { useAnalysisStore } from '@/stores/analysis-store'
import type { EspacoEvento, EspacoItem, EspacoLevantado, EspacoLiberado } from '@shared/types'
import { pastaDoAnime } from './group-episodes'

/** Como o Explorer do Windows conta: 1 GB = 1024³. Assim os números batem. */
export function tamanho(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1).replace('.', ',')} GB`
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`
}

interface Grupo {
  pasta: string
  nome: string
  itens: EspacoItem[]
  bytes: number
}

const nomeDaPasta = (pasta: string): string => pasta.split(/[\\/]+/).filter(Boolean).pop() ?? pasta

/** Episódios juntos por anime, do que ocupa mais pro que ocupa menos. */
function porAnime(itens: EspacoItem[]): Grupo[] {
  const mapa = new Map<string, Grupo>()
  for (const i of itens) {
    const pasta = pastaDoAnime(i.episodeRoot)
    const chave = pasta.toLowerCase()
    const g = mapa.get(chave) ?? { pasta, nome: nomeDaPasta(pasta), itens: [], bytes: 0 }
    g.itens.push(i)
    g.bytes += i.bytes
    mapa.set(chave, g)
  }
  for (const g of mapa.values()) {
    g.itens.sort((a, b) => a.season - b.season || a.episode - b.episode || a.kind.localeCompare(b.kind))
  }
  return [...mapa.values()].sort((a, b) => b.bytes - a.bytes)
}

const pctDe = (i: EspacoItem): number => (i.shots ? Math.round((i.tagged / i.shots) * 100) : 0)
const quantos = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`

type Fase = 'escolher' | 'confirmar' | 'apagando' | 'fim'

/**
 * Liberar espaço: apagar o vídeo ORIGINAL de episódio já cortado e
 * reconhecido, ficando só com os cortes.
 *
 * Pedido do FAAH (12/2026), com o disco dos episódios quase cheio. O difícil
 * de fazer isso no Explorer é que as pastas misturam episódio pronto com
 * episódio que ainda falta analisar — aqui só entra o que está pronto, e o
 * motor confere clipe por clipe antes de qualquer coisa sumir.
 */
export function FreeSpaceDialog({
  pasta,
  onClose,
  onMudou,
  onAnalisar
}: {
  /** Só este anime (aberto pela página dele). Vazio = o acervo todo. */
  pasta?: string
  onClose: () => void
  /** Algum vídeo foi apagado. */
  onMudou: () => void
  /** "Analisar o que falta" de um anime da lista de baixo. */
  onAnalisar: (pasta: string) => void
}): JSX.Element {
  const [dados, setDados] = useState<EspacoLevantado | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [marcados, setMarcados] = useState<Set<number>>(new Set())
  const [abertos, setAbertos] = useState<Set<string>>(new Set())
  const [verBroll, setVerBroll] = useState(false)
  const [fase, setFase] = useState<Fase>('escolher')
  const [deVez, setDeVez] = useState(false)
  const [andamento, setAndamento] = useState<EspacoEvento | null>(null)
  const [fim, setFim] = useState<EspacoLiberado | null>(null)
  const analisando = useAnalysisStore((s) => s.status === 'running')

  useEffect(() => {
    let vivo = true
    void window.ancut.results.espaco().then((r) => {
      if (!vivo) return
      if (!r) {
        setFalhou(true)
        return
      }
      const meus = pasta
        ? r.itens.filter((i) => pastaDoAnime(i.episodeRoot).toLowerCase() === pasta.toLowerCase())
        : r.itens
      setDados({ ...r, itens: meus })
      // B-roll começa desmarcado: é o vídeo que ele baixou pra editar. E
      // episódio com quase ninguém reconhecido também — ali o "pronto" é
      // só no papel, e quem olha decide.
      setMarcados(
        new Set(
          meus
            .filter((i) => i.estado === 'pronto' && i.kind !== 'BROLL' && pctDe(i) >= 10)
            .map((i) => i.episodeId)
        )
      )
    })
    return () => {
      vivo = false
    }
  }, [pasta])

  const { prontos, broll, faltam, presos } = useMemo(() => {
    const it = dados?.itens ?? []
    return {
      prontos: porAnime(it.filter((i) => i.estado === 'pronto' && i.kind !== 'BROLL')),
      broll: porAnime(it.filter((i) => i.estado === 'pronto' && i.kind === 'BROLL')),
      faltam: porAnime(it.filter((i) => i.estado === 'so-cortado')),
      presos: it.filter((i) => i.estado === 'falta-corte' || i.estado === 'trocado' || i.estado === 'preso')
    }
  }, [dados])

  const escolhidos = (dados?.itens ?? []).filter((i) => i.estado === 'pronto' && marcados.has(i.episodeId))
  const bytes = escolhidos.reduce((s, i) => s + i.bytes, 0)
  const bytesFaltam = faltam.reduce((s, g) => s + g.bytes, 0)
  const nFaltam = faltam.reduce((s, g) => s + g.itens.length, 0)
  const bytesBroll = broll.reduce((s, g) => s + g.bytes, 0)
  const nBroll = broll.reduce((s, g) => s + g.itens.length, 0)

  const alternar = (ids: number[], ligar: boolean): void =>
    setMarcados((a) => {
      const n = new Set(a)
      for (const id of ids) {
        if (ligar) n.add(id)
        else n.delete(id)
      }
      return n
    })
  const abrirGrupo = (k: string): void =>
    setAbertos((a) => {
      const n = new Set(a)
      if (n.has(k)) n.delete(k)
      else n.add(k)
      return n
    })

  const apagar = async (): Promise<void> => {
    setFase('apagando')
    setAndamento(null)
    const parar = window.ancut.results.onEspacoEvento(setAndamento)
    try {
      const r = await window.ancut.results.liberarEspaco(escolhidos.map((i) => i.episodeId), deVez)
      setFim(r ?? { erro: 'Não consegui apagar. Nada foi mexido.', apagados: 0, bytes: 0, falhas: [] })
      if (r && r.apagados > 0) onMudou()
    } catch {
      setFim({ erro: 'Não consegui apagar. Abra a janela de novo pra ver o que ficou.', apagados: 0, bytes: 0, falhas: [] })
    } finally {
      parar()
      setFase('fim')
    }
  }

  const titulo = pasta ? `Liberar espaço — ${nomeDaPasta(pasta)}` : 'Liberar espaço'
  const carregando = !dados && !falhou
  const vazio = dados && prontos.length === 0 && broll.length === 0

  const rodape =
    fase === 'apagando' ? null : fase === 'fim' ? (
      <Button variant="primary" onClick={onClose}>
        Fechar
      </Button>
    ) : fase === 'confirmar' ? (
      <>
        <Button variant="ghost" onClick={() => setFase('escolher')}>
          Voltar
        </Button>
        <Button variant="danger" className="gap-1.5" onClick={() => void apagar()}>
          <Trash2 />
          {deVez ? 'Apagar de vez' : 'Mandar pra Lixeira'}
        </Button>
      </>
    ) : (
      <>
        <span className="mr-auto self-center text-[12.5px] text-muted-foreground">
          {escolhidos.length > 0 &&
            `${quantos(escolhidos.length, 'vídeo marcado', 'vídeos marcados')} · ${tamanho(bytes)}`}
        </span>
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          className="gap-1.5"
          disabled={escolhidos.length === 0 || analisando}
          title={analisando ? 'Espere a análise que está rodando terminar' : undefined}
          onClick={() => setFase('confirmar')}
        >
          <HardDrive />
          {escolhidos.length > 0 ? `Liberar ${tamanho(bytes)}` : 'Liberar'}
        </Button>
      </>
    )

  return (
    <Dialog open onOpenChange={(o) => !o && fase !== 'apagando' && onClose()}>
      <DialogContent
        title={titulo}
        description={
          fase === 'escolher'
            ? 'Apaga o vídeo original dos episódios que já foram cortados e reconhecidos. Os cortes ficam.'
            : undefined
        }
        className="w-[min(680px,94vw)]"
        travado={fase === 'apagando'}
        onClose={fase === 'apagando' ? undefined : onClose}
        footer={rodape}
      >
        {fase === 'escolher' && (
          <div className="flex flex-col gap-4">
            {carregando && (
              <p className="flex items-center gap-2 py-6 text-[13px] text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Vendo o que já pode sair…
              </p>
            )}
            {falhou && <p className="py-4 text-[13px] text-danger">Não consegui olhar o disco. Feche e tente de novo.</p>}

            {dados && dados.discos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {dados.discos.map((d) => (
                  <Disco key={d.nome} disco={d} />
                ))}
              </div>
            )}

            {vazio && (
              <p className="rounded-lg border border-border/70 bg-surface-sunken/60 px-3.5 py-3 text-[13px] text-muted-foreground">
                Nenhum vídeo original pra apagar aqui por enquanto.
              </p>
            )}

            {prontos.length > 0 && (
              <Lista grupos={prontos} marcados={marcados} abertos={abertos} alternar={alternar} abrir={abrirGrupo} />
            )}

            {faltam.length > 0 && (
              <section className="flex flex-col gap-2">
                <h3 className="text-[13px] font-semibold">
                  Ainda não dá pra apagar{' '}
                  <span className="font-normal text-muted-foreground">
                    — {quantos(nFaltam, 'episódio só cortado', 'episódios só cortados')} ({tamanho(bytesFaltam)}).
                    Depois de analisar, eles aparecem aqui em cima.
                  </span>
                </h3>
                <div className="flex flex-col overflow-hidden rounded-lg border border-border/70">
                  {faltam.map((g) => (
                    <div
                      key={g.pasta}
                      className="flex items-center gap-3 border-b border-border/50 px-3 py-2 last:border-b-0"
                    >
                      <span className="min-w-0 flex-1 truncate text-[13px]">
                        {g.nome}{' '}
                        <span className="text-muted-foreground">
                          · {quantos(g.itens.length, 'episódio', 'episódios')} · {tamanho(g.bytes)}
                        </span>
                      </span>
                      <Button size="sm" className="gap-1.5" onClick={() => onAnalisar(g.pasta)}>
                        <ScanFace />
                        Analisar o que falta
                      </Button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {broll.length > 0 && (
              <section className="flex flex-col gap-2">
                <button
                  type="button"
                  aria-expanded={verBroll}
                  onClick={() => setVerBroll((v) => !v)}
                  className="flex items-center gap-2 text-left text-[13px]"
                >
                  {verBroll ? (
                    <ChevronDown className="size-4 text-muted-foreground" />
                  ) : (
                    <ChevronRight className="size-4 text-muted-foreground" />
                  )}
                  <span className="font-semibold">Vídeos de B-roll</span>
                  <span className="text-muted-foreground">
                    {quantos(nBroll, 'vídeo já cortado', 'vídeos já cortados')} · {tamanho(bytesBroll)} — marque os que
                    não vai mais usar inteiros
                  </span>
                </button>
                {verBroll && (
                  <Lista
                    grupos={broll}
                    chave="broll:"
                    marcados={marcados}
                    abertos={abertos}
                    alternar={alternar}
                    abrir={abrirGrupo}
                  />
                )}
              </section>
            )}

            {presos.length > 0 && (
              <p className="text-[12px] leading-relaxed text-muted-foreground">
                {quantos(presos.length, 'episódio ficou', 'episódios ficaram')} de fora por segurança (corte faltando no
                disco, ou vídeo usado por outro episódio):{' '}
                {presos
                  .slice(0, 4)
                  .map((i) => `${i.animeTitle} ${episodeLabel(i.season, i.episode, i.kind, i.titulo)}`)
                  .join(', ')}
                {presos.length > 4 ? '…' : ''}
              </p>
            )}
          </div>
        )}

        {fase === 'confirmar' && (
          <div className="flex flex-col gap-4 text-[13px] leading-relaxed">
            <p className="text-[15px] font-semibold">
              Apagar {quantos(escolhidos.length, 'vídeo original', 'vídeos originais')} ({tamanho(bytes)})?
            </p>
            <ul className="flex list-disc flex-col gap-1 pl-4 text-muted-foreground">
              <li>
                <span className="text-foreground">Fica:</span> os cortes, os personagens e os favoritos, aqui e na
                Biblioteca do Dangai. Dá até pra analisar de novo.
              </li>
              <li>
                <span className="text-foreground">Vai embora:</span> cortar esses episódios de novo, as partes puladas
                (abertura, encerramento), as legendas e o Gerar recap do Dangai neles. Pra ter de volta, só baixando
                outra vez.
              </li>
              <li>
                <span className="text-foreground">Estão no BitTorrent?</span> Tire de lá antes, senão ele pode baixar
                tudo de novo.
              </li>
            </ul>
            <div className="flex flex-col gap-2">
              <Opcao
                ligado={!deVez}
                titulo="Mandar pra Lixeira"
                texto="O espaço só volta quando você esvaziar a Lixeira. Se for muita coisa, o Windows apaga os mais antigos dela sozinho."
                onClick={() => setDeVez(false)}
              />
              <Opcao
                ligado={deVez}
                titulo="Apagar de vez"
                texto="Libera o espaço na hora. Não tem como desfazer."
                onClick={() => setDeVez(true)}
              />
            </div>
          </div>
        )}

        {fase === 'apagando' && (
          <div className="flex flex-col gap-3 py-4">
            <p className="flex items-center gap-2 text-[13px]">
              <Loader2 className="size-4 animate-spin text-primary" />
              {andamento && andamento.feitos < andamento.total
                ? `Conferindo os cortes: episódio ${andamento.feitos} de ${andamento.total}…`
                : andamento
                  ? 'Apagando os vídeos…'
                  : 'Conferindo os cortes antes de apagar…'}
            </p>
            <span className="h-1.5 overflow-hidden rounded-full bg-surface-sunken">
              <span
                className="block h-full rounded-full bg-primary transition-[width]"
                style={{ width: `${andamento ? (andamento.feitos / Math.max(andamento.total, 1)) * 100 : 3}%` }}
              />
            </span>
          </div>
        )}

        {fase === 'fim' && fim && (
          <div className="flex flex-col gap-3 text-[13px] leading-relaxed">
            {fim.erro ? (
              <p className="rounded-lg border border-danger/40 bg-danger/[0.08] px-3.5 py-3 text-danger">{fim.erro}</p>
            ) : (
              <p className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                <span>
                  {fim.apagados === 0
                    ? 'Nenhum vídeo foi apagado.'
                    : deVez
                      ? `Pronto: ${quantos(fim.apagados, 'vídeo apagado', 'vídeos apagados')}, ${tamanho(fim.bytes)} liberados.`
                      : `Pronto: ${quantos(fim.apagados, 'vídeo está', 'vídeos estão')} na Lixeira. Esvazie a Lixeira pra ganhar os ${tamanho(fim.bytes)}.`}
                </span>
              </p>
            )}
            {fim.falhas.length > 0 && (
              <div className="rounded-lg border border-warning/40 bg-warning/[0.08] px-3.5 py-2.5 text-[12.5px]">
                <p className="font-semibold">
                  {quantos(fim.falhas.length, 'vídeo ficou', 'vídeos ficaram')} no lugar:
                </p>
                <ul className="mt-1 flex flex-col gap-0.5 text-muted-foreground">
                  {fim.falhas.slice(0, 12).map((f) => (
                    <li key={`${f.episodeId}`} className="truncate" title={f.arquivo}>
                      {f.arquivo} — {f.motivo}
                    </li>
                  ))}
                  {fim.falhas.length > 12 && <li>…e mais {fim.falhas.length - 12}</li>}
                </ul>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Disco({ disco }: { disco: { nome: string; livre: number; total: number } }): JSX.Element {
  const uso = disco.total ? 1 - disco.livre / disco.total : 0
  const apertado = uso > 0.9
  return (
    <div className="flex min-w-[200px] flex-1 flex-col gap-1.5 rounded-lg border border-border/70 bg-surface-sunken/60 px-3.5 py-2.5">
      <span className="flex items-center gap-2 text-[12.5px]">
        <HardDrive className="size-3.5 text-muted-foreground" />
        <span className="font-semibold">Disco {disco.nome}</span>
        <span className={cn('ml-auto', apertado ? 'text-warning' : 'text-muted-foreground')}>
          {tamanho(disco.livre)} livres
        </span>
      </span>
      <span className="h-1.5 overflow-hidden rounded-full bg-surface-hover">
        <span
          className={cn('block h-full rounded-full', apertado ? 'bg-warning' : 'bg-primary')}
          style={{ width: `${uso * 100}%` }}
        />
      </span>
    </div>
  )
}

function Opcao({
  ligado,
  titulo,
  texto,
  onClick
}: {
  ligado: boolean
  titulo: string
  texto: string
  onClick: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={ligado}
      onClick={onClick}
      className={cn(
        'flex items-start gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors',
        ligado ? 'border-primary/60 bg-primary/[0.08]' : 'border-border/70 hover:border-muted'
      )}
    >
      <span
        className={cn(
          'mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border',
          ligado ? 'border-primary' : 'border-muted-foreground/60'
        )}
      >
        {ligado && <span className="size-2 rounded-full bg-primary" />}
      </span>
      <span className="flex flex-col">
        <span className="font-semibold">{titulo}</span>
        <span className="text-[12.5px] text-muted-foreground">{texto}</span>
      </span>
    </button>
  )
}

/** Caixinha de marcar com o meio-termo ("alguns deste anime"). */
function Caixa({
  estado,
  rotulo,
  onClick
}: {
  estado: 'sim' | 'nao' | 'alguns'
  rotulo: string
  onClick: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={estado === 'alguns' ? 'mixed' : estado === 'sim'}
      aria-label={rotulo}
      onClick={onClick}
      className={cn(
        'grid size-[18px] shrink-0 place-items-center rounded border text-[12px] font-bold leading-none transition-colors',
        estado === 'nao'
          ? 'border-muted-foreground/60 text-transparent hover:border-primary'
          : 'border-primary bg-primary text-primary-foreground'
      )}
    >
      {estado === 'alguns' ? '–' : '✓'}
    </button>
  )
}

function Lista({
  grupos,
  chave = '',
  marcados,
  abertos,
  alternar,
  abrir
}: {
  grupos: Grupo[]
  /** Prefixo pra não confundir o mesmo anime nas duas listas. */
  chave?: string
  marcados: Set<number>
  abertos: Set<string>
  alternar: (ids: number[], ligar: boolean) => void
  abrir: (k: string) => void
}): JSX.Element {
  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-border/70">
      {grupos.map((g) => {
        const k = chave + g.pasta
        const ids = g.itens.map((i) => i.episodeId)
        const n = ids.filter((id) => marcados.has(id)).length
        const aberto = abertos.has(k)
        return (
          <div key={k} className="border-b border-border/50 last:border-b-0">
            <div className="flex items-center gap-3 px-3 py-2">
              <Caixa
                estado={n === 0 ? 'nao' : n === ids.length ? 'sim' : 'alguns'}
                rotulo={`Marcar ${g.nome}`}
                onClick={() => alternar(ids, n < ids.length)}
              />
              <button
                type="button"
                aria-expanded={aberto}
                onClick={() => abrir(k)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left text-[13px]"
              >
                <span className="truncate font-medium">{g.nome}</span>
                <span className="shrink-0 text-muted-foreground">
                  {chave
                    ? quantos(g.itens.length, 'vídeo', 'vídeos')
                    : quantos(g.itens.length, 'episódio', 'episódios')}
                </span>
                <span className="ml-auto shrink-0 tabular-nums">{tamanho(g.bytes)}</span>
                {aberto ? (
                  <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                )}
              </button>
            </div>
            {aberto && (
              <div className="flex flex-col gap-0.5 border-t border-border/40 bg-surface-sunken/50 px-3 py-2">
                {g.itens.map((i) => {
                  const ligado = marcados.has(i.episodeId)
                  return (
                    <label
                      key={i.episodeId}
                      className="flex cursor-pointer items-center gap-3 rounded px-1 py-1 text-[12.5px] hover:bg-surface-hover/60"
                      title={i.source}
                    >
                      <Caixa
                        estado={ligado ? 'sim' : 'nao'}
                        rotulo={episodeLabel(i.season, i.episode, i.kind, i.titulo)}
                        onClick={() => alternar([i.episodeId], !ligado)}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {episodeLabel(i.season, i.episode, i.kind, i.titulo)}
                      </span>
                      {i.kind !== 'BROLL' && (
                        <span className={cn('shrink-0', pctDe(i) < 10 ? 'text-warning' : 'text-muted-foreground')}>
                          {pctDe(i)}% com personagem
                        </span>
                      )}
                      <span className="w-16 shrink-0 text-right tabular-nums">{tamanho(i.bytes)}</span>
                    </label>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
