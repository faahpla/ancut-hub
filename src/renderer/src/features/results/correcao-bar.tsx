import { Check, Loader2, ScanFace, Undo2, UserX, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { cn, episodeLabel } from '@/lib/utils'
import { useCorrecaoStore } from '@/stores/correcao-store'
import { HoverPreview } from './hover-preview'

/**
 * O que aconteceu depois de um "Não é o Nozel": o que saiu, o Desfazer, e as
 * outras cenas com aquele rosto. Ver `correcao-store`.
 */
export function CorrecaoBar(): JSX.Element | null {
  const { de, para, passos, procurando, achadas, erro, desfazer, dispensar } =
    useCorrecaoStore()
  const [vendo, setVendo] = useState(false)

  // Trocou de busca: a grade aberta era da anterior.
  useEffect(() => setVendo(false), [achadas])

  // Ctrl+Z, menos onde se digita.
  useEffect(() => {
    if (!de) return
    const tecla = (e: KeyboardEvent): void => {
      const alvo = e.target as HTMLElement | null
      if (alvo && (alvo.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName))) return
      if ((e.key === 'z' || e.key === 'Z') && e.ctrlKey && !vendo) {
        e.preventDefault()
        void desfazer()
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [de, desfazer, vendo])

  if (!de) return null
  const n = passos.reduce((s, p) => s + p.n, 0)
  const p = passos.reduce((s, x) => s + x.passou, 0)
  const m = achadas?.length ?? 0

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-primary/30 bg-primary/[0.06] px-3.5 py-2 text-[12.5px]">
      <UserX className="size-4 shrink-0 text-primary" />
      <span>
        {n === 0 ? (
          !erro && <>Tirando de <b>{de.nome}</b>…</>
        ) : (
          <>
            {n === 1 ? 'Tirei 1 cena' : `Tirei ${n} cenas`} de <b>{de.nome}</b>
            {para && p === n && <> e passei pra <b>{para.nome}</b></>}
            {para && p > 0 && p < n && <> ({p} {p === 1 ? 'foi' : 'foram'} pra <b>{para.nome}</b>)</>}.
          </>
        )}
      </span>
      {n > 0 && (
        <Button size="sm" variant="ghost" className="gap-1.5" title="Ctrl+Z" onClick={() => void desfazer()}>
          <Undo2 />
          Desfazer
        </Button>
      )}
      <span className="flex-1" />
      {erro ? (
        <span className="text-danger">{erro}</span>
      ) : procurando ? (
        <span className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          Procurando esse mesmo rosto no resto do anime…
        </span>
      ) : m > 0 ? (
        <>
          <span>
            Achei <b>mais {m} {m === 1 ? 'cena' : 'cenas'}</b> de {de.nome} com esse mesmo rosto.
          </span>
          <Button size="sm" variant="primary" className="gap-1.5" onClick={() => setVendo(true)}>
            <ScanFace />
            Ver e tirar
          </Button>
        </>
      ) : achadas ? (
        <span className="text-muted-foreground">Não achei esse rosto em outra cena de {de.nome}.</span>
      ) : null}
      <Button size="sm" variant="ghost" aria-label="Fechar" onClick={dispensar}>
        <X />
      </Button>

      <Dialog open={vendo} onOpenChange={(o) => !o && setVendo(false)}>
        {vendo && achadas && <MesmoRosto onFechar={() => setVendo(false)} />}
      </Dialog>
    </div>
  )
}

function MesmoRosto({ onFechar }: { onFechar: () => void }): JSX.Element | null {
  const { de, para, achadas, prefixo, responder } = useCorrecaoStore()
  const [fora, setFora] = useState<Set<number>>(() => new Set(achadas?.map((s) => s.id)))
  const [mover, setMover] = useState(true)
  if (!de || !achadas) return null

  const trocar = (id: number): void => {
    const novo = new Set(fora)
    if (!novo.delete(id)) novo.add(id)
    setFora(novo)
  }
  const url = (rel: string): string | null => (prefixo && rel ? prefixo + encodeURIComponent(rel) : null)
  const ficam = achadas.length - fora.size
  const vao = achadas.filter((s) => s.deAgora && fora.has(s.id)).length

  return (
    <DialogContent
      className="w-[min(1080px,94vw)]"
      title={`Essas também não são de ${de.nome}?`}
      description={
        <>
          As marcadas saem de {de.nome}. Se alguma for mesmo de {de.nome}, clique nela pra desmarcar: ela
          fica confirmada e não aparece mais aqui.
        </>
      }
      onClose={onFechar}
      footer={
        <>
          {para && vao > 0 && (
            <label className="mr-auto flex cursor-pointer items-center gap-2 text-[12.5px]">
              <input type="checkbox" checked={mover} onChange={(e) => setMover(e.target.checked)} className="accent-primary" />
              Passar {vao === fora.size ? '' : `${vao} delas `}pra {para.nome}
            </label>
          )}
          <Button variant="ghost" onClick={onFechar}>
            Agora não
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              onFechar()
              void responder(
                [...fora],
                achadas.filter((s) => !fora.has(s.id)).map((s) => s.id),
                mover
              )
            }}
          >
            {fora.size === 0
              ? `São todas de ${de.nome}`
              : `Tirar ${fora.size} ${fora.size === 1 ? 'cena' : 'cenas'}${ficam > 0 ? ` e manter ${ficam}` : ''}`}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-2.5 p-0.5">
        {achadas.map((s) => {
          const sai = fora.has(s.id)
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={sai}
              onClick={() => trocar(s.id)}
              className={cn(
                'relative overflow-hidden rounded-md border bg-surface-sunken text-left transition-all',
                sai ? 'border-primary shadow-[0_0_0_1px_hsl(var(--primary)/0.5)]' : 'border-border opacity-60'
              )}
            >
              <span
                className={cn(
                  'absolute left-1.5 top-1.5 z-10 grid size-5 place-items-center rounded border',
                  sai ? 'border-primary bg-primary text-primary-foreground' : 'border-white/40 bg-black/50'
                )}
              >
                {sai && <Check className="size-3.5" strokeWidth={3} />}
              </span>
              <span className="relative block aspect-video w-full overflow-hidden bg-black/40">
                <HoverPreview thumb={url(s.keyframe)} clip={url(s.file)} />
              </span>
              <span className="flex justify-between px-2 py-1.5 text-[11px] text-muted-foreground">
                <span>{episodeLabel(s.season, s.episode, s.kind)}</span>
                <span className="tabular">#{String(s.idx).padStart(4, '0')}</span>
              </span>
            </button>
          )
        })}
      </div>
    </DialogContent>
  )
}
