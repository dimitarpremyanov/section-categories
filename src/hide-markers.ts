// Hides category markers in live preview, unless the cursor is on the marker or its heading.
// Source mode always shows them.

import { EditorSelection, EditorState, Extension, Prec, Range, StateField } from "@codemirror/state"
import { Decoration, DecorationSet, EditorView, WidgetType } from "@codemirror/view"
import { editorLivePreviewField } from "obsidian"
import { refreshEffect } from "./editor"
import { findSections } from "./sections"

interface Marker {
  headingStart: number
  headingEnd: number
  markerEnd: number
  names: string[]
  colours: string[]
}

interface HiddenMarkers {
  live: boolean
  markers: Marker[]
  decorations: DecorationSet
}

// Stands in for the marker of a section with several categories, as the band only shows the first
class CategoryDots extends WidgetType {
  constructor(
    private names: string[],
    private colours: string[]
  ) {
    super()
  }

  eq(other: CategoryDots): boolean {
    return this.names.join() === other.names.join() && this.colours.join() === other.colours.join()
  }

  toDOM(view: EditorView): HTMLElement {
    const document = view.dom.ownerDocument
    const dots = document.createElement("span")
    dots.className = "sc-heading-dots"
    dots.setAttribute("aria-label", this.names.join(", "))
    for (const colour of this.colours) {
      const dot = document.createElement("span")
      dot.className = "sc-dot"
      dot.style.setProperty("--sc-colour", colour)
      dots.appendChild(dot)
    }
    return dots
  }

  // Lets a click on the dots move the cursor to the heading, which shows the marker
  ignoreEvent(): boolean {
    return false
  }
}

function findMarkers(state: EditorState, colourFor: (name: string) => string | null): Marker[] {
  const markers: Marker[] = []
  for (const { headingLine, markerLine, categories } of findSections(state.doc.toString().split("\n"))) {
    if (markerLine === null || categories.length === 0) continue
    const colours = categories.map(colourFor).filter((colour): colour is string => colour !== null)
    // A marker with a name that matches no category stays visible, so typos can be spotted
    if (colours.length < categories.length) continue
    const heading = state.doc.line(headingLine + 1)
    markers.push({
      headingStart: heading.from,
      headingEnd: heading.to,
      markerEnd: state.doc.line(markerLine + 1).to,
      names: categories,
      colours,
    })
  }
  return markers
}

function decorate(markers: Marker[], selection: EditorSelection): DecorationSet {
  const hidden: Range<Decoration>[] = []
  for (const { headingStart, headingEnd, markerEnd, names, colours } of markers) {
    if (selection.ranges.some((range) => range.from <= markerEnd && range.to >= headingStart)) continue
    const widget = names.length > 1 ? new CategoryDots(names, colours) : undefined
    // Starts before the line break, so no empty line is left behind
    hidden.push(Decoration.replace({ widget }).range(headingEnd, markerEnd))
  }
  return Decoration.set(hidden)
}

export function hideMarkersExtension(colourFor: (name: string) => string | null): Extension {
  const build = (state: EditorState, known?: Marker[]): HiddenMarkers => {
    const live = state.field(editorLivePreviewField, false) ?? false
    if (!live) return { live, markers: [], decorations: Decoration.none }
    const markers = known ?? findMarkers(state, colourFor)
    return { live, markers, decorations: decorate(markers, state.selection) }
  }

  // Hiding a line break is only allowed from a state field, not from a view plugin
  const field = StateField.define<HiddenMarkers>({
    create: (state) => build(state),
    update(value, transaction) {
      const { state } = transaction
      const live = state.field(editorLivePreviewField, false) ?? false
      const refreshed = transaction.effects.some((effect) => effect.is(refreshEffect))
      if (transaction.docChanged || refreshed || live !== value.live) return build(state)
      // Moving the cursor does not move the markers, so the note is not searched again
      if (transaction.selection) return build(state, value.markers)
      return value
    },
    provide: (self) => EditorView.decorations.from(self, (value) => value.decorations),
  })
  // A folded section starts at the same place as its hidden marker. The lowest priority lets
  // the fold win, so its "..." still shows.
  return Prec.lowest(field)
}
