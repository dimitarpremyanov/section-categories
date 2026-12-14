// Starts the plugin with a pretend vault, where notes are just text in an object

import SectionCategoriesPlugin from "../../src/main"
import { TFile } from "./obsidian"

type Handler = (...args: any[]) => void

function events() {
  const handlers = new Map<string, Handler[]>()
  return {
    on: (name: string, handler: Handler) => void handlers.set(name, [...(handlers.get(name) ?? []), handler]),
    trigger: (name: string, ...args: any[]) => handlers.get(name)?.forEach((handler) => handler(...args)),
  }
}

export async function startPlugin(notes: Record<string, string>, saved: object | null = null) {
  const leaves: Record<string, any[]> = {}
  const locked = new Set<string>()
  const written: string[] = []
  const metadataCache = events()

  const setNote = (path: string, text: string) => {
    notes[path] = text
    metadataCache.trigger("changed", new TFile(path), text)
  }

  const app = {
    metadataCache,
    fileManager: {
      getNewFileParent: () => ({ path: "/" }),
      generateMarkdownLink: (file: TFile, _source: string, subpath = "", alias = "") =>
        `[[${file.path.replace(/\.md$/, "")}${subpath}${alias && `|${alias}`}]]`,
    },
    vault: {
      ...events(),
      getMarkdownFiles: () => Object.keys(notes).map((path) => new TFile(path)),
      getAbstractFileByPath: (path: string) => (path in notes ? new TFile(path) : null),
      cachedRead: async (file: TFile) => notes[file.path],
      read: async (file: TFile) => notes[file.path],
      // Like Windows and macOS, where capitals do not make a different file
      adapter: {
        exists: async (path: string) => Object.keys(notes).some((other) => other.toLowerCase() === path.toLowerCase()),
      },
      create: async (path: string, text: string) => {
        setNote(path, text)
        return new TFile(path)
      },
      process: async (file: TFile, change: (text: string) => string) => {
        if (locked.has(file.path)) throw new Error("This note is locked")
        written.push(file.path)
        setNote(file.path, change(notes[file.path]))
        return notes[file.path]
      },
    },
    workspace: {
      ...events(),
      onLayoutReady() {},
      getActiveFile: () => null,
      requestSaveLayout() {},
      async revealLeaf() {},
      getLeavesOfType: (type: string) => leaves[type] ?? [],
      iterateAllLeaves: (visit: (leaf: any) => void) => Object.values(leaves).flat().forEach(visit),
    },
  }

  const plugin = new (SectionCategoriesPlugin as any)(app)
  plugin.saved = saved
  await plugin.onload()
  await plugin.index.build(app)
  return { plugin, app, notes, leaves, locked, written, setNote }
}

export function button(container: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll("button")).find(
    (el) => el.textContent === text || Array.from(el.children).some((child) => child.textContent === text)
  )
}

// Lets work started by a click finish
export const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
