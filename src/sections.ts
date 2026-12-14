// Finds the sections of a note and the category marker under each heading.
// A section starts at a heading and runs until the next heading of the same or higher level.

export interface Section {
  // Line numbers start at 0
  headingLine: number
  endLine: number
  level: number
  markerLine: number | null
  categories: string[]
}

const HEADING = /^(#{1,6})\s+\S/
// The start of a code block. A line like ```code``` is inline code, so backticks cannot follow.
const FENCE_OPEN = /^\s*(`{3,}(?=[^`]*$)|~{3,})/
const FENCE_CLOSE = /^\s*(`{3,}|~{3,})\s*$/
const MARKER = /^\s*%%\s*category:\s*(.*?)\s*%%\s*$/i

// Reads a line like "%% category: Criminal, To revise %%" and returns the names,
// or null if the line is not a marker
export function parseMarker(line: string): string[] | null {
  const match = MARKER.exec(line)
  if (!match) return null
  return match[1]
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name.length > 0)
}

export function formatMarker(categories: string[]): string {
  return `%% category: ${categories.join(", ")} %%`
}

// For example "1 note" or "3 notes"
export function countOf(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`
}

export function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

// Returns the problem with a category name, or null if it can be used.
// Commas separate names in a marker and %% ends it, so neither can be part of a name.
export function categoryNameProblem(name: string, otherNames: string[]): string | null {
  if (name.trim().length === 0) return "Enter a name"
  if (name.includes(",")) return "Names cannot contain commas"
  if (name.includes("%%")) return "Names cannot contain %%"
  if (otherNames.some((other) => sameName(other, name))) return "There is already a category with this name"
  return null
}

// Makes a permanent id for a category from its name, adding a number if the id is already taken.
// It depends only on the name, so devices sharing a vault give an older category the same id.
export function newCategoryId(name: string, takenIds: string[]): string {
  const base = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "category"
  let id = base
  for (let number = 2; takenIds.includes(id); number++) id = `${base}-${number}`
  return id
}

// Works out a section's categories after one is chosen.
// "replace" swaps the section's category for the chosen one.
// "add" keeps the existing categories and adds the chosen one.
// In both modes, choosing a category the section already has removes it.
export function chooseCategory(current: string[], chosen: string, mode: "replace" | "add"): string[] {
  if (current.some((name) => sameName(name, chosen))) return current.filter((name) => !sameName(name, chosen))
  return mode === "replace" ? [chosen] : [...current, chosen]
}

// Swaps a category's name in every marker in a note, or takes it out if the new name is null.
// The rest of the text is left untouched.
export function replaceCategoryInText(text: string, oldName: string, newName: string | null): string {
  // Splitting on \n alone keeps any \r on the end of its line, so line endings are preserved
  const lines = text.split("\n")
  // Works from the bottom up, so removing a line does not move the markers still to be changed
  for (const section of findSections(lines).reverse()) {
    if (!section.categories.some((name) => sameName(name, oldName))) continue
    const updated = section.categories
      .flatMap((name) => {
        if (!sameName(name, oldName)) return [name]
        return newName === null ? [] : [newName]
      })
      // The section may already have the new name
      .filter((name, index, all) => all.findIndex((other) => sameName(other, name)) === index)
    writeMarker(lines, section, updated)
  }
  return lines.join("\n")
}

export interface SectionTarget {
  heading: string
  line: number
  level: number
  categories: string[]
}

// Sets the categories of one section, which may have moved since it was last seen.
// Returns null if the section has changed or there is no way to tell which one it is.
export function setCategoriesInText(
  text: string,
  target: SectionTarget,
  categories: string[]
): { text: string; line: number } | null {
  const lines = text.split("\n")
  const matches = findSections(lines).filter(
    (section) =>
      section.level === target.level &&
      headingText(lines[section.headingLine]) === target.heading &&
      section.categories.join() === target.categories.join()
  )
  const section =
    matches.find((item) => item.headingLine === target.line) ?? (matches.length === 1 ? matches[0] : undefined)
  if (!section) return null
  writeMarker(lines, section, categories)
  return { text: lines.join("\n"), line: section.headingLine }
}

