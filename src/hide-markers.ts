// Hides category markers in live preview, unless the cursor is on the marker or its heading.
// Coloured labels beside the heading take their place. Source mode always shows the markers.

import { EditorSelection, EditorState, Extension, Prec, Range, StateField } from "@codemirror/state"
import { Decoration, DecorationSet, EditorView, WidgetType } from "@codemirror/view"
import { editorLivePreviewField } from "obsidian"
import { refreshEffect } from "./editor"
import { FindCategory, OpenCategory, createLabels, matchCategories } from "./labels"
import { findSections } from "./sections"
import type { Category } from "./settings"

interface Marker {
  headingStart: number
  headingEnd: number
  markerEnd: number
  labels: LabelsWidget
}

interface HiddenMarkers {
  live: boolean
  markers: Marker[]
  decorations: DecorationSet
}

// Stands in for a hidden marker
class LabelsWidget extends WidgetType {
  // What the labels look like, as a category can be renamed or recoloured in place
  private key: string

  constructor(
    private categories: Category[],
    private open: OpenCategory
  ) {
    super()
    this.key = JSON.stringify(categories.map(({ id, name, colour }) => [id, name, colour]))
  }

  eq(other: LabelsWidget): boolean {
    return this.key === other.key
  }

  toDOM(view: EditorView): HTMLElement {
    return createLabels(view.dom.ownerDocument, this.categories, this.open)
  }

  // Clicks are for the labels, so the editor leaves the cursor where it is
  ignoreEvent(): boolean {
    return true
  }
}

function findMarkers(state: EditorState, find: FindCategory, open: OpenCategory): Marker[] {
  const markers: Marker[] = []
  for (const { headingLine, markerLine, categories } of findSections(state.doc.toString().split("\n"))) {
    if (markerLine === null || categories.length === 0) continue
    // A marker with a name that matches no category stays visible, so typos can be spotted
    if (categories.some((name) => find(name) === null)) continue
    const heading = state.doc.line(headingLine + 1)
    markers.push({
      headingStart: heading.from,
      headingEnd: heading.to,
      markerEnd: state.doc.line(markerLine + 1).to,
      labels: new LabelsWidget(matchCategories(categories, find), open),
    })
  }
  return markers
}

function decorate(markers: Marker[], selection: EditorSelection): DecorationSet {
  const hidden: Range<Decoration>[] = []
  for (const { headingStart, headingEnd, markerEnd, labels } of markers) {
    if (selection.ranges.some((range) => range.from <= markerEnd && range.to >= headingStart)) continue
    // Starts before the line break, so no empty line is left behind
    hidden.push(Decoration.replace({ widget: labels }).range(headingEnd, markerEnd))
  }
  return Decoration.set(hidden)
}

export function hideMarkersExtension(find: FindCategory, open: OpenCategory): Extension {
  const build = (state: EditorState, known?: Marker[]): HiddenMarkers => {
    const live = state.field(editorLivePreviewField, false) ?? false
    if (!live) return { live, markers: [], decorations: Decoration.none }
    const markers = known ?? findMarkers(state, find, open)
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
