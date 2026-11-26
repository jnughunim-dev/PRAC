export const REST_DURATION = 1400
export const REFILL_DURATION = 4200
export const POP_THRESHOLD = .7

export function inflationAt(poppedAt: number | null, now: number): number {
  if (poppedAt === null) return 1
  const t = Math.max(0, Math.min(1, (now - poppedAt - REST_DURATION) / REFILL_DURATION))
  return t * t * (3 - 2 * t)
}

export function canPop(poppedAt: number | null, now: number): boolean {
  return inflationAt(poppedAt, now) >= POP_THRESHOLD
}

export interface Point { x: number; y: number }
export interface GridLayout {
  left: number; top: number; width: number; height: number; columns: number; rows: number; gap: number
}

/** Test the entire pointer segment, so fast drags cannot skip bubbles between events. */
export function bubblesOnPath(from: Point, to: Point, layout: GridLayout): number[] {
  const cellWidth = (layout.width - layout.gap * (layout.columns - 1)) / layout.columns
  const cellHeight = (layout.height - layout.gap * (layout.rows - 1)) / layout.rows
  const radius = Math.min(cellWidth, cellHeight) * .46
  const dx = to.x - from.x
  const dy = to.y - from.y
  const lengthSquared = dx * dx + dy * dy
  const hits: { index: number; progress: number }[] = []
  for (let row = 0; row < layout.rows; row++) {
    for (let column = 0; column < layout.columns; column++) {
      const x = layout.left + column * (cellWidth + layout.gap) + cellWidth / 2
      const y = layout.top + row * (cellHeight + layout.gap) + cellHeight / 2
      const progress = lengthSquared ? Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / lengthSquared)) : 0
      if (Math.hypot(x - from.x - dx * progress, y - from.y - dy * progress) <= radius) hits.push({ index: row * layout.columns + column, progress })
    }
  }
  return hits.sort((a, b) => a.progress - b.progress).map(hit => hit.index)
}

export function popVariant(random = Math.random): 0 | 1 | 2 {
  return Math.min(2, Math.max(0, Math.floor(random() * 3))) as 0 | 1 | 2
}