// Adds, changes or removes a section's marker. The lines may still have \r on the end.
function writeMarker(lines: string[], { headingLine, markerLine }: Section, categories: string[]): void {
  if (markerLine === null) {
    if (categories.length === 0) return
    const isLast = headingLine === lines.length - 1
    // The last line has no line ending to copy, so it follows the rest of the note
    const lineEnd = (isLast ? lines[0] : lines[headingLine]).endsWith("\r") ? "\r" : ""
    if (isLast) lines[headingLine] += lineEnd
    lines.splice(headingLine + 1, 0, formatMarker(categories) + (isLast ? "" : lineEnd))
    return
  }
  if (categories.length > 0) {
    lines[markerLine] = formatMarker(categories) + (lines[markerLine].endsWith("\r") ? "\r" : "")
    return
  }
  // If the marker was the last line, the heading above becomes the last line and needs no \r
  if (markerLine === lines.length - 1) lines[headingLine] = lines[headingLine].replace(/\r$/, "")
  lines.splice(markerLine, 1)
}

// A heading without the # marks at the start, or any closing # marks at the end
export function headingText(line: string): string {
  return line.replace(/^#{1,6}\s+|\s+#+\s*$/g, "").trim()
}

export function findSections(lines: string[]): Section[] {
  const sections: Section[] = []
  // Sections that have started but not ended yet, outermost first
  const open: Section[] = []
  // The fence that started the current code block, or null outside one
  let fence: string | null = null
  const propertiesEnd = findPropertiesEnd(lines)

  lines.forEach((line, index) => {
    // The properties block at the top of a note can contain YAML comments starting with #
    if (index <= propertiesEnd) return

    // Lines starting with # inside code blocks are not headings
    if (fence !== null) {
      // Only the same kind of fence, at least as long, ends the block. Others are part of the code.
      const closing = FENCE_CLOSE.exec(line)
      if (closing && closing[1].startsWith(fence)) fence = null
      return
    }
    const opening = FENCE_OPEN.exec(line)
    if (opening) {
      fence = opening[1]
      return
    }

    const match = HEADING.exec(line)
    if (!match) return
    const level = match[1].length

    // A new heading closes every open section at the same or a deeper level
    while (open.length > 0 && open[open.length - 1].level >= level) {
      const closed = open.pop()
      if (closed) closed.endLine = index - 1
    }

    const nextLine = index + 1 < lines.length ? lines[index + 1] : ""
    const categories = parseMarker(nextLine)
    const section: Section = {
      headingLine: index,
      endLine: lines.length - 1,
      level,
      markerLine: categories ? index + 1 : null,
      categories: categories ?? [],
    }
    sections.push(section)
    open.push(section)
  })

  return sections
}

// Returns the line where the properties block closes, or -1 if the note has none
function findPropertiesEnd(lines: string[]): number {
  if (lines.length === 0 || lines[0].trim() !== "---") return -1
  return lines.findIndex((line, index) => index > 0 && (line.trim() === "---" || line.trim() === "..."))
}

// A short summary of a note's sections and their categories.
// If it changes, the coloured parts of the note may have moved.
export function sectionSignature(text: string): string {
  return findSections(text.split(/\r?\n/))
    .map((section) => `${section.level}:${section.categories.join(",")}`)
    .join("|")
}

// Returns the innermost section containing the line, or null if the line is above the first heading
export function sectionAtLine(sections: Section[], line: number): Section | null {
  let found: Section | null = null
  for (const section of sections) {
    // Sections are in order, so a later match is always a deeper one
    if (section.headingLine <= line && line <= section.endLine) found = section
  }
  return found
}

// For every line, the category that colours it, or null.
// Nested sections without their own category keep their parent's colour.
export function categoryForEachLine(sections: Section[], lineCount: number): (string | null)[] {
  const result: (string | null)[] = new Array(lineCount).fill(null)
  for (const section of sections) {
    if (section.categories.length === 0) continue
    result.fill(section.categories[0], section.headingLine, section.endLine + 1)
  }
  return result
}
