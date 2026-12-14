// Keeps a category marker attached to its heading when Enter is pressed in the heading.
// The marker only counts on the line directly under the heading, and it is often hidden,
// so the new line goes below it instead of in between.

import { Extension, Prec } from "@codemirror/state"
import { EditorView, keymap } from "@codemirror/view"
import { findSections } from "./sections"

// Returns false to let Enter do what it normally does
function enterInTaggedHeading(view: EditorView): boolean {
  const { state } = view
  if (state.readOnly || state.selection.ranges.length > 1) return false

  const { from, to } = state.selection.main
  const heading = state.doc.lineAt(from)
  if (to > heading.to) return false
  // With no heading text before the cursor, Enter moves the heading and its marker down together
  if (!/^#{1,6}\s+\S/.test(state.sliceDoc(heading.from, from))) return false

  const sections = findSections(state.doc.toString().split("\n"))
  const section = sections.find((item) => item.headingLine === heading.number - 1)
  if (!section || section.markerLine === null) return false

  const markerEnd = state.doc.line(section.markerLine + 1).to
  // Any heading text after the cursor moves to the new line, as it would in an untagged heading
  const rest = state.sliceDoc(to, heading.to).trimStart()
  view.dispatch({
    changes: [
      { from, to: heading.to },
      { from: markerEnd, insert: state.lineBreak + rest },
    ],
    // The start of the new line, allowing for the text removed from the heading
    selection: { anchor: markerEnd - (heading.to - from) + 1 },
    scrollIntoView: true,
    userEvent: "input",
  })
  return true
}

export function enterKeyExtension(): Extension {
  // Runs before Obsidian's own handling of Enter
  return Prec.highest(keymap.of([{ key: "Enter", run: enterInTaggedHeading }]))
}
