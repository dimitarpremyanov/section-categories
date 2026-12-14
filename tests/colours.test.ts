import { describe, expect, it } from "vitest"
import { nextColour } from "../src/colours"

describe("nextColour", () => {
  it("gives ten different colours before repeating any", () => {
    const used: string[] = []
    for (let count = 0; count < 10; count++) used.push(nextColour(used))
    expect(new Set(used).size).toBe(10)
    expect(used).toContain(nextColour(used))
    expect(nextColour([...used, used[0]])).not.toBe(nextColour(used))
  })

  it("avoids colours close to ones chosen by hand", () => {
    // Almost the palette's red, blue, orange, pink and brown
    const used = ["#e54848", "#4060dd", "#f56a17", "#e83f80", "#aa8058"]
    expect(["#30a46c", "#8e4ec6", "#ffc53d", "#12a594", "#00a2c7"]).toContain(nextColour(used))
  })

  it("copes with no colours, or ones it cannot read", () => {
    expect(nextColour([])).toMatch(/^#[0-9a-f]{6}$/)
    expect(nextColour(["red", ""])).toMatch(/^#[0-9a-f]{6}$/)
  })
})
