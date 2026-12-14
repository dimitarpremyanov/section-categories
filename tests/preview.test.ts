import { describe, expect, it } from "vitest"
import { previewText } from "../src/preview"

const preview = (text: string) => previewText(text.split("\n"))

describe("previewText", () => {
  it.each([
    ["joins lines and skips empty ones", "\nfirst\n\n  second  \n", "first second"],
    ["leaves out the marker and comments", "%% category: Tort %%\ntext %%hidden%% here", "text here"],
    ["leaves out comments over several lines", "%%\nhidden\n%%\ntext <!-- also\nhidden --> end", "text end"],
    ["leaves out a comment that never ends", "text\n%% hidden\nstill hidden", "text"],
    ["removes bold, italic, highlights and code", "**a** *b* ***c*** ==d== ~~e~~ `f` _g_ __h__", "a b c d e f g h"],
    ["handles formatting inside formatting", "**bold with *italic* inside**", "bold with italic inside"],
    ["leaves out a very long pasted image", `text ![a](data:image/png;base64,${"A".repeat(5000)})\nmore`, "text more"],
    ["keeps symbols that are not formatting", "2 * 3 * 4, snake_case_name, a == b, $5", "2 * 3 * 4, snake_case_name, a == b, $5"],
    ["keeps the text of links", "[[Note]] [[Note|alias]] [site](https://example.com)", "Note alias site"],
    ["leaves out images, footnotes and block ids", "![[a.png]] ![alt](b.png) text[^1] ^block-id", "text"],
    ["removes bullets, numbers and checkboxes", "- one\n2. two\n- [x] three\n* four", "one two three four"],
    ["removes quote and callout symbols", "> [!note]- Title\n> > quote", "Title quote"],
    ["reads tables", "| a | b |\n|---|:-:|\n| c | d |", "a b c d"],
    ["leaves out rules and code fences", "---\n```js\ncode\n```\n***", "code"],
    ["removes HTML tags but not other angle brackets", "<b>bold</b><br> 1 < 2 > 0", "bold 1 < 2 > 0"],
    ["gives nothing for an empty section", "\n\n", ""],
  ])("%s", (_, text, expected) => {
    expect(preview(text)).toBe(expected)
  })

  it("cuts long text at a space", () => {
    const result = preview("word ".repeat(100))
    expect(result.length).toBeLessThanOrEqual(201)
    expect(result).toMatch(/ word…$/)
    expect(preview("x".repeat(500))).toBe("x".repeat(200) + "…")
  })

  it("stays quick on awkward text", () => {
    const start = performance.now()
    for (const part of ["*", "_a", "[[", "<a", "`", "==", "%", "| ", "![", "~"]) preview(part.repeat(20000))
    expect(performance.now() - start).toBeLessThan(1000)
  })
})
