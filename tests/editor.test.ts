// These use the real CodeMirror editor, which is what Obsidian's editor is built on

import { defaultKeymap, history, undo } from "@codemirror/commands"
import { codeFolding, foldEffect } from "@codemirror/language"
import { Compartment, EditorSelection, EditorState, type Extension } from "@codemirror/state"
import { EditorView, keymap, runScopeHandlers } from "@codemirror/view"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { refreshEffect, sectionColourExtension } from "../src/editor"
import { enterKeyExtension } from "../src/enter-key"
import { hideMarkersExtension } from "../src/hide-markers"
import { editorLivePreviewField } from "./support/obsidian"

let view: EditorView
let colours: Record<string, string>
const mode = new Compartment()
const livePreview = (on: boolean) => editorLivePreviewField.init(() => on)
const colourFor = (name: string) => colours[name.toLowerCase()] ?? null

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
        sectionColourExtension(colourFor),
        hideMarkersExtension(colourFor),
        enterKeyExtension(),
        codeFolding(),
        extra,
      ],
    }),
  })
}

const lineEls = () => Array.from(view.contentDOM.querySelectorAll<HTMLElement>(".cm-line"))
const shown = () => lineEls().map((line) => line.textContent)
const moveTo = (text: string) => view.dispatch({ selection: { anchor: view.state.doc.toString().indexOf(text) } })

beforeEach(() => {
  colours = { criminal: "red", tort: "blue" }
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

  it("shows dots in place of a marker with several categories", () => {
    open(text)
    const dots = view.contentDOM.querySelectorAll(".sc-heading-dots")
    expect(dots).toHaveLength(1)
    expect(dots[0].getAttribute("aria-label")).toBe("Criminal, Tort")
    expect(dots[0].childElementCount).toBe(2)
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

describe("pressing Enter", () => {
  const TAG = "%% category: Tort %%"

  function enter(text: string, extra?: Extension) {
    open(text, extra)
    runScopeHandlers(view, new KeyboardEvent("keydown", { key: "Enter", keyCode: 13 }), "editor")
    const doc = view.state.doc.toString()
    const cursor = view.state.selection.main.head
    return doc.slice(0, cursor) + "|" + doc.slice(cursor)
  }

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
    expect(enter(before)).toBe(after)
    undo(view)
    expect(view.state.doc.toString()).toBe(before.replace(/\|/g, ""))
  })

  it("changes nothing in a read-only note", () => {
    expect(enter(`# A|\n${TAG}`, EditorState.readOnly.of(true))).toBe(`# A|\n${TAG}`)
  })
})
