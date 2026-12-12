import './style.css'
import { drawChart, chartPoint } from './chart.js'
import { brushRadius } from './grid.js'
import { createScene } from './scene.js'
import { createSound } from './sound.js'
import { createHUD, tools, brushTools, normalizeUiScale } from './hud.js'
import { beaches, mix } from './terrain.js'
import { FrameClock, initialProfile, profiles } from './performance.js'

// Both clients share the simulation and input lifecycle. The host must finish
// loading saved data before island() performs its first automatic save.
export function startGame({ storage, xhs = false, shouldReduce, status, fail }) {
  const canvas = document.getElementById('game')
  const { read, write } = storage
  let frameId = null
  let paused = false
  let ready = false
  function requestFrame() {
    if (!paused && frameId === null && !document.hidden) frameId = requestAnimationFrame(draw)
  }
  const sound = createSound()
  const prefs = read('prefs') || {}
  const state = {
    coast: 0,
    found: 0,
    undo: [],
    redo: [],
    tool: 'sand',
    radius: 1,
    water: 'boat',
    grade: 'smooth',
    source: 1,
    swell: 1,
    sandTone: 0,
    chest: false,
    scale: 1,
    decor: 'shell',
    tower: 0,
    angle: 0,
    dusk: false,
    tide: true,
    erode: true,
    audio: true,
    ...prefs,
    uiScale: normalizeUiScale(prefs.uiScale),
    profile: initialProfile(
      prefs.profile,
      xhs || matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0,
    ),
  }
  let preferredProfile = state.profile
  const game = createScene(canvas, profiles[state.profile], requestFrame, xhs)
  const ui = createHUD(state, {
    storageNotice: storage.notice,
    click: () => sound.play('click'),
    leave: () => {
      game.hidePreview()
      requestFrame()
    },
    undo: () => historyStep('undo'),
    redo: () => historyStep('redo'),
    home: () => {
      game.resetView()
      game.hidePreview()
    },
    travel,
    chart: (chart) => {
      drawChart(chart, game)
      chart.addEventListener('click', (e) => {
        const p = chartPoint(chart, e)
        game.focus(p.x, p.z, undefined, true)
        ui.modal.close()
        game.hidePreview()
      })
    },
    reset,
    island,
    select,
    rotate,
    option,
    wave: () => {
      const before = game.snapshot()
      game.wave()
      activeUntil = performance.now() + 6000
      remember(before)
      sound.play('water')
      ui.toast('浪潮正从外海涌来')
    },
    tune: (key, value) => {
      state[key] = value
      if (key === 'profile') {
        preferredProfile = value
        game.setProfile(profiles[value])
        savePrefs()
      } else if (key === 'uiScale') savePrefs()
      else applyPrefs()
    },
  })
  function savePrefs() {
    const { coast, audio, tide, erode, dusk, source, swell, sandTone, uiScale } = state
    write('prefs', {
      coast, audio, tide, erode, dusk, source, swell, sandTone, uiScale,
      profile: preferredProfile, mapRevision: 2,
    })
  }
  function applyPrefs() {
    const { tide, erode, dusk, source, swell, sandTone } = state
    game.sunlight(dusk)
    game.settings.tide = tide
    game.settings.erode = erode
    game.settings.source = source
    game.settings.swell = swell
    game.sandTone(sandTone)
    savePrefs()
    ui.update()
  }
  function option(key, value) {
    state[key] = key === 'dusk' ? value : !state[key]
    if (key === 'audio') sound.setEnabled(state.audio)
    applyPrefs()
  }
  function saveView() {
    write('view' + state.coast, game.viewState())
  }
  function save() {
    saveView()
    write('beach' + state.coast, game.snapshot())
  }
  function sync() {
    const before = state.found
    state.chest = game.items().some((s) => s.type === 'chest' && s.variant === 1)
    state.found = 5 - game.items().filter((s) => s.treasure).length
    if (state.found < 5 && state.decor === 'star') state.decor = 'shell'
    if (before !== state.found) ui.options()
    ui.update()
    game.refresh()
    save()
  }
  function remember(snapshot) {
    state.undo.push(snapshot)
    if (state.undo.length > 42) state.undo.shift()
    state.redo.length = 0
    sync()
  }
  function historyStep(key) {
    if (!state[key].length || drag) return
    state[key === 'undo' ? 'redo' : 'undo'].push(game.snapshot())
    game.load(state[key].pop())
    game.hidePreview()
    sound.play('undo')
    sync()
  }
  function reset(starter) {
    const old = game.snapshot()
    game.reset(state.coast, starter)
    select('sand')
    remember(old)
    ui.toast(starter ? '示例沙堡已恢复' : '沙滩准备好了')
  }
  function island(index, first = false) {
    if (!first && state.coast === index) return
    if (!first) save()
    state.coast = index
    state.undo.length = state.redo.length = 0
    game.settings.source = state.source
    game.settings.swell = state.swell
    const data = read('beach' + index)
    if (data != null) {
      try {
        if (data.coast !== index || !Array.isArray(data.items)) throw new Error('Invalid beach')
        game.load(data)
      } catch {
        storage.protect?.('beach' + index)
        game.reset(index, !index || index === 3)
        ui.toast('存档无法读取，已载入初始海滩')
      }
    } else game.reset(index, !index || index === 3)
    game.resetView(read('view' + index))
    select(index === 3 ? 'water' : 'sand')
    applyPrefs()
    sync()
  }

  const pointers = new Map()
  const keys = new Set()
  const movement = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowleft', 'arrowdown', 'arrowright'])
  let drag = null,
    space = false,
    gesture = null,
    hover = null
  function cursor() {
    canvas.style.cursor = space || state.moving ? 'grab' : 'crosshair'
  }
  function travel() {
    if (drag || gesture) return
    state.moving = !state.moving
    hover = null
    cursor()
    game.hidePreview()
    ui.options()
    if (state.moving) ui.toast('拖动画面，点击想要居中的位置')
  }
  function select(tool) {
    if (drag) return
    state.moving = false
    cursor()
    state.tool = tool
    state.angle = 0
    if (tool === 'water') state.water = 'boat'
    ui.options()
    game.hidePreview()
    if (hover) showPreview(hover)
  }
  function rotate() {
    if (!['tower', 'wall', 'decor', 'gate', 'water'].includes(state.tool)) return
    state.angle = (state.angle + Math.PI / 12) % (Math.PI * 2)
    if (hover) showPreview(hover)
    else ui.toast('已旋转 ' + (Math.round((state.angle * 180) / Math.PI) % 360) + '°', 800)
  }

  const savedCoast = prefs.mapRevision === 2 && Number.isInteger(state.coast) && beaches[state.coast]
  island(savedCoast ? state.coast : 3, true)
  const wake = () => {
    sound.setEnabled(state.audio)
    document.removeEventListener('pointerdown', wake, true)
    document.removeEventListener('keydown', wake, true)
  }
  document.addEventListener('pointerdown', wake, true)
  document.addEventListener('keydown', wake, true)

  function capturePhoto() {
    if (paused || document.hidden) return null
    const data = game.photo()
    if (!data.startsWith('data:image/png;base64,')) throw new Error('Invalid canvas image')
    ui.flash()
    sound.play('photo')
    return { data, beach: beaches[state.coast] }
  }

  const radius = (p) => brushRadius(p.x, p.z, [0.55, 1.02, 1.65][state.radius])
  const size = () => [0.7, 1, 1.36][state.scale]
  function active() {
    return state.tool === 'water' ? state.water : state.tool === 'smooth' ? state.grade : state.tool
  }
  function painting() {
    return brushTools.has(state.tool) || active() === 'pour'
  }
  function placement(p, start) {
    const s = { x: p.x, z: p.z, size: size(), rotation: state.angle, type: active(), variant: 0 }
    if (s.type === 'boat') {
      s.size = 1.1
      s.variant = state.chest ? 1 + (game.items().filter((o) => o.type === 'boat').length % 2) : 0
      s.rotation = 2.62
    }
    if (s.type === 'decor') {
      s.type = state.decor
      s.size = 1
      if (
        p.hit &&
        ['flag', 'shell', 'flower', 'star'].includes(s.type) &&
        ['keep', 'wall', 'gate', 'tower'].includes(p.hit.userData.spec.type)
      ) {
        s.x = p.point.x
        s.z = p.point.z
        s.support = { ...p.hit.userData.spec }
        s.lift = Math.max(0, p.point.y - p.hit.position.y - 0.035)
      }
    }
    if (s.type === 'tower') {
      if (state.tower === 3) s.type = 'keep'
      else s.variant = state.tower
    }
    if (['wall', 'bridge', 'sluice'].includes(s.type)) {
      const across = s.type !== 'wall'
      if (across) s.size = 1
      if (s.type === 'sluice') s.open = false
      s.length = across ? 4.5 : 2.9 * s.size
      if (start) {
        const dx = p.x - start.x,
          dz = p.z - start.z
        const length = Math.hypot(dx, dz)
        if (length > 0.38) {
          s.length = across ? Math.max(2, Math.min(10, length)) : Math.min(22, length)
          s.rotation = -Math.atan2(dz, dx)
          s.x = start.x + (dx * 0.5 * s.length) / length
          s.z = start.z + (dz * 0.5 * s.length) / length
        }
      }
    }
    // Set a fixed elevation on construction, so the tide can rise and
    // fall independently. Bridges and sluices bring their own supports.
    if (s.type !== 'boat' && !s.support) {
      const beach = game.beach
      const water = beach.water[beach.index(s.x, s.z)]
      if (water > beach.foundation(s) + 0.02) s.deck = Math.max(0.22, water + 0.16)
    }
    return s
  }
  function blocked(s) {
    return game
      .items()
      .some(
        (o) =>
          o.type === s.type &&
          Math.hypot(o.x - s.x, o.z - s.z) < 0.07 &&
          Math.abs((o.lift || 0) - (s.lift || 0)) < 0.07 &&
          (s.type !== 'wall' || Math.abs(o.rotation - s.rotation) < 0.02),
      )
  }
  function showPreview(p) {
    if (!p || ui.modal.open || space || state.moving) {
      game.hidePreview()
      return
    }
    const hit = p.hit?.userData.spec
    if (hit?.treasure || (state.tool !== 'erase' && ['sluice', 'boat', 'chest'].includes(hit?.type) && !drag)) {
      canvas.style.cursor = 'pointer'
      if (hit.type === 'sluice') game.hidePreview()
      else game.showRing(hit, hit.type === 'boat' ? 0.59 : 0.48)
      return
    }
    canvas.style.cursor = 'crosshair'
    if (painting()) game.showRing(p, radius(p))
    else if (state.tool === 'erase') {
      const r = { keep: 1.64, tower: 1.08, palm: 0.7, wall: 0.75, gate: 1, rock: 0.6 }[hit?.type] || 0.42
      game.showRing(hit || p, r * (hit?.size || 1), true)
    } else {
      const s = placement(p, drag?.start)
      game.preview(s, blocked(s))
    }
  }
  function collect(obj) {
    const old = game.snapshot()
    game.puff(obj.position, 39, true)
    game.remove(obj)
    sound.play('star')
    remember(old)
    game.hidePreview()
    ui.toast(state.found === 5 ? '海星集齐啦！已解锁海星装饰' : '捡到一只海星！  ' + state.found + ' / 5')
  }
  function interact(o) {
    const s = o.userData.spec
    if (s.type === 'sluice') {
      game.toggle(o)
      sound.play('build')
      sound.play('water')
      ui.toast(s.open ? '水闸已关闭，看看上游的水位' : '水闸已开启')
    } else if (s.type === 'boat') {
      o.userData.spec = { ...s, moored: !s.moored }
      game.ripple(s.x, s.z)
      sound.play('water')
      ui.toast(s.moored ? '起航啦' : '小船已停泊')
    } else if (s.type === 'chest') {
      if (s.variant) {
        ui.toast('已解锁彩色船帆')
        return
      }
      game.remove(o)
      const placed = game.add({ ...s, variant: 1 })
      game.puff(placed.position, 48, true)
      sound.play('star')
      ui.toast('宝箱找到了！新放的小船有彩色船帆啦', 2700)
    }
    game.hidePreview()
    remember(drag.before)
  }
  function place(p) {
    if (state.tool === 'erase') {
      if (!p.hit) {
        ui.toast('点一下要移除的建筑或装饰')
        return
      }
      if (p.hit.userData.spec.type === 'chest') {
        ui.toast('宝箱是寻宝标记，点击它可以开箱')
        return
      }
      game.puff(p.hit.position, 24)
      game.remove(p.hit)
      sound.play('erase')
    } else {
      const s = placement(p, drag.start)
      if (blocked(s)) {
        ui.toast('这里已经放过了')
        return
      }
      const obj = game.add(s)
      obj.updateMatrixWorld(true)
      if (s.type === 'boat') {
        if (p.water) {
          game.ripple(s.x, s.z)
          sound.play('water')
        } else {
          game.puff(obj.position, 8)
          sound.play('sand')
          ui.toast('小船已搁浅，挖条水道让它浮起来吧')
        }
      } else {
        game.puff(obj.position, 25)
        sound.play('build')
        if (s.type === 'sluice') ui.toast('点水闸可以开关')
      }
    }
    remember(drag.before)
  }
  function stamp(p, strength) {
    game.sculpt(active(), p.x, p.z, radius(p), strength, drag.start.y, drag.heading || 0)
    drag.changed = true
  }
  function firstTouch() {
    if (!drag.waiting) return
    drag.waiting = false
    stamp(drag.start, 1)
    feedback(drag.start)
  }
  function stroke(p, time) {
    firstTouch()
    const prev = drag.last
    const d = Math.hypot(p.x - prev.x, p.z - prev.z)
    const spacing = radius(p) * 0.245
    const count = Math.floor(d / spacing)
    if (count > 0) {
      drag.heading = Math.atan2(p.z - prev.z, p.x - prev.x)
      for (let i = 1; i <= count; i++) {
        const t = (i * spacing) / d
        const q = { x: mix(prev.x, p.x, t), z: mix(prev.z, p.z, t) }
        stamp(q, state.tool === 'dig' ? 0.73 : 0.53)
        drag.last = q
      }
      drag.next = time + 160
    } else if (time >= drag.next) {
      stamp(p, 0.63)
      drag.next = time + 95
    } else return
    feedback(p)
  }
  function feedback(p) {
    if (active() === 'pour' || p.water) {
      const now = performance.now()
      if (!drag.splash || now - drag.splash > 210) {
        game.ripple(p.x, p.z, 0.73)
        drag.splash = now
        sound.play('water')
      }
      return
    }
    game.puff(p, 6)
    sound.play(state.tool === 'dig' ? (p.y < 0.12 ? 'water' : 'dig') : 'sand')
  }

  const position = (e) => ({ x: e.clientX, y: e.clientY })
  const pick = (e) => game.pick(e.clientX, e.clientY, 'objects')
  function gestureState() {
    const [a, b] = [...pointers.values()]
    const x = b.x - a.x,
      y = b.y - a.y
    return {
      x: (a.x + b.x) * 0.5,
      y: (a.y + b.y) * 0.5,
      d: Math.max(5, Math.hypot(x, y)),
      angle: Math.atan2(y, x),
    }
  }
  function cancel() {
    if (drag?.changed) game.load(drag.before)
    drag = gesture = hover = null
    pointers.clear()
    keys.clear()
    cursor()
    game.hidePreview()
  }
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  canvas.addEventListener('pointerdown', (e) => {
    if (paused || pointers.size >= 2 || ui.modal.open) return
    e.preventDefault()
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, position(e))
    hover = null
    game.hidePreview()
    if (pointers.size === 2) {
      if (drag?.changed) game.load(drag.before)
      drag = null
      gesture = gestureState()
      gesture.anchor = game.anchorAt(gesture)
      return
    }
    const nav =
      e.button === 2 || e.ctrlKey ? 'orbit' : space || e.button === 1 || e.shiftKey || state.moving ? 'pan' : null
    if (nav) {
      const origin = position(e)
      drag = { mode: nav, origin, anchor: game.anchorAt(origin), moved: false }
      canvas.style.cursor = 'grabbing'
      return
    }
    const start = pick(e)
    const star = start.hit?.userData.spec.treasure
    const target = start.hit?.userData.spec
    const interactive = state.tool !== 'erase' && ['sluice', 'boat', 'chest'].includes(target?.type)
    const mode = star ? 'star' : interactive ? 'interact' : painting() ? 'brush' : 'place'
    const now = performance.now()
    drag = { mode, start, last: start, point: start, before: game.snapshot(), next: now + 185 }
    if (mode === 'brush') {
      drag.waiting = true
      if (e.pointerType !== 'touch') firstTouch()
      game.showRing(start, radius(start))
    } else if (mode === 'place') showPreview(start)
  })
  function dragPoint(e) {
    if (drag.mode === 'brush' || ['wall', 'bridge', 'sluice'].includes(active())) {
      return game.pick(e.clientX, e.clientY, 'ground', drag.start.water?.y ?? drag.start.y)
    }
    return pick(e)
  }
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId)
    if (!prev) {
      if (drag || e.pointerType === 'touch' || gesture) return
      hover = pick(e)
      showPreview(hover)
      return
    }
    pointers.set(e.pointerId, position(e))
    if (gesture) {
      if (pointers.size !== 2) return
      const next = gestureState()
      next.anchor = gesture.anchor
      game.moveAnchor(gesture.anchor, next, next.d / gesture.d, next.angle - gesture.angle)
      gesture = next
      return
    }
    if (!drag) return
    if (drag.mode === 'orbit' || drag.mode === 'pan') {
      if (!drag.moved && Math.hypot(e.clientX - drag.origin.x, e.clientY - drag.origin.y) < 3) return
      drag.moved = true
      if (drag.mode === 'pan') game.moveAnchor(drag.anchor, position(e))
      else game.orbit(e.clientX - prev.x, e.clientY - prev.y)
      return
    }
    if (drag.mode === 'star' || drag.mode === 'interact') return
    const p = (drag.point = dragPoint(e))
    if (drag.mode === 'brush') {
      if (!drag.waiting || Math.hypot(p.x - drag.start.x, p.z - drag.start.z) > 0.07) stroke(p, performance.now())
    }
    showPreview(p)
  })
  canvas.addEventListener('pointerup', (e) => {
    if (!pointers.delete(e.pointerId)) return
    if (!pointers.size) gesture = null
    if (!drag) return
    if (drag.mode === 'pan' || drag.mode === 'orbit') {
      if (!drag.moved) {
        const { x, y, z } = game.anchorAt(drag.origin, true)
        game.focus(x, z, y)
      }
    } else if (drag.mode === 'star') collect(drag.start.hit)
    else if (drag.mode === 'interact') interact(drag.start.hit)
    else if (drag.mode === 'place') place(dragPoint(e))
    else if (drag.mode === 'brush') {
      stroke(dragPoint(e), 0)
      if (drag.changed) remember(drag.before)
    }
    drag = null
    cursor()
    game.hidePreview()
  })
  canvas.addEventListener('pointerleave', () => {
    hover = null
    if (!drag) game.hidePreview()
  })
  canvas.addEventListener('pointercancel', cancel)
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      if (!drag && !gesture)
        game.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : e.deltaMode === 1 ? 0.033 : 0.00155)), position(e))
      if (!drag) {
        hover = pick(e)
        showPreview(hover)
      }
    },
    { passive: false },
  )

  window.addEventListener('keydown', (e) => {
    if (paused || ui.modal.open || e.repeat) return
    const k = e.key.toLowerCase()
    if (k === 'escape') {
      if (state.moving && !drag) travel()
      cancel()
      return
    }
    if (drag) return
    if (e.ctrlKey || e.metaKey) {
      if (k === 'z' || k === 'y') {
        e.preventDefault()
        historyStep(e.shiftKey || k === 'y' ? 'redo' : 'undo')
      }
      return
    }
    if (movement.has(k)) {
      e.preventDefault()
      if (!keys.size)
        game.walk(
          k === 'd' || k === 'arrowright' ? 1 : k === 'a' || k === 'arrowleft' ? -1 : 0,
          k === 's' || k === 'arrowdown' ? 1 : k === 'w' || k === 'arrowup' ? -1 : 0,
          0.035,
        )
      keys.add(k)
      hover = null
      game.hidePreview()
      return
    }
    if (k === 'g') travel()
    if (k === 'm') ui.show('atlas')
    if (['+', '=', '-'].includes(k)) {
      game.zoom(k === '-' ? 1 / 1.22 : 1.22)
      game.hidePreview()
    }
    if (k === ' ' && !e.target.closest('button')) {
      e.preventDefault()
      space = true
      canvas.style.cursor = 'grab'
      game.hidePreview()
    }
    if (k === 'r') rotate()
    if (k === 'f') {
      game.resetView()
      game.hidePreview()
    }
    if (k === 'h' || k === '?') ui.show('help')
    if (k >= '1' && k <= '9' && k.length === 1) select(tools[+k - 1][0])
  })
  window.addEventListener('keyup', (e) => {
    keys.delete(e.key.toLowerCase())
    if (e.key === ' ') {
      space = false
      cursor()
    }
  })
  window.addEventListener('blur', () => {
    space = false
    cancel()
  })
  window.addEventListener('pagehide', save)

  const clock = new FrameClock()
  let activeUntil = 0
  function activity() {
    activeUntil = Math.max(activeUntil, performance.now() + 1600)
  }
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown']) {
    window.addEventListener(type, activity, { passive: true })
  }
  function resume() {
    clock.reset()
    shouldReduce?.(0, false)
    if (frameId !== null) cancelAnimationFrame(frameId)
    frameId = null
    requestFrame()
  }
  document.addEventListener('visibilitychange', resume)
  window.addEventListener('pageshow', resume)
  ui.modal.addEventListener('close', resume)
  let seenView = 0,
    saveAfter = 0
  const pressed = (a, b) => Number(keys.has(a) || keys.has(b))
  function frame(t) {
    frameId = null
    if (document.hidden) return
    if (ui.modal.open) {
      // Render changes to settings or orientation once, then sleep until close.
      game.tick(0)
      return
    }
    requestFrame()
    const profile = profiles[state.profile]
    const busy = t < activeUntil || drag || gesture || keys.size
    const dt = clock.sample(t, busy ? profile.active : profile.idle)
    if (dt === null) return
    if (shouldReduce?.(t, busy, state.profile === 0)) {
      if (!state.profile) {
        stopDrawing()
        cancel()
        save()
        status('设备运行较慢，已暂停游戏。可以关闭其他应用后继续。', true, () => {
          paused = false
          sound.setPaused(false)
          status()
          resume()
        })
        return
      }
      state.profile--
      game.setProfile(profiles[state.profile])
      ui.toast('已降低画质，让海滩运行更流畅')
    }
    if (keys.size && !drag && !gesture) {
      const right = pressed('d', 'arrowright') - pressed('a', 'arrowleft')
      const down = pressed('s', 'arrowdown') - pressed('w', 'arrowup')
      if (right || down) game.walk(right, down, dt)
    }
    if (seenView !== game.viewRevision) {
      seenView = game.viewRevision
      saveAfter = t + 350
    } else if (saveAfter && t >= saveAfter) {
      saveAfter = 0
      saveView()
    }
    if (drag?.mode === 'brush') {
      if (drag.waiting && t >= drag.next - 95) firstTouch()
      if (t >= drag.next) stroke(drag.point, t)
    }
    game.tick(dt)
    ui.setTide(game.tideStatus())
  }

  function draw(t) {
    if (!xhs) return frame(t)
    try {
      frame(t)
      if (!ready && !paused && !document.hidden) {
        ready = true
        status()
      }
    } catch (error) {
      stopDrawing()
      fail(error)
    }
  }

  function stopDrawing() {
    paused = true
    sound.setPaused(true)
    if (frameId !== null) cancelAnimationFrame(frameId)
    frameId = null
    if (ui.modal.open) ui.modal.close()
  }

  if (xhs) {
    let losses = 0
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault()
      stopDrawing()
      cancel()
      save()
      ready = false
      losses++
      status(losses <= 2 ? '画面中断，正在恢复…' : '画面多次中断，请重新打开。', true)
    })
    canvas.addEventListener('webglcontextrestored', () => {
      if (losses > 2) return
      try {
        game.restoreContext()
        paused = false
        sound.setPaused(false)
        resume()
      } catch (error) {
        fail(error)
      }
    })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) save()
    })
  }
  requestFrame()
  return { toast: ui.toast, capturePhoto }
}
