// Picks the colour for a new category, so it can be told apart from the others

const PALETTE = [
  "#e5484d", // red
  "#3e63dd", // blue
  "#f76b15", // orange
  "#30a46c", // green
  "#8e4ec6", // purple
  "#ffc53d", // yellow
  "#e93d82", // pink
  "#12a594", // teal
  "#ad7f58", // brown
  "#00a2c7", // light blue
]

// Returns the palette colour that is least like any colour already used
export function nextColour(used: string[]): string {
  const usedColours = used.map(parse).filter((colour): colour is number[] => colour !== null)
  let best = PALETTE[0]
  let bestDistance = -1
  for (const option of PALETTE) {
    const colour = parse(option) ?? []
    const closest = Math.min(...usedColours.map((other) => distance(colour, other)))
    if (closest > bestDistance) {
      best = option
      bestDistance = closest
    }
  }
  // Once every colour is taken, goes through them again in order
  return bestDistance === 0 ? PALETTE[used.length % PALETTE.length] : best
}

function parse(colour: string): number[] | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(colour)
  return match ? match.slice(1).map((part) => parseInt(part, 16)) : null
}

function distance(a: number[], b: number[]): number {
  return Math.hypot(...a.map((value, index) => value - b[index]))
}
