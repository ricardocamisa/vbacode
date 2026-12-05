import { useCallback, useEffect, useState } from 'react'

type SplitterAxis = 'x' | 'y'

interface SplitterProps {
  axis: SplitterAxis
  label: string
  value: number
  min: number
  max: number
  /** Aumentar o valor quando o rato se move para a esquerda (painel da direita). */
  invert?: boolean
  reset: number
  onChange: (value: number) => void
}

const STEP = 16
const LARGE_STEP = 48

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * Separador arrastável entre painéis. O valor representa a largura (eixo x) ou
 * a altura (eixo y) do painel adjacente. O rato e o teclado usam a mesma
 * direção: arrastar para a esquerda aumenta um painel à direita.
 */
export function Splitter(props: SplitterProps): React.JSX.Element {
  const { axis, label, value, min, max, invert, reset, onChange } = props
  const [dragging, setDragging] = useState(false)

  const beginDrag = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return
      event.preventDefault()
      const origin = axis === 'x' ? event.clientX : event.clientY
      const startValue = value
      const sign = invert ? -1 : 1
      const body = document.body
      setDragging(true)
      body.classList.add(axis === 'x' ? 'resizing-x' : 'resizing-y')

      const move = (moveEvent: PointerEvent): void => {
        const position = axis === 'x' ? moveEvent.clientX : moveEvent.clientY
        onChange(clamp(startValue + (position - origin) * sign, min, max))
      }

      const end = (): void => {
        setDragging(false)
        body.classList.remove('resizing-x', 'resizing-y')
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', end)
        window.removeEventListener('pointercancel', end)
      }

      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', end)
      window.addEventListener('pointercancel', end)
    },
    [axis, invert, max, min, onChange, value]
  )

  useEffect(
    () => () => {
      document.body.classList.remove('resizing-x', 'resizing-y')
    },
    []
  )

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const step = event.shiftKey ? LARGE_STEP : STEP
    const grow =
      axis === 'x'
        ? event.key === (invert ? 'ArrowLeft' : 'ArrowRight')
        : event.key === (invert ? 'ArrowDown' : 'ArrowUp')
    const shrink =
      axis === 'x'
        ? event.key === (invert ? 'ArrowRight' : 'ArrowLeft')
        : event.key === (invert ? 'ArrowUp' : 'ArrowDown')
    if (!grow && !shrink) return
    event.preventDefault()
    onChange(clamp(value + (grow ? step : -step), min, max))
  }

  return (
    <div
      className={`splitter splitter-${axis} ${dragging ? 'dragging' : ''}`}
      role="separator"
      aria-label={label}
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      tabIndex={0}
      onPointerDown={beginDrag}
      onDoubleClick={() => onChange(reset)}
      onKeyDown={onKeyDown}
      title={`${label} — arraste ou use as setas; duplo clique repõe`}
    >
      <span className="splitter-line" />
    </div>
  )
}
