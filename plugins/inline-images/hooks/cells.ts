import type { PixelSize } from './picture'

export type CellSize = { width: number; height: number }

export type CellBox = { columns: number; rows: number }

const MAX_IMAGE_CELLS = 255

export function fitToCells(size: PixelSize, cell: CellSize, limits: CellBox): CellBox {
  const maxColumns = clamp(limits.columns, MAX_IMAGE_CELLS)
  const maxRows = clamp(limits.rows, MAX_IMAGE_CELLS)
  const scale = Math.min(
    1,
    (maxColumns * cell.width) / size.width,
    (maxRows * cell.height) / size.height,
  )
  const rows = clamp((size.height * scale) / cell.height, maxRows)
  const drawnWidth = (rows * cell.height * size.width) / size.height
  return { columns: clamp(drawnWidth / cell.width, maxColumns), rows }
}

function clamp(value: number, max: number): number {
  return Math.min(max, Math.max(1, Math.round(value)))
}
