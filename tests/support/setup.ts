// Adds what Obsidian and a real browser provide but jsdom does not

import { beforeEach } from "vitest"
import { menus, modals, notices, undoButtons } from "./obsidian"

const proto = HTMLElement.prototype as any

proto.createEl = function (tag: string, options: { cls?: string; text?: string } = {}) {
  const el = document.createElement(tag)
  if (options.cls) el.className = options.cls
  if (options.text !== undefined) el.textContent = options.text
  this.appendChild(el)
  return el
}
proto.createDiv = function (options?: object) {
  return this.createEl("div", options)
}
proto.createSpan = function (options?: object) {
  return this.createEl("span", options)
}
proto.addClass = function (...names: string[]) {
  this.classList.add(...names)
}
proto.setText = function (text: string) {
  this.textContent = text
}
proto.empty = function () {
  this.replaceChildren()
}

// CodeMirror measures text, which jsdom cannot do
Range.prototype.getClientRects = () => [] as unknown as DOMRectList
Range.prototype.getBoundingClientRect = () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }) as DOMRect

beforeEach(() => {
  notices.length = 0
  modals.length = 0
  menus.length = 0
  undoButtons.length = 0
  document.body.replaceChildren()
})
