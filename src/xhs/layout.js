// The host reports logical coordinates relative to the viewport. The status
// bar is already included in safeArea.top and in each button's bottom.
export function windowInsets(info, version) {
  if (!info || !(version >= 9490)) return null
  const { safeArea, windowWidth, windowHeight, gestureArea } = info
  const menuButtons = info.menuButtons || {}
  if (!safeArea || !(windowWidth > 0 && windowHeight > 0)) return null
  const visible = (rect) => rect && rect.width > 0 && rect.height > 0
  const buttons =
    version >= 9550 && visible(menuButtons.capsule)
      ? [menuButtons.capsule]
      : [menuButtons.back, menuButtons.me, menuButtons.share].filter(visible)
  const insets = {
    top: Math.max(0, safeArea.top),
    right: Math.max(0, windowWidth - safeArea.right),
    bottom: Math.max(0, windowHeight - safeArea.bottom),
    left: Math.max(0, safeArea.left, visible(gestureArea) ? gestureArea.right : 0),
  }
  for (const rect of buttons) {
    // A vertical capsule can sit below the clock along a side edge. Reserve
    // the nearer side only when that costs less space than clearing its bottom.
    const left = rect.right
    const right = windowWidth - rect.left
    if (rect.height > rect.width && Math.min(left, right) < rect.bottom) {
      if (left < right) insets.left = Math.max(insets.left, left)
      else insets.right = Math.max(insets.right, right)
    } else {
      insets.top = Math.max(insets.top, rect.bottom)
    }
  }
  if (!(insets.left + insets.right < windowWidth && insets.top + insets.bottom < windowHeight)) return null
  return insets
}

// Only the header may use the space next to a horizontal, right-hand capsule.
// Dialogs still clear its bottom. Side-mounted controls keep their own column.
export function headerSpace(info, version, insets = windowInsets(info, version)) {
  const capsule = info?.menuButtons?.capsule
  if (!insets || !(version >= 9550) || !capsule) return null
  const { left, right, top, bottom, width, height } = capsule
  const safeTop = Math.max(0, info.safeArea.top)
  if (!(width > height && height > 0 && top >= 0 && bottom > top && bottom > safeTop)) return null
  if (!(left >= info.windowWidth / 2 && right > left && right <= info.windowWidth)) return null
  const room = left - insets.left
  const usable = info.windowWidth - insets.left - insets.right
  // Allow for the longest beach name, the counter and spacing at 100% UI size.
  const minWidth = info.windowWidth > 540 ? 352 : usable <= 360 ? 200 : 248
  if (room < minWidth) return null
  return {
    top: safeTop,
    // Mirror the gap above the capsule so the first row shares its center.
    height: bottom - safeTop + Math.max(0, top - safeTop),
    end: Math.max(0, info.windowWidth - insets.right - left),
    inline: room >= (info.windowHeight <= 510 ? 600 : 760),
  }
}

export function installLayout(miniTool, version) {
  const root = document.documentElement
  const hud = document.getElementById('hud')
  function apply(insets, info) {
    for (const edge of ['top', 'right', 'bottom', 'left']) {
      const name = '--safe-' + edge
      if (insets) root.style.setProperty(name, insets[edge] + 'px')
      else root.style.removeProperty(name)
    }
    const space = headerSpace(info, version, insets)
    root.classList.toggle('xhs-header', !!space)
    root.classList.toggle('xhs-inline', !!space?.inline)
    for (const key of ['top', 'height', 'end']) {
      if (space) root.style.setProperty('--header-' + key, space[key] + 'px')
      else root.style.removeProperty('--header-' + key)
    }
    // Keep breakpoints based on the space below native chrome.
    const width = hud.clientWidth || window.innerWidth
    const height = space ? info.windowHeight - insets.top - insets.bottom : hud.clientHeight || window.innerHeight
    root.classList.toggle('xhs-compact', width <= 839)
    root.classList.toggle('xhs-narrow', width <= 360)
    root.classList.toggle('xhs-short', height <= 450)
  }

  const snapshot = window.xhs?.launchOptions?.miniToolEnv?.windowInfo
  apply(windowInsets(snapshot, version), snapshot)
  let sequence = 0
  async function measure() {
    if (!(version >= 9490) || typeof miniTool?.getWindowInfo !== 'function') return
    const id = ++sequence
    try {
      const info = await miniTool.getWindowInfo()
      const insets = windowInsets(info, version)
      if (id === sequence && insets) apply(insets, info)
    } catch {
      // Keep the last valid insets for this orientation, or the CSS safe area.
    }
  }
  let pending = 0
  window.addEventListener('resize', () => {
    sequence++
    cancelAnimationFrame(pending)
    pending = requestAnimationFrame(() => {
      apply(null)
      measure()
    })
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) measure()
  })
  measure()
}
