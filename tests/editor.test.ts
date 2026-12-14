// These use the real CodeMirror editor, which is what Obsidian's editor is built on

import { defaultKeymap, history, undo } from "@codemirror/commands"
import { codeFolding, foldEffect } from "@codemirror/language"
import { Compartment, EditorSelection, EditorState, type Extension } from "@codemirror/state"
import { EditorView, keymap, runScopeHandlers } from "@codemirror/view"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { refreshEffect, sectionColourExtension } from "../src/editor"
import { hideMarkersExtension } from "../src/hide-markers"
import { markerKeysExtension } from "../src/marker-keys"
import { editorLivePreviewField } from "./support/obsidian"

let view: EditorView
let colours: Record<string, string>
let opened: string[]
let strength: string | null
const mode = new Compartment()
const livePreview = (on: boolean) => editorLivePreviewField.init(() => on)
const colourFor = (name: string) => colours[name.toLowerCase()] ?? null
const categories = new Map<string, any>()
const find = (name: string) => {
  const id = name.toLowerCase()
  if (!colours[id]) return null
  // The same object each time, as in the settings
  const category = categories.get(id) ?? { id, name: id[0].toUpperCase() + id.slice(1) }
  category.colour = colours[id]
  categories.set(id, category)
  return category
}

// "|" marks the cursor, or both ends of a selection
function open(text: string, extra: Extension = []) {
  const first = Math.max(text.indexOf("|"), 0)
  const last = text.lastIndexOf("|")
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc: text.replace(/\|/g, ""),
      selection: EditorSelection.single(first, last > first ? last - 1 : first),
      extensions: [
        keymap.of(defaultKeymap),
        history(),
        mode.of(livePreview(true)),
        sectionColourExtension(colourFor, () => strength),
        hideMarkersExtension(find, (category) => opened.push(category.name)),
        markerKeysExtension(),
        codeFolding(),
        extra,
      ],
    }),
  })
}

const lineEls = () => Array.from(view.contentDOM.querySelectorAll<HTMLElement>(".cm-line"))
// The text of each line, without the labels
const shown = () =>
  lineEls().map((line) => {
    const copy = line.cloneNode(true) as HTMLElement
    copy.querySelector(".sc-labels")?.remove()
    return copy.textContent
  })
const labels = () =>
  Array.from(view.contentDOM.querySelectorAll<HTMLElement>(".sc-labels")).map((el) =>
    Array.from(el.children).map((label) => label.textContent)
  )
const moveTo = (text: string) => view.dispatch({ selection: { anchor: view.state.doc.toString().indexOf(text) } })

beforeEach(() => {
  colours = { criminal: "red", tort: "blue" }
  opened = []
  strength = null
})
afterEach(() => view.destroy())

describe("coloured bands", () => {
  it("colours a tagged section and stops at the next one", () => {
    open("intro\n# A|\n%% category: Tort %%\ntext\n# B")
    expect(lineEls().map((line) => line.classList.contains("sc-section"))).toEqual([false, true, true, true, false])
    expect(lineEls()[1].classList.contains("sc-section-heading")).toBe(true)
    expect(lineEls()[3].style.getPropertyValue("--sc-colour")).toBe("blue")
  })
})

describe("band strength", () => {
  it("marks only coloured lines, and changes straight away", () => {
    open("intro|\n# A\n%% category: Tort %%\ntext")
    const marked = () => lineEls().map((line) => line.classList.contains("sc-band-light"))
    expect(marked()).toEqual([false, false, false])
    strength = "sc-band-light"
    view.dispatch({ effects: refreshEffect.of(null) })
    expect(marked()).toEqual([false, true, true])
  })
})

describe("hiding markers", () => {
  const text = "intro|\n# A\n%% category: Tort %%\ntext\n# B\n%% category: Criminal, Tort %%"

  it("hides markers without leaving an empty line", () => {
    open(text)
    expect(shown()).toEqual(["intro", "# A", "text", "# B"])
  })

  it("shows a marker while the cursor is on it or its heading", () => {
    open(text)
    moveTo("# A")
    expect(shown()).toEqual(["intro", "# A", "%% category: Tort %%", "text", "# B"])
    moveTo("%% category: Criminal")
    expect(shown()).toEqual(["intro", "# A", "text", "# B", "%% category: Criminal, Tort %%"])
    moveTo("text")
    expect(shown()).toEqual(["intro", "# A", "text", "# B"])
  })

  it("shows a label for every category in place of the marker", () => {
    open(text)
    expect(labels()).toEqual([["Tort"], ["Criminal", "Tort"]])
    moveTo("# B")
    expect(labels()).toEqual([["Tort"]])
  })

  it("shows each category once, spelled as in the settings", () => {
    open("intro|\n# A\n%% category: tort, TORT %%")
    expect(labels()).toEqual([["Tort"]])
  })

  it("opens the category when a label is clicked, without moving the cursor", () => {
    open(text)
    const label = view.contentDOM.querySelectorAll<HTMLElement>(".sc-label")[1]
    const mousedown = new MouseEvent("mousedown", { bubbles: true, cancelable: true })
    label.dispatchEvent(mousedown)
    label.click()
    expect(opened).toEqual(["Criminal"])
    expect(mousedown.defaultPrevented).toBe(true)
    expect(view.state.selection.main.head).toBe(5)
  })

  it("updates labels when a category is recoloured", () => {
    open(text)
    colours.tort = "green"
    view.dispatch({ effects: refreshEffect.of(null) })
    const label = view.contentDOM.querySelector<HTMLElement>(".sc-label")
    expect(label?.style.getPropertyValue("--sc-colour")).toBe("green")
  })

  it("keeps a marker visible if any name matches no category", () => {
    open("intro|\n# A\n%% category: Tort, Typo %%")
    expect(shown()).toContain("%% category: Tort, Typo %%")
    colours.typo = "green"
    view.dispatch({ effects: refreshEffect.of(null) })
    expect(shown()).toEqual(["intro", "# A"])
  })

  it("shows every marker in source mode", () => {
    open(text)
    view.dispatch({ effects: mode.reconfigure(livePreview(false)) })
    expect(shown()).toHaveLength(6)
    view.dispatch({ effects: mode.reconfigure(livePreview(true)) })
    expect(shown()).toHaveLength(4)
  })

  it("keeps up with edits above a marker", () => {
    open(text)
    view.dispatch({ changes: { from: 0, insert: "new\n" } })
    expect(shown()).toEqual(["new", "intro", "# A", "text", "# B"])
  })

  it("still shows the fold marker on a folded section", () => {
    open(text)
    const doc = view.state.doc.toString()
    view.dispatch({ effects: foldEffect.of({ from: doc.indexOf("# A") + 3, to: doc.indexOf("\n# B") }) })
    expect(view.contentDOM.querySelector(".cm-foldPlaceholder")).not.toBeNull()
    expect(shown().join()).not.toContain("text")
  })
})

