import { useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { ContextMenu, type ContextMenuItem } from '@/components/ui/context-menu'

/**
 * Um botão que abre um menu embaixo dele. É onde fica o que se usa de vez em
 * quando: na frente ficam só as ações do dia a dia.
 */
export function MenuBotao({
  items,
  children,
  ...props
}: {
  items: ContextMenuItem[]
  children: ReactNode
  size?: 'sm' | 'icon'
  variant?: 'ghost' | 'secondary'
  className?: string
  title?: string
  'aria-label'?: string
}): JSX.Element {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  // Clicar no botão com o menu aberto fecha (o menu fecha no `mousedown`), e
  // o `click` que vem depois não pode abrir de novo.
  const fechouEm = useRef(0)
  return (
    <>
      <Button
        {...props}
        aria-haspopup="menu"
        aria-expanded={pos !== null}
        onClick={(e) => {
          if (Date.now() - fechouEm.current < 300) return
          const r = e.currentTarget.getBoundingClientRect()
          setPos({ x: r.left, y: r.bottom + 4 })
        }}
      >
        {children}
      </Button>
      {pos && (
        <ContextMenu
          x={pos.x}
          y={pos.y}
          items={items}
          onClose={() => {
            fechouEm.current = Date.now()
            setPos(null)
          }}
        />
      )}
    </>
  )
}
