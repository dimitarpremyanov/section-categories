import { beforeEach, describe, expect, it, vi } from "vitest"
import { CategoryIndex } from "../src/index"

describe("CategoryIndex", () => {
  let index: CategoryIndex

  beforeEach(() => {
    index = new CategoryIndex()
    index.update("b.md", "## Duty ##\n%% category: Tort %%\n# Theft\n%% category: criminal, Old %%")
    index.update("a.md", "# Breach\r\n%% category: tort %%\r\n")
  })

  it("groups a category's sections by note, sorted by path", () => {
    const groups = index.sectionsIn("Tort")
    expect(Array.from(groups.keys())).toEqual(["a.md", "b.md"])
    expect(groups.get("b.md")).toMatchObject([{ heading: "Duty", line: 0, level: 2 }])
    expect(groups.get("a.md")).toMatchObject([{ heading: "Breach" }])
    expect(index.count("Tort")).toBe(2)
  })

  it("previews a section's own text, stopping at the next heading", () => {
    index.update("c.md", "# A\r\n%% category: Tort %%\r\n\r\nFirst\r\nsecond\r\n## B\r\nthird\r\n# C\r\n%% category: Tort %%\r\n## D\r\nfourth")
    expect(index.sectionsIn("Tort").get("c.md")?.map((section) => section.preview)).toEqual(["First second", ""])
  })

  it("lists names that match no category once each", () => {
    index.update("c.md", "# A\n%% category: OLD, Typo %%")
    expect(index.unmatchedNames(["Tort", "Criminal"])).toEqual(["Old", "Typo"])
  })

  it("follows notes being changed, renamed and deleted", () => {
    index.rename("a.md", "z.md")
    expect(Array.from(index.sectionsIn("Tort").keys())).toEqual(["b.md", "z.md"])
    expect(index.sectionsIn("Tort").get("z.md")?.[0].path).toBe("z.md")
    index.update("z.md", "# Breach")
    index.remove("b.md")
    expect(index.count("Tort")).toBe(0)
  })

  it("tells listeners about changes until they stop listening", () => {
    const listener = vi.fn()
    const stop = index.onChange(listener)
    index.remove("a.md")
    expect(listener).toHaveBeenCalledTimes(1)
    stop()
    index.remove("b.md")
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