const TAG = "%% category: Tort %%"

// Presses a key and returns the note, with "|" at the cursor
function press(key: "Enter" | "Backspace", options: KeyboardEventInit = {}) {
  const keyCode = key === "Enter" ? 13 : 8
  runScopeHandlers(view, new KeyboardEvent("keydown", { key, keyCode, ...options }), "editor")
  const doc = view.state.doc.toString()
  const cursor = view.state.selection.main.head
  return doc.slice(0, cursor) + "|" + doc.slice(cursor)
}

describe("pressing Enter", () => {
  it.each([
    ["at the end of a tagged heading", `# A|\n${TAG}\ntext`, `# A\n${TAG}\n|\ntext`],
    ["when the marker is the last line", `# A|\n${TAG}`, `# A\n${TAG}\n|`],
    ["in the middle of a tagged heading", `# Theft| and fraud\n${TAG}`, `# Theft\n${TAG}\n|and fraud`],
    ["with part of a tagged heading selected", `# The|f|t\n${TAG}`, `# The\n${TAG}\n|t`],
    ["at the start of a tagged heading", `|# A\n${TAG}`, `\n|# A\n${TAG}`],
    ["in an untagged heading", "# A|\ntext", "# A\n|\ntext"],
    ["at the end of a marker", `# A\n${TAG}|\ntext`, `# A\n${TAG}\n|\ntext`],
    ["in a code block", `\`\`\`\n# A|\n${TAG}\n\`\`\``, `\`\`\`\n# A\n|\n${TAG}\n\`\`\``],
  ])("%s", (_, before, after) => {
    open(before)
    expect(press("Enter")).toBe(after)
    undo(view)
    expect(view.state.doc.toString()).toBe(before.replace(/\|/g, ""))
  })

  it("changes nothing in a read-only note", () => {
    open(`# A|\n${TAG}`, EditorState.readOnly.of(true))
    expect(press("Enter")).toBe(`# A|\n${TAG}`)
  })
})

describe("pressing Backspace", () => {
  it.each([
    ["at the start of the text below a marker", `# A\n${TAG}\n|text\nmore`, `# A|text\n${TAG}\nmore`],
    ["when that text is the last line", `# A\n${TAG}\n|text`, `# A|text\n${TAG}`],
    ["on an empty line below a marker", `# A\n${TAG}\n|\ntext`, `# A|\n${TAG}\ntext`],
    ["later in the text below a marker", `# A\n${TAG}\nte|xt`, `# A\n${TAG}\nt|xt`],
    ["further down the section", `# A\n${TAG}\ntext\n|more`, `# A\n${TAG}\ntext|more`],
    ["with text selected", `# A\n${TAG}\n|te|xt`, `# A\n${TAG}\n|xt`],
    ["below an untagged heading", "# A\n|text", "# A|text"],
    ["inside a marker", `# A\n${TAG}|\ntext`, `# A\n${TAG.slice(0, -1)}|\ntext`],
    ["below a line that only looks like a marker", `text\n${TAG}\n|text`, `text\n${TAG}|text`],
    ["at the very start of a note", `|# A\n${TAG}`, `|# A\n${TAG}`],
  ])("%s", (_, before, after) => {
    open(before)
    expect(press("Backspace")).toBe(after)
    undo(view)
    expect(view.state.doc.toString()).toBe(before.replace(/\|/g, ""))
  })

  it("keeps the marker safe with Shift or Ctrl held too", () => {
    for (const options of [{ shiftKey: true }, { ctrlKey: true }]) {
      view?.destroy()
      open(`# A\n${TAG}\n|text`)
      expect(press("Backspace", options)).toBe(`# A|text\n${TAG}`)
    }
  })

  it("reverses Enter", () => {
    open(`# Theft| and fraud\n${TAG}\ntext`)
    press("Enter")
    expect(press("Backspace")).toBe(`# Theft|and fraud\n${TAG}\ntext`)
  })

  it("changes nothing in a read-only note", () => {
    open(`# A\n${TAG}\n|text`, EditorState.readOnly.of(true))
    expect(press("Backspace")).toBe(`# A\n${TAG}\n|text`)
  })
})
