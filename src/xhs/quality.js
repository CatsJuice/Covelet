// Inspect active frames only. Initial compilation, menu time and background
// gaps should not lower quality. Require two consecutive slow windows.
export function createMonitor() {
  let start, count, slow
  return function shouldReduce(now, active, lowest = false) {
    if (!active || start === undefined) {
      start = active ? now : undefined
      count = slow = 0
      return false
    }
    count++
    const elapsed = now - start
    if (elapsed < 1500) return false
    // At the last tier, interrupt play only if even input is barely usable.
    const threshold = lowest ? 6 : 22
    slow = count * 1000 < threshold * elapsed ? slow + 1 : 0
    start = now
    count = 0
    if (slow < 2) return false
    slow = 0
    return true
  }
}
