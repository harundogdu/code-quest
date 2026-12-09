// What a drawn terminal tree looks like as rows of text: a Box in a column stacks its children, a Box in a row sets them
// side by side (a fixed `width`, the `gap` and a `paddingLeft` count), a Button is `[ label ]`, a Text is its string
// children. `isCut` says whether any row was wider than the room it had, which the host clips at a truncating Text.
import type { RenderElement } from 'claude-code'

import { cellsOf } from '../hooks/terminal'

type Props = Record<string, unknown>
type Node = { type?: string; props?: Props; children?: Node[] } | string | null | undefined | boolean

const pad = (text: string, cells: number) => text + ' '.repeat(Math.max(0, cells - cellsOf(text)))
const isDrawn = (node: Node): node is Exclude<Node, null | undefined | boolean> => node !== null && node !== undefined && typeof node !== 'boolean'
const propOf = (node: Node, name: string) => (typeof node === 'object' && node !== null ? node.props?.[name] : undefined)

const blockOf = (node: Node): string[] => {
  if (!isDrawn(node)) {
    return []
  }
  if (typeof node === 'string') {
    return node.split('\n')
  }
  if (node.type === 'Button') {
    return [`[ ${String(node.props?.label)} ]`]
  }
  const kids = (node.children ?? []).filter(isDrawn)
  if (node.type === 'Text') {
    return kids
      .map(kid => blockOf(kid).join('\n'))
      .join('')
      .split('\n')
  }
  if (node.type !== 'Box') {
    return []
  }
  const blocks = kids.map(blockOf)
  // A round border is a row above and a row below.
  const framed = (rows: string[]) => (node.props?.borderStyle === undefined ? rows : ['╭─╮', ...rows, '╰─╯'])
  if (node.props?.flexDirection !== 'row') {
    return framed(blocks.flat())
  }
  const gap = Number(node.props.gap ?? 0)
  const height = Math.max(1, ...blocks.map(block => block.length))
  const widths = kids.map((kid, i) => {
    const own = Number(propOf(kid, 'width'))

    return (Number.isFinite(own) ? own : Math.max(0, ...(blocks[i] ?? []).map(cellsOf))) + Number(propOf(kid, 'paddingLeft') ?? 0)
  })
  const rows: string[] = []
  for (let line = 0; line < height; line += 1) {
    const cells = kids.map((kid, i) => `${' '.repeat(Number(propOf(kid, 'paddingLeft') ?? 0))}${blocks[i]?.[line] ?? ''}`)
    rows.push(
      cells
        .map((cell, i) => (i === cells.length - 1 ? cell : pad(cell, widths[i] ?? 0)))
        .join(' '.repeat(gap))
        .trimEnd(),
    )
  }

  return framed(rows)
}

/** The tree as rows, each clipped to `columns` the way a truncating Text is; `isCut` is true when one was clipped. */
export const rowsOf = (tree: RenderElement, columns: number) => {
  const raw = blockOf(tree as Node)
  const clip = (row: string) => {
    let kept = ''
    for (const char of row) {
      if (cellsOf(kept + char) > columns) {
        break
      }
      kept += char
    }

    return kept
  }

  return { rows: raw.map(clip), isCut: raw.some(row => cellsOf(row) > columns) }
}
