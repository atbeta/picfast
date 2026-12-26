export function extractDominantHSL(file: File, cb: (hue: number, sat: number) => void) {
  const url = URL.createObjectURL(file)
  const img = new Image()
  img.onload = () => {
    try {
      const canvas = document.createElement('canvas')
      const size = 32
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(img, 0, 0, size, size)
      const data = ctx.getImageData(0, 0, size, size).data
      let rSum = 0
      let gSum = 0
      let bSum = 0
      let n = 0
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i]
        const g = data[i + 1]
        const b = data[i + 2]
        const max = Math.max(r, g, b)
        const min = Math.min(r, g, b)
        const weight = 0.2 + (max - min) / 255
        rSum += r * weight
        gSum += g * weight
        bSum += b * weight
        n += weight
      }
      if (n === 0) return
      const r = rSum / n / 255
      const g = gSum / n / 255
      const b = bSum / n / 255
      const max = Math.max(r, g, b)
      const min = Math.min(r, g, b)
      const l = (max + min) / 2
      const d = max - min
      if (d === 0) {
        cb(30, 30)
        return
      }
      const s = d / (1 - Math.abs(2 * l - 1) || 1)
      let h = 0
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6
      else if (max === g) h = ((b - r) / d + 2) / 6
      else h = ((r - g) / d + 4) / 6
      cb(Math.round(h * 360), Math.round(Math.min(0.85, s) * 100))
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  img.onerror = () => URL.revokeObjectURL(url)
  img.src = url
}
