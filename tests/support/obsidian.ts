// A small stand-in for the parts of Obsidian the plugin uses.
// It copies how they are meant to behave, so it cannot catch Obsidian itself behaving differently.

import { StateField } from "@codemirror/state"

// Everything shown to the user, for tests to check
export const notices: string[] = []
export const modals: any[] = []

// The undo buttons in messages, newest last
export const undoButtons: HTMLButtonElement[] = []

export class Notice {
  constructor(message: string | DocumentFragment) {
    if (typeof message === "string") {
      notices.push(message)
      return
    }
    notices.push(message.querySelector("span")?.textContent ?? "")
    undoButtons.push(...Array.from(message.querySelectorAll("button")))
  }
  hide() {}
}

// The items of each menu opened, by title
export const menus: Map<string, () => void>[] = []

export class Menu {
  private items = new Map<string, () => void>()
  addItem(build: (item: any) => unknown) {
    let title = ""
    const item = {
      setTitle: (text: string) => ((title = text), item),
      setIcon: () => item,
      onClick: (handler: () => void) => (this.items.set(title, handler), item),
    }
    build(item)
    return this
  }
  addSeparator() {
    return this
  }
  showAtMouseEvent() {
    menus.push(this.items)
    return this
  }
}

export const editorLivePreviewField = StateField.define<boolean>({ create: () => false, update: (value) => value })

export function debounce(callback: () => void, wait: number) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const run = () => {
    clearTimeout(timer)
    timer = setTimeout(callback, wait)
  }
  return Object.assign(run, { cancel: () => clearTimeout(timer) })
}

export class TFile {
  constructor(public path: string) {}
  get basename() {
    return this.path.split("/").pop()!.replace(/\.md$/, "")
  }
}

export class Plugin {
  commands = new Map<string, any>()
  views = new Map<string, (leaf: any) => any>()
  settingTab: any
  suggest: any
  saved: any = null
  private cleanups: (() => void)[] = []

  constructor(public app: any) {}

  addCommand(command: any) {
    this.commands.set(command.id, command)
    return command
  }
  removeCommand(id: string) {
    this.commands.delete(id)
  }
  addSettingTab(tab: any) {
    this.settingTab = tab
  }
  addRibbonIcon() {}
  registerView(type: string, make: (leaf: any) => any) {
    this.views.set(type, make)
  }
  registerEditorExtension() {}
  registerEditorSuggest(suggest: any) {
    this.suggest = suggest
  }
  registerMarkdownPostProcessor() {}
  registerEvent() {}
  register(cleanup: () => void) {
    this.cleanups.push(cleanup)
  }
  unload() {
    for (const cleanup of this.cleanups) cleanup()
  }
  async loadData() {
    return this.saved && structuredClone(this.saved)
  }
  async saveData(data: any) {
    this.saved = structuredClone(data)
  }
}

export class ItemView {
  app: any
  contentEl = document.createElement("div")
  constructor(public leaf: any) {
    this.app = leaf.app
  }
  getState() {
    return {}
  }
  async setState() {}
}

export class MarkdownView {
  file: TFile | null = null
  editor: any = {}
  previewMode = { rerender() {} }
  async save() {}
}

export class Modal {
  titleText = ""
  contentEl = document.createElement("div")
  isOpen = false
  constructor(public app: any) {}
  setTitle(title: string) {
    this.titleText = title
  }
  onOpen() {}
  onClose() {}
  open() {
    this.isOpen = true
    modals.push(this)
    this.onOpen()
  }
  close() {
    this.isOpen = false
    this.onClose()
  }
}

export class FuzzySuggestModal extends Modal {
  placeholder = ""
  setPlaceholder(text: string) {
    this.placeholder = text
  }
}

export class EditorSuggest {
  context: any = null
  constructor(public app: any) {}
}

export class PluginSettingTab {
  containerEl = document.createElement("div")
  constructor(public app: any) {}
}

class Button {
  el = document.createElement("button")
  setButtonText(text: string) {
    this.el.textContent = text
    return this
  }
  setTooltip(text: string) {
    this.el.setAttribute("aria-label", text)
    return this
  }
  setIcon() {
    return this
  }
  setDisabled(disabled: boolean) {
    this.el.disabled = disabled
    return this
  }
  setCta() {
    return this
  }
  setWarning() {
    return this
  }
  onClick(handler: () => void) {
    this.el.addEventListener("click", handler)
    return this
  }
}

class Text {
  inputEl = document.createElement("input")
  setValue(value: string) {
    this.inputEl.value = value
    return this
  }
  onChange(handler: (value: string) => void) {
    this.inputEl.addEventListener("input", () => handler(this.inputEl.value))
    return this
  }
}

export class SearchComponent extends Text {
  constructor(container: HTMLElement) {
    super()
    container.append(this.inputEl)
  }
  setPlaceholder(text: string) {
    this.inputEl.placeholder = text
    return this
  }
}

class Toggle {
  inputEl = document.createElement("input")
  constructor() {
    this.inputEl.type = "checkbox"
  }
  setValue(on: boolean) {
    this.inputEl.checked = on
    return this
  }
  onChange(handler: (on: boolean) => void) {
    this.inputEl.addEventListener("change", () => handler(this.inputEl.checked))
    return this
  }
}

class Dropdown {
  selectEl = document.createElement("select")
  addOption(value: string, text: string) {
    const option = document.createElement("option")
    option.value = value
    option.textContent = text
    this.selectEl.append(option)
    return this
  }
  setValue(value: string) {
    this.selectEl.value = value
    return this
  }
  onChange(handler: (value: string) => void) {
    this.selectEl.addEventListener("change", () => handler(this.selectEl.value))
    return this
  }
}

export class Setting {
  settingEl = document.createElement("div")
  private nameEl = document.createElement("div")
  private descEl = document.createElement("div")
  constructor(container: HTMLElement) {
    this.settingEl.className = "setting-item"
    this.settingEl.append(this.nameEl, this.descEl)
    container.append(this.settingEl)
  }
  setName(text: string) {
    this.nameEl.textContent = text
    return this
  }
  setDesc(text: string) {
    this.descEl.textContent = text
    return this
  }
  setHeading() {
    return this
  }
  addButton(build: (button: Button) => unknown) {
    const button = new Button()
    this.settingEl.append(button.el)
    build(button)
    return this
  }
  addExtraButton(build: (button: Button) => unknown) {
    return this.addButton(build)
  }
  addText(build: (text: Text) => unknown) {
    const text = new Text()
    this.settingEl.append(text.inputEl)
    build(text)
    return this
  }
  addColorPicker(build: (text: Text) => unknown) {
    return this.addText(build)
  }
  addToggle(build: (toggle: Toggle) => unknown) {
    const toggle = new Toggle()
    this.settingEl.append(toggle.inputEl)
    build(toggle)
    return this
  }
  addDropdown(build: (dropdown: Dropdown) => unknown) {
    const dropdown = new Dropdown()
    this.settingEl.append(dropdown.selectEl)
    build(dropdown)
    return this
  }
}

export const Keymap = { isModEvent: () => false }

export const normalizePath = (path: string) => path.replace(/\/+/g, "/").replace(/^\/|\/$/g, "")

export const stripHeadingForLink = (heading: string) => heading.replace(/[#|^:%[\]\\]+/g, " ").replace(/\s+/g, " ").trim()
