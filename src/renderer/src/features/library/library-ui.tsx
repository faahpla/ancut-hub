import { LayoutGrid, List, type LucideIcon, Rows3 } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/utils'

/**
 * Peças da Biblioteca repaginada (12/2026): o jeito de ver e a ordem.
 *
 * O pedido do FAAH: "tá bem bonito com as fotos, mas está bem ruim de usar —
 * não posso mudar a ordem e tá muito grande, tenho que rolar muito até achar
 * o que eu quero". Então cada lista (os títulos e os episódios de um título)
 * ganhou três tamanhos e uma ordem, e as duas escolhas ficam guardadas.
 */

/** Estado que sobrevive a fechar o app (localStorage), com valor padrão. */
export function useLembrado<T extends string>(
  chave: string,
  padrao: T,
  validos: readonly T[]
): [T, (v: T) => void] {
  const [valor, setValor] = useState<T>(() => {
    try {
      const v = localStorage.getItem(chave) as T | null
      return v && validos.includes(v) ? v : padrao
    } catch {
      return padrao
    }
  })
  const trocar = (v: T): void => {
    setValor(v)
    try {
      localStorage.setItem(chave, v)
    } catch {
      /* sem armazenamento: vale só nesta sessão */
    }
  }
  return [valor, trocar]
}

/** Lista guardada (os títulos fixados no topo). */
export function useListaLembrada(chave: string): [string[], (v: string[]) => void] {
  const [valor, setValor] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(chave) ?? '[]')
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
    } catch {
      return []
    }
  })
  const trocar = (v: string[]): void => {
    setValor(v)
    try {
      localStorage.setItem(chave, JSON.stringify(v))
    } catch {
      /* idem */
    }
  }
  return [valor, trocar]
}

export type Visao = 'capas' | 'compacto' | 'lista'
export const VISOES: readonly Visao[] = ['capas', 'compacto', 'lista']

const ICONES: Record<Visao, { icone: LucideIcon; rotulo: string }> = {
  capas: { icone: LayoutGrid, rotulo: 'Capas grandes' },
  compacto: { icone: Rows3, rotulo: 'Capas pequenas' },
  lista: { icone: List, rotulo: 'Lista' }
}

/** Os três jeitos de ver, como botões de ícone com nome no tooltip. */
export function TrocaVisao({ valor, onChange }: { valor: Visao; onChange: (v: Visao) => void }): JSX.Element {
  return (
    <div className="inline-flex gap-0.5 rounded-lg border border-border/70 bg-surface-sunken/70 p-0.5" role="group" aria-label="Jeito de ver">
      {VISOES.map((v) => {
        const { icone: Icone, rotulo } = ICONES[v]
        return (
          <button
            key={v}
            type="button"
            title={rotulo}
            aria-label={rotulo}
            aria-pressed={valor === v}
            onClick={() => onChange(v)}
            className={cn(
              'grid h-8 w-9 place-items-center rounded-md transition-colors',
              valor === v ? 'bg-surface-hover text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Icone className="size-4" />
          </button>
        )
      })}
    </div>
  )
}

/** Abas de filtro (Tudo / Animes / Filmes, ou as temporadas). */
export function Segmentado<T extends string | number>({
  opcoes,
  valor,
  onChange
}: {
  opcoes: { id: T; rotulo: React.ReactNode; n?: number; title?: string }[]
  valor: T
  onChange: (v: T) => void
}): JSX.Element {
  return (
    <div className="inline-flex flex-wrap gap-0.5 rounded-lg border border-border/70 bg-surface-sunken/70 p-0.5">
      {opcoes.map((o) => (
        <button
          key={String(o.id)}
          type="button"
          title={o.title}
          onClick={() => onChange(o.id)}
          aria-pressed={valor === o.id}
          className={cn(
            'flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-semibold transition-colors',
            valor === o.id ? 'bg-surface-hover text-foreground' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {o.rotulo}
          {o.n !== undefined && <span className="font-medium text-muted-foreground">{o.n}</span>}
        </button>
      ))}
    </div>
  )
}

/** A caixa de escolher a ordem, com o mesmo visual das outras. */
export function SeletorOrdem<T extends string>({
  valor,
  opcoes,
  onChange
}: {
  valor: T
  opcoes: readonly (readonly [T, string])[]
  onChange: (v: T) => void
}): JSX.Element {
  return (
    <label className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
      Ordem
      <select
        aria-label="Ordem"
        value={valor}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-9 rounded-lg border border-border bg-surface-sunken/80 px-2.5 text-[13px] text-foreground outline-none focus:border-primary/60"
      >
        {opcoes.map(([id, rotulo]) => (
          <option key={id} value={id}>
            {rotulo}
          </option>
        ))}
      </select>
    </label>
  )
}

/**
 * "hoje", "ontem", "há 3 dias", "12/11". O banco grava em UTC
 * (CURRENT_TIMESTAMP do SQLite), sem fuso no texto.
 */
export function quando(processedAt: string | null | undefined): string {
  if (!processedAt) return ''
  const d = new Date(processedAt.replace(' ', 'T') + (processedAt.includes('Z') ? '' : 'Z'))
  if (Number.isNaN(d.getTime())) return ''
  const hoje = new Date()
  const zero = (x: Date): number => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const dias = Math.round((zero(hoje) - zero(d)) / 86_400_000)
  if (dias <= 0) return 'hoje'
  if (dias === 1) return 'ontem'
  if (dias < 7) return `há ${dias} dias`
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    ...(d.getFullYear() !== hoje.getFullYear() ? { year: '2-digit' } : {})
  })
}

/** A barrinha fina de quanto já tem personagem, com a cor da Cobertura. */
export function BarraFina({ marcadas, cenas, className }: { marcadas: number; cenas: number; className?: string }): JSX.Element {
  const pct = cenas ? Math.round((marcadas / cenas) * 100) : 0
  return (
    <span className={cn('block h-[4px] overflow-hidden rounded-full bg-muted/70', className)}>
      <span
        className={cn('block h-full rounded-full', pct >= 60 ? 'bg-primary' : 'bg-warning')}
        style={{ width: `${pct}%` }}
      />
    </span>
  )
}
