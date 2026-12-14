import { describe, expect, it } from "vitest"
import { createReadingProcessor } from "../src/reading"

const processor = createReadingProcessor((name) => (name === "Tort" ? "blue" : null))

function draw(text: string, lineStart: number) {
  const el = document.createElement("div")
  processor(el, { sourcePath: "a.md", getSectionInfo: () => ({ text, lineStart, lineEnd: lineStart }) } as any)
  return el
}

describe("reading view", () => {
  const text = "# A\n%% category: Tort %%\n\ntext\n\n# B\n%% category: Typo %%"

  it("colours the heading and the blocks below it", () => {
    expect(draw(text, 0).className).toBe("sc-reading-section sc-reading-heading")
    expect(draw(text, 3).className).toBe("sc-reading-section")
    expect(draw(text, 3).style.getPropertyValue("--sc-colour")).toBe("blue")
  })

  it("leaves blocks without a known category alone", () => {
    expect(draw(text, 5).className).toBe("")
  })

  it("notices when the note has changed", () => {
    expect(draw(text, 3).className).toBe("sc-reading-section")
    expect(draw("# A\n\n\ntext", 3).className).toBe("")
  })
})
