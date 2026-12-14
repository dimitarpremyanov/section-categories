import { describe, expect, it } from "vitest"
import {
  categoryForEachLine,
  categoryNameProblem,
  chooseCategory,
  findSections,
  newCategoryId,
  parseMarker,
  replaceCategoryInText,
  sectionAtLine,
  sectionSignature,
} from "../src/sections"

const find = (text: string) => findSections(text.split("\n"))
const headings = (text: string) => find(text).map((section) => section.headingLine)

describe("parseMarker", () => {
  it("reads one or more names, whatever the spacing or capitals", () => {
    expect(parseMarker("%% category: Criminal %%")).toEqual(["Criminal"])
    expect(parseMarker("  %%CATEGORY:Criminal ,  To revise%%  ")).toEqual(["Criminal", "To revise"])
  })

  it("ignores empty names", () => {
    expect(parseMarker("%% category: Criminal,, %%")).toEqual(["Criminal"])
    expect(parseMarker("%% category: %%")).toEqual([])
  })

  it("ignores lines that are not markers", () => {
    for (const line of ["", "category: Criminal", "%% a comment %%", "%% category: Criminal %% text"]) {
      expect(parseMarker(line)).toBeNull()
    }
  })
})

describe("findSections", () => {
  it("ends a section at the next heading of the same or a higher level", () => {
    const sections = find("# A\n## B\ntext\n## C\n# D\ntext")
    expect(sections.map((section) => [section.headingLine, section.endLine])).toEqual([
      [0, 3],
      [1, 2],
      [3, 3],
      [4, 5],
    ])
  })

  it("only reads a marker directly under the heading", () => {
    expect(find("# A\n%% category: Tort %%")[0].markerLine).toBe(1)
    expect(find("# A\n\n%% category: Tort %%")[0].markerLine).toBeNull()
  })

  it("ignores tags and headings with no text", () => {
    expect(headings("#tag\n# \n####### seven")).toEqual([])
  })

  it("ignores code blocks", () => {
    expect(headings("```\n# A\n```\n# B")).toEqual([3])
    expect(headings("~~~\n# A\n~~~\n# B")).toEqual([3])
    expect(headings("```\n# A")).toEqual([])
  })

  it("only closes a code block with a matching fence", () => {
    expect(headings("```\n~~~\n# A\n```\n# B")).toEqual([4])
    expect(headings("````\n```\n# A\n```\n````\n# B")).toEqual([5])
    expect(headings("```\n```js\n# A\n```\n# B")).toEqual([4])
  })

  it("does not treat inline code as the start of a code block", () => {
    expect(headings("```inline``` text\n# A")).toEqual([1])
  })

  it("ignores comments in the properties block", () => {
    expect(headings("---\n# comment\ntitle: x\n---\n# A")).toEqual([4])
    expect(headings("text\n---\n# A")).toEqual([2])
  })
})

describe("sectionAtLine", () => {
  it("finds the innermost section, or null above the first heading", () => {
    const sections = find("intro\n# A\ntext\n## B\ntext")
    expect(sectionAtLine(sections, 0)).toBeNull()
    expect(sectionAtLine(sections, 2)?.headingLine).toBe(1)
    expect(sectionAtLine(sections, 4)?.headingLine).toBe(3)
  })
})

describe("categoryForEachLine", () => {
  it("lets nested sections keep their parent's category unless they have their own", () => {
    const text = "intro\n# A\n%% category: Tort %%\n## B\n## C\n%% category: Criminal, Tort %%\n# D"
    expect(categoryForEachLine(find(text), 7)).toEqual([null, "Tort", "Tort", "Tort", "Criminal", "Criminal", null])
  })
})

describe("sectionSignature", () => {
  it("changes with the categories but not with the text", () => {
    const before = sectionSignature("# A\n%% category: Tort %%\ntext")
    expect(sectionSignature("# A\n%% category: Tort %%\nother text")).toBe(before)
    expect(sectionSignature("# A\n%% category: Criminal %%\ntext")).not.toBe(before)
  })
})

describe("chooseCategory", () => {
  it("replaces, adds, or removes a category the section already has", () => {
    expect(chooseCategory(["Tort"], "Criminal", "replace")).toEqual(["Criminal"])
    expect(chooseCategory(["Tort"], "Criminal", "add")).toEqual(["Tort", "Criminal"])
    expect(chooseCategory(["Tort", "Criminal"], "tort", "replace")).toEqual(["Criminal"])
    expect(chooseCategory(["Tort"], "Tort", "add")).toEqual([])
  })
})

describe("categoryNameProblem", () => {
  it("refuses names that are empty, taken or would break a marker", () => {
    for (const name of ["", "  ", "a, b", "100%%", "tort "]) {
      expect(categoryNameProblem(name, ["Tort"])).not.toBeNull()
    }
    expect(categoryNameProblem("Contract", ["Tort"])).toBeNull()
  })
})

describe("newCategoryId", () => {
  it("is based on the name and never repeats", () => {
    expect(newCategoryId("To revise!", [])).toBe("to-revise")
    expect(newCategoryId("Tort", ["tort", "tort-2"])).toBe("tort-3")
    expect(newCategoryId("Право", [])).toBe("право")
    expect(newCategoryId("!!!", [])).toBe("category")
  })
})

describe("replaceCategoryInText", () => {
  const rename = (text: string) => replaceCategoryInText(text, "Tort", "Torts")
  const remove = (text: string) => replaceCategoryInText(text, "Tort", null)

  it("changes markers and nothing else", () => {
    expect(rename("# Tort\n%% category: tort, Criminal %%\nTort text")).toBe(
      "# Tort\n%% category: Torts, Criminal %%\nTort text"
    )
  })

  it.each([
    "",
    "# A\n%%category:Criminal%%",
    "# A\n%% category: Tortoise %%",
    "# A\n\n%% category: Tort %%",
    "```\n# A\n%% category: Tort %%\n```",
    "```\n~~~\n# A\n%% category: Tort %%\n```",
  ])("leaves text without the category exactly as it was: %j", (text) => {
    expect(rename(text)).toBe(text)
    expect(remove(text)).toBe(text)
  })

  it("does not repeat a name the section already has", () => {
    expect(rename("# A\n%% category: Tort, Torts %%")).toBe("# A\n%% category: Torts %%")
  })

  it("treats $ in a name as plain text", () => {
    expect(replaceCategoryInText("# A\n%% category: Tort %%", "Tort", "$& x")).toBe("# A\n%% category: $& x %%")
  })

  it("removes the whole line when no categories are left", () => {
    expect(remove("# A\n%% category: Tort %%\ntext\n# B\n%% category: Tort %%")).toBe("# A\ntext\n# B")
    expect(remove("# A\n%% category: Tort, Criminal %%")).toBe("# A\n%% category: Criminal %%")
  })

  it("keeps Windows line endings", () => {
    expect(rename("# A\r\n%% category: Tort %%\r\ntext\r\n")).toBe("# A\r\n%% category: Torts %%\r\ntext\r\n")
    expect(remove("# A\r\n%% category: Tort %%\r\ntext\r\n")).toBe("# A\r\ntext\r\n")
    expect(remove("# A\r\n%% category: Tort %%")).toBe("# A")
  })
})
