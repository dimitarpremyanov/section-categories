// Keeps a category marker attached to its heading when Enter or Backspace is pressed around it.
// The marker only counts on the line directly under the heading, and it is often hidden,
// so both keys act as if the heading and the text below the marker were next to each other.

import { EditorState, Extension, Prec } from "@codemirror/state"
import { EditorView, keymap } from "@codemirror/view"
import { findSections } from "./sections"

// Each handler returns false to let the key do what it normally does

// Puts the new line below the marker, instead of between the heading and the marker
function enterInTaggedHeading(view: EditorView): boolean {
  const { state } = view
  if (state.readOnly || state.selection.ranges.length > 1) return false

  const { from, to } = state.selection.main
  const heading = state.doc.lineAt(from)
  if (to > heading.to) return false
  // With no heading text before the cursor, Enter moves the heading and its marker down together
  if (!/^#{1,6}\s+\S/.test(state.sliceDoc(heading.from, from))) return false

  const section = sectionsIn(state).find((item) => item.headingLine === heading.number - 1)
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

// Joins the line below the marker onto the heading, instead of onto the marker
function backspaceBelowMarker(view: EditorView): boolean {
  const { state } = view
  if (state.readOnly || state.selection.ranges.length > 1 || !state.selection.main.empty) return false

  const line = state.doc.lineAt(state.selection.main.head)
  // The marker is at least the second line of a note, so the text below it is at least the third
  if (state.selection.main.head !== line.from || line.number < 3) return false

  const section = sectionsIn(state).find((item) => item.markerLine === line.number - 2)
  if (!section) return false

  const heading = state.doc.line(section.headingLine + 1)
  view.dispatch({
    changes: [
      { from: heading.to, insert: line.text },
      // Starts at the end of the marker, so the line break goes too
      { from: line.from - 1, to: line.to },
    ],
    selection: { anchor: heading.to },
    scrollIntoView: true,
    userEvent: "delete.backward",
  })
  return true
}

function sectionsIn(state: EditorState) {
  return findSections(state.doc.toString().split("\n"))
}

export function markerKeysExtension(): Extension {
  // Runs before Obsidian's own handling of these keys
  return Prec.highest(
    keymap.of([
      { key: "Enter", run: enterInTaggedHeading },
      { key: "Backspace", run: backspaceBelowMarker, shift: backspaceBelowMarker },
      // Deleting a whole word or line also removes the line break when the cursor is at the start
      { key: "Mod-Backspace", run: backspaceBelowMarker },
      { mac: "Alt-Backspace", run: backspaceBelowMarker },
    ])
  )
}
