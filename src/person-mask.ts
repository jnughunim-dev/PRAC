const alpha = Uint8Array.from({ length: 256 }, (_, value) => {
  const t = Math.max(0, Math.min(1, (value / 255 - .28) / .48))
  return Math.round(t * t * (3 - 2 * t) * 255)
})

/** Reuse a white RGBA buffer; the lookup table exactly preserves the original alpha equation. */
export function updatePersonMask(pixels: Uint8ClampedArray, mask: Uint8Array, width: number, height: number, chin: number) {
  let left = 1, right = 0
  for (let y = 0; y < height; y++) {
    const body = y / height > chin
    for (let x = 0, i = y * width; x < width; x++, i++) {
      pixels[i * 4 + 3] = alpha[mask[i]!]!
      if (body && mask[i]! > 200) { const px = x / width; left = Math.min(left, px); right = Math.max(right, px) }
    }
  }
  return { left, right }
}
