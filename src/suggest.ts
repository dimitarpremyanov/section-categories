// Suggests categories while a marker is typed by hand, like "%% category: Cri"

import {
  App,
  Editor,
  EditorPosition,
  EditorSuggest,
  EditorSuggestContext,
  EditorSuggestTriggerInfo,
} from "obsidian"
import { findSections, sameName } from "./sections"
import type { Category } from "./settings"

interface TypedName {
  // Where the name around the cursor starts and ends
  start: number
  end: number
  // The part of it before the cursor
  query: string
  // The other names in the marker
  others: string[]
  // Whether the marker already has its closing %%
  isClosed: boolean
}

const MARKER_START = /^\s*%%\s*category:/i

// Finds the name being typed in a marker, or returns null if the cursor is not in one
export function typedName(line: string, cursor: number): TypedName | null {
  const opening = MARKER_START.exec(line)
  if (!opening || cursor < opening[0].length) return null
  const namesStart = opening[0].length
  const closing = line.indexOf("%%", namesStart)
  const namesEnd = closing === -1 ? line.length : closing
  if (cursor > namesEnd) return null

  const commaBefore = line.slice(namesStart, cursor).lastIndexOf(",")
  const from = commaBefore === -1 ? namesStart : namesStart + commaBefore + 1
  const commaAfter = line.slice(cursor, namesEnd).indexOf(",")
  const to = commaAfter === -1 ? namesEnd : cursor + commaAfter

  // Leaves out the spaces around the name, unless the cursor is in them
  const spaces = line.slice(from, cursor).length - line.slice(from, cursor).trimStart().length
  const start = from + spaces
  const end = Math.max(cursor, start + line.slice(start, to).trimEnd().length)
  const others = `${line.slice(namesStart, from)},${line.slice(to, namesEnd)}`
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name.length > 0)
  return { start, end, query: line.slice(start, cursor).trim(), others, isClosed: closing !== -1 }
}

// Puts the chosen name in place of the one being typed, and closes the marker if needed
export function completeName(line: string, typed: TypedName, name: string): string {
  const before = line.slice(0, typed.start)
  const after = line.slice(typed.end)
  const start = /\s$/.test(before) ? before : before + " "
  if (!typed.isClosed) return `${start}${name}${after.trimEnd()} %%`
  return `${start}${name}${after.startsWith("%%") ? " " : ""}${after}`
}

// The categories that fit what is typed, with those starting with it first
export function suggestionsFor(typed: TypedName, categories: Category[]): Category[] {
  const query = typed.query.toLowerCase()
  const available = categories.filter(
    (category) =>
      category.name.toLowerCase().includes(query) &&
      !typed.others.some((name) => sameName(name, category.name)) &&
      // Nothing is left to do for a finished name, and a list would get in the way of Enter
      !(typed.isClosed && sameName(category.name, query))
  )
  const startsWithQuery = (category: Category): boolean => category.name.toLowerCase().startsWith(query)
  return [...available.filter(startsWithQuery), ...available.filter((category) => !startsWithQuery(category))]
}

export class CategorySuggest extends EditorSuggest<Category> {
  constructor(
    app: App,
    private categories: () => Category[]
  ) {
    super(app)
  }

  onTrigger(cursor: EditorPosition, editor: Editor): EditorSuggestTriggerInfo | null {
    // Called on every key, so the quick check comes first
    const typed = typedName(editor.getLine(cursor.line), cursor.ch)
    if (!typed) return null
    // Markers only count directly under a heading
    const sections = findSections(editor.getValue().split("\n"))
    if (!sections.some((section) => section.headingLine === cursor.line - 1)) return null
    return { start: { line: cursor.line, ch: typed.start }, end: cursor, query: typed.query }
  }

  getSuggestions({ editor, end }: EditorSuggestContext): Category[] {
    const typed = typedName(editor.getLine(end.line), end.ch)
    return typed ? suggestionsFor(typed, this.categories()) : []
  }

  renderSuggestion(category: Category, el: HTMLElement): void {
    el.addClass("sc-suggestion")
    el.createSpan({ cls: "sc-swatch" }).style.setProperty("--sc-colour", category.colour)
    el.createSpan({ text: category.name })
  }

  selectSuggestion(category: Category): void {
    if (!this.context) return
    const { editor, end } = this.context
    const line = editor.getLine(end.line)
    const typed = typedName(line, end.ch)
    if (!typed) return
    const completed = completeName(line, typed, category.name)
    editor.replaceRange(completed, { line: end.line, ch: 0 }, { line: end.line, ch: line.length })
    // After the closing %%, so pressing Enter next does not split the marker
    editor.setCursor({ line: end.line, ch: completed.length })
  }
}
