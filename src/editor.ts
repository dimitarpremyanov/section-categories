// Draws the coloured bands in the editor (source mode and live preview)

import { RangeSetBuilder, StateEffect } from "@codemirror/state"
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate } from "@codemirror/view"
import { categoryForEachLine, findSections } from "./sections"

// Sent to every open editor when the settings change, so the colours redraw
export const refreshEffect = StateEffect.define<null>()

export function sectionColourExtension(
  colourFor: (name: string) => string | null,
  // An extra class for the strength of the bands, if they are not the normal strength
  bandClass: () => string | null = () => null
) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet

      constructor(view: EditorView) {
        this.decorations = this.build(view)
      }

      update(update: ViewUpdate): void {
        const refreshed = update.transactions.some((transaction) =>
          transaction.effects.some((effect) => effect.is(refreshEffect))
        )
        if (update.docChanged || update.viewportChanged || refreshed) {
          this.decorations = this.build(update.view)
        }
      }

      build(view: EditorView): DecorationSet {
        const doc = view.state.doc
        const lines = doc.toString().split("\n")
        const sections = findSections(lines)
        const categories = categoryForEachLine(sections, lines.length)
        const headingLines = new Set(sections.map((section) => section.headingLine))
        const markerLines = new Set(
          sections.flatMap((section) => (section.markerLine === null ? [] : [section.markerLine]))
        )

        const strength = bandClass()
        const builder = new RangeSetBuilder<Decoration>()
        // Only decorate the lines on screen, which keeps long notes fast
        for (const { from, to } of view.visibleRanges) {
          let lineNumber = doc.lineAt(from).number
          const lastLine = doc.lineAt(to).number
          while (lineNumber <= lastLine) {
            const index = lineNumber - 1
            const category = categories[index]
            const colour = category ? colourFor(category) : null
            const classes: string[] = []
            if (colour) classes.push("sc-section")
            if (colour && strength) classes.push(strength)
            if (colour && headingLines.has(index)) classes.push("sc-section-heading")
            if (markerLines.has(index)) classes.push("sc-marker")

            if (classes.length > 0) {
              const line = doc.line(lineNumber)
              builder.add(
                line.from,
                line.from,
                Decoration.line({
                  class: classes.join(" "),
                  attributes: colour ? { style: `--sc-colour: ${colour}` } : {},
                })
              )
            }
            lineNumber++
          }
        }
        return builder.finish()
      }
    },
    {
      decorations: (plugin) => plugin.decorations,
    }
  )
}
