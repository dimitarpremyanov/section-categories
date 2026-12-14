// Narrows down the sections listed in the panel

import type { TaggedSection } from "./index"
import { sameName } from "./sections"

// Keeps sections tagged with every one of the given names
export function withAllCategories(groups: Map<string, TaggedSection[]>, names: string[]): Map<string, TaggedSection[]> {
  return keep(groups, (section) =>
    names.every((name) => section.categories.some((category) => sameName(category, name)))
  )
}

// Keeps sections where every word typed is in the heading or the note's path, in any order
export function matchingSearch(groups: Map<string, TaggedSection[]>, search: string): Map<string, TaggedSection[]> {
  const words = simplify(search).split(/\s+/).filter((word) => word.length > 0)
  return keep(groups, (section) => {
    const text = simplify(`${section.path.replace(/\.md$/i, "")} ${section.heading}`)
    return words.every((word) => text.includes(word))
  })
}

export function countSections(groups: Map<string, TaggedSection[]>): number {
  return Array.from(groups.values()).reduce((total, sections) => total + sections.length, 0)
}

// Ignores capitals and accents, so "resume" finds "Résumé"
function simplify(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
}

function keep(
  groups: Map<string, TaggedSection[]>,
  matches: (section: TaggedSection) => boolean
): Map<string, TaggedSection[]> {
  const kept = new Map<string, TaggedSection[]>()
  for (const [path, sections] of groups) {
    const matching = sections.filter(matches)
    if (matching.length > 0) kept.set(path, matching)
  }
  return kept
}
