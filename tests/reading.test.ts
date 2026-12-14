import { beforeEach, describe, expect, it } from "vitest"
import { createReadingProcessor } from "../src/reading"

const categories = [
  { id: "tort", name: "Tort", colour: "blue" },
  { id: "criminal", name: "Criminal", colour: "red" },
]
let opened: string[] = []
const processor = createReadingProcessor(
  (name) => categories.find((category) => category.name === name) ?? null,
  (category) => opened.push(category.name)
)

function draw(text: string, lineStart: number) {
  const el = document.createElement("div")
  const line = text.split("\n")[lineStart]
  el.innerHTML = line.startsWith("#") ? "<h1>Heading</h1>" : "<p>text</p>"
  processor(el, { sourcePath: "a.md", getSectionInfo: () => ({ text, lineStart, lineEnd: lineStart }) } as any)
  return el
}

const labels = (el: HTMLElement) => Array.from(el.querySelectorAll("h1 .sc-label")).map((label) => label.textContent)

beforeEach(() => {
  opened = []
})

describe("reading view", () => {
  const text = "# A\n%% category: Tort, Criminal %%\n\ntext\n\n# B\n%% category: Typo %%"

  it("colours the heading and the blocks below it", () => {
    expect(draw(text, 0).className).toBe("sc-reading-section sc-reading-heading")
    expect(draw(text, 3).className).toBe("sc-reading-section")
    expect(draw(text, 3).style.getPropertyValue("--sc-colour")).toBe("blue")
  })

  it("labels the heading with all of its categories", () => {
    expect(labels(draw(text, 0))).toEqual(["Tort", "Criminal"])
    expect(draw(text, 3).querySelector(".sc-label")).toBeNull()
  })

  it("labels known categories even when the first one is a typo", () => {
    const el = draw("# A\n%% category: Typo, Tort %%", 0)
    expect(labels(el)).toEqual(["Tort"])
    expect(el.className).toBe("")
  })

  it("does not repeat the labels on untagged subsections", () => {
    const el = draw("# A\n%% category: Tort %%\n## B", 2)
    expect(el.className).toBe("sc-reading-section sc-reading-heading")
    expect(labels(el)).toEqual([])
  })

  it("opens the category when a label is clicked", () => {
    draw(text, 0).querySelectorAll<HTMLElement>(".sc-label")[1].click()
    expect(opened).toEqual(["Criminal"])
  })

  it("adds a class for the band strength", () => {
    const strong = createReadingProcessor((name) => categories.find((item) => item.name === name) ?? null, () => {}, () => "sc-band-strong")
    const el = document.createElement("div")
    strong(el, { sourcePath: "a.md", getSectionInfo: () => ({ text, lineStart: 3, lineEnd: 3 }) } as any)
    expect(el.className).toBe("sc-reading-section sc-band-strong")
  })

  it("leaves blocks without a known category alone", () => {
    expect(draw(text, 5).className).toBe("")
  })

  it("notices when the note has changed", () => {
    expect(draw(text, 3).className).toBe("sc-reading-section")
    expect(draw("# A\n\n\ntext", 3).className).toBe("")
  })
})
