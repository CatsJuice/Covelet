import './style.css'
import { drawChart, chartPoint } from './chart.js'
import { createTimelapse } from './timelapse.js'
import { spanTypes } from './workshop.js'
import { footing, onRoof, transformGroup, pivot } from './construction.js'
import { blueprint, readBlueprint, times, weatherTypes } from './blueprint.js'
import { brushRadius, HALF } from './grid.js'
import { createScene } from './scene.js'
import { createSound } from './sound.js'
import { createHUD, tools, brushTools, normalizeUiScale } from './hud.js'
import { mix } from './terrain.js'
import { beaches, validCoast } from './presets.js'
import { FrameClock, initialProfile, profiles } from './performance.js'

// Keep the gallery offline in both the standalone HTML and mini tool.
const previews = import.meta.glob('./previews/*.webp', { eager: true, query: '?inline', import: 'default' })

// Both clients share the simulation and input lifecycle. The host must finish
// loading saved data before island() performs its first automatic save.
export function startGame({ storage, files, xhs = false, shouldReduce, status, fail }) {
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
    speed: 1,
    frozen: false,
    camera: 'normal',
    arrows: false,
    tide: true,
    erode: true,
    audio: true,
    ...prefs,
    time: times.includes(prefs.time) ? prefs.time : prefs.dusk ? 'dusk' : 'day',
    weather: weatherTypes.includes(prefs.weather) ? prefs.weather : 'sun',
    uiScale: normalizeUiScale(prefs.uiScale),
    profile: initialProfile(
      prefs.profile,
      xhs || matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0,
    ),
  }
  let preferredProfile = state.profile
  const game = createScene(canvas, profiles[state.profile], requestFrame, xhs)
  const movie = createTimelapse(canvas, xhs)
  const mapData = () => blueprint(game.snapshot(), state)
  let selection = []
  game.settings.onCollapse = () => {
    if (selection.some((o) => !o.parent)) {
      selection = []
      state.count = 0
      state.pasting = false
      game.outline(selection)
      ui.options()
    }
    if (!drag) save()
    sound.play('erase')
    ui.toast('地基被掏空了，可以用湿沙提前加固')
  }
  const ui = createHUD(state, {
    preview: (i) => previews[`./previews/${i}.webp`],
    movie,
    files,
    slots: () =>
      [0, 1, 2].map((i) => {
        const slot = read('slot' + i)
        return slot && validCoast(slot.map?.coast) ? slot : null
      }),
    store(i) {
      const success = write('slot' + i, mapData())
      if (success === false) return '存储空间不足，本次存档只保留在当前页面'
      return storage.notice?.() || '已存入第 ' + (i + 1) + ' 个位置'
    },
    restore,
    exportMap() {
      const text = JSON.stringify(mapData())
      if (files) files.save(text)
      else {
        ui.show('code')
        const field = document.getElementById('blueprint')
        field.value = text
        field.select()
      }
    },
    importMap() {
      if (files) files.pick(restore, invalidMap)
      else ui.show('code')
    },
    applyCode: () => restore(document.getElementById('blueprint').value),
    record() {
      if (movie.recording) {
        movie.stop()
        if (movie.frames.length) ui.show('replay')
        else ui.modal.close()
      } else {
        ui.modal.close()
        movie.start()
        ui.toast('延时摄影开始了，点红色摄像机结束录制')
      }
      ui.clockControls()
    },
    async downloadMovie() {
      const button = ui.modal.querySelector('[data-action="downloadMovie"]')
      button.disabled = true
      button.textContent = '正在生成…'
      try {
        const ext = await files.downloadMovie(movie.frames)
        button.textContent = '已生成 ' + ext.toUpperCase() + ' · 再次导出'
      } catch {
        button.textContent = '导出失败，点击重试'
      }
      button.disabled = false
    },
    pause,
    speed() {
      state.speed = { 1: 2, 2: 5, 5: 10, 10: 1 }[state.speed]
      state.frozen = false
      updateSpeed()
    },
    camera,
    overhead: () => camera(state.camera === 'top' ? 'normal' : 'top'),
    group: () => select('group'),
    done: () => select('tower'),
    copy() {
      state.pasting = !state.pasting
      game.outline(selection)
      state.angle = 0
      ui.options()
      ui.toast(state.pasting ? '点一下沙滩放置副本，按 R 旋转' : '已取消复制')
    },
    storageNotice: storage.notice,
    click: () => sound.play('click'),
    leave: () => {
      game.hidePreview()
      requestFrame()
    },
    undo: () => historyStep('undo'),
    redo: () => historyStep('redo'),
    home: () => camera('origin'),
    travel,
    chart: (chart) => {
      drawChart(chart, game)
      chart.addEventListener('click', (e) => {
        const p = chartPoint(chart, e)
        game.focus(p.x, p.z, undefined, true)
        state.camera = 'normal'
        ui.clockControls()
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
  function invalidMap() {
    const note = document.getElementById('archiveNote')
    if (note) note.textContent = '未能读取，请确认是完整的潮汐小筑蓝图'
  }
  function restore(input) {
    let data
    try {
      data = readBlueprint(input)
    } catch {
      invalidMap()
      return
    }
    ui.modal.close()
    if (state.coast !== data.map.coast) island(data.map.coast)
    const before = game.snapshot()
    before.climate = { time: state.time, weather: state.weather }
    try {
      game.load(data.map)
      state.time = data.time
      state.weather = data.weather
      applyPrefs()
      select('sand')
      camera('origin')
      remember(before)
      ui.toast('已载入' + beaches[state.coast] + '，可撤销')
    } catch {
      game.load(before)
      ui.toast('蓝图未能载入，已还原海滩')
    }
  }
  function updateSpeed() {
    game.settings.speed = state.frozen ? 0 : state.speed
    ui.clockControls()
    ui.toast(state.frozen ? '时间暂停，仍可建造' : '模拟速度 ' + state.speed + '×', 1000)
  }
  function pause() {
    state.frozen = !state.frozen
    updateSpeed()
  }
  function camera(mode) {
    if (mode === 'origin') game.resetView()
    else game.cameraMode(mode)
    if (state.camera === 'shore' || mode === 'shore') {
      state.moving = mode === 'shore'
      cursor()
      ui.options()
    }
    state.camera = mode === 'origin' ? 'normal' : mode
    ui.clockControls()
    game.hidePreview()
    if (mode === 'shore') ui.toast('拖动漫游，缩放调整高度，双指或右键转向')
  }
  function savePrefs() {
    const { coast, audio, tide, erode, time, weather, source, swell, sandTone, uiScale } = state
    write('prefs', {
      coast,
      audio,
      tide,
      erode,
      time,
      weather,
      source,
      swell,
      sandTone,
      uiScale,
      profile: preferredProfile,
      mapRevision: 2,
    })
  }
  function applyPrefs() {
    const { tide, erode, time, weather, source, swell, sandTone } = state
    Object.assign(game.settings, { time, weather, arrows: state.arrows })
    game.sunlight()
    game.settings.tide = tide
    game.settings.erode = erode
    game.settings.source = source
    game.settings.swell = swell
    game.sandTone(sandTone)
    savePrefs()
    ui.update()
  }
  function option(key) {
    state[key] = !state[key]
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
    const next = state[key].pop()
    const current = game.snapshot()
    if (next.climate) {
      current.climate = { time: state.time, weather: state.weather }
      Object.assign(state, next.climate)
      applyPrefs()
    }
    state[key === 'undo' ? 'redo' : 'undo'].push(current)
    if (state.tool === 'group') select('group')
    game.load(next)
    game.hidePreview()
    sound.play('undo')
    sync()
  }
  function sceneTool() {
    if (state.coast === 8) return 'dig'
    return game.beach.river ? 'water' : 'sand'
  }
  function reset(starter) {
    const old = game.snapshot()
    game.reset(state.coast, starter)
    state.camera = 'normal'
    select(starter ? sceneTool() : 'sand')
    remember(old)
    ui.toast(starter ? '已恢复「' + beaches[state.coast] + '」的初始场景' : '沙滩准备好了')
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
        game.reset(index, true)
        ui.toast('存档无法读取，已载入初始海滩')
      }
    } else game.reset(index, true)
    game.resetView(read('view' + index))
    state.camera = game.view.low ? 'shore' : game.view.pitch >= 1.47 ? 'top' : 'normal'
    select(sceneTool())
    if (game.view.low) {
      state.moving = true
      cursor()
      ui.options()
    }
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
    state.special = null
    selection = []
    state.count = 0
    state.pasting = false
    game.outline([])
    if (tool === 'group') ui.toast('拖出一个方框，选中里面的建筑')
    state.angle = 0
    if (tool === 'water') state.water = 'boat'
    ui.options()
    game.hidePreview()
    if (hover) showPreview(hover)
  }
  function selectedSpecs() {
    return selection.map((o) => o.userData.spec)
  }
  function placeGroup(p, rotating = false) {
    if (!selection.length || selection.some((o) => !o.parent)) {
      select('group')
      return
    }
    const specs = transformGroup(selectedSpecs(), p, state.angle, game.beach)
    const existing = game.items()
    if (specs.some((s) => (rotating ? outside(s) : blocked(s, existing)))) {
      ui.toast('这里放不下整组建筑，换个位置吧')
      return
    }
    const before = game.snapshot()
    if (rotating) selection.slice().reverse().forEach(game.remove)
    const copies = specs.map(game.add)
    if (rotating) {
      selection = copies
      state.angle = 0
    }
    game.outline(copies)
    game.disturb(p.x, p.z)
    game.puff(copies[0].position, 22)
    sound.play('build')
    remember(before)
  }
  function rotate() {
    if (state.tool === 'group') {
      if (!selection.length) return
      state.angle += Math.PI / 12
      if (!state.pasting) placeGroup(pivot(selectedSpecs()), true)
      else if (hover) showPreview(hover)
      else ui.toast('副本旋转 ' + (Math.round((state.angle * 180) / Math.PI) % 360) + '°', 900)
      return
    }
    if (!['tower', 'wall', 'decor', 'gate', 'water'].includes(state.tool)) return
    state.angle = (state.angle + Math.PI / 12) % (Math.PI * 2)
    if (hover) showPreview(hover)
    else ui.toast('已旋转 ' + (Math.round((state.angle * 180) / Math.PI) % 360) + '°', 800)
  }

  const savedCoast = prefs.mapRevision === 2 && validCoast(state.coast)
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
    if (state.special) return state.special[0]
    return state.tool === 'water' ? state.water : state.tool === 'smooth' ? state.grade : state.tool
  }
  function painting() {
    return (brushTools.has(state.tool) && active() !== 'fortify') || active() === 'pour'
  }
  const spans = new Set([...spanTypes, 'wall', 'bridge', 'sluice'])
  const interactiveTypes = new Set(['sluice', 'boat', 'chest', 'pump', 'flume', 'gauge', 'waterwheel'])
  const canInteract = (s) => state.tool !== 'erase' && active() !== 'fortify' && interactiveTypes.has(s?.type)
  function placement(p, start) {
    const s = { x: p.x, z: p.z, size: size(), rotation: state.angle, type: active(), variant: 0 }
    if (s.type === 'boat') {
      s.size = 1.1
      s.variant = state.chest ? 1 + (game.items().filter((o) => o.type === 'boat').length % 2) : 0
      s.rotation = 2.62
    }
    if (state.special) s.variant = state.special[3] || 0
    if (s.type === 'decor') {
      s.type = state.decor
      s.size = 1
    }
    if (s.type === 'tower') {
      if (state.tower === 3) s.type = 'keep'
      else s.variant = state.tower
    }
    if (spans.has(s.type)) {
      const across = s.type !== 'wall'
      if (across && !state.special) s.size = 1
      if (s.type === 'sluice') s.open = false
      s.length = across ? 4.5 : 2.9 * s.size
      if (start) {
        const dx = p.x - start.x,
          dz = p.z - start.z
        const length = Math.hypot(dx, dz)
        if (length > 0.38) {
          s.length = across ? Math.max(2, Math.min(state.special ? 14 : 10, length)) : Math.min(22, length)
          s.rotation = -Math.atan2(dz, dx)
          s.x = start.x + (dx * 0.5 * s.length) / length
          s.z = start.z + (dz * 0.5 * s.length) / length
        }
      }
    }
    if (p.hit && (!start || !spans.has(s.type) || Math.hypot(start.x - p.x, start.z - p.z) < 0.38))
      onRoof(s, p.hit, p.point)
    return footing(s, game.beach)
  }
  function outside(s) {
    return (
      Math.abs(s.x) + Math.abs((Math.cos(s.rotation) * (s.length || 0)) / 2) >= HALF ||
      Math.abs(s.z) + Math.abs((Math.sin(s.rotation) * (s.length || 0)) / 2) >= HALF
    )
  }
  function blocked(s, existing = game.items()) {
    return (
      outside(s) ||
      existing.some(
        (o) =>
          o.type === s.type &&
          Math.hypot(o.x - s.x, o.z - s.z) < 0.07 &&
          (o.tier || 0) === (s.tier || 0) &&
          Math.abs((o.lift || 0) - (s.lift || 0)) < 0.07 &&
          (s.type !== 'wall' || Math.abs(o.rotation - s.rotation) < 0.02),
      )
    )
  }
  function showPreview(p) {
    if (!p || p.sky || ui.modal.open || space || state.moving) {
      game.hidePreview()
      return
    }
    const hit = p.hit?.userData.spec
    if (state.tool === 'group') {
      if (state.pasting) game.outline(selection, p, state.angle)
      return
    }
    if (hit?.treasure || (canInteract(hit) && !drag)) {
      canvas.style.cursor = 'pointer'
      if (hit.type === 'sluice') game.hidePreview()
      else game.showRing(hit, hit.type === 'boat' ? 0.59 : 0.48)
      return
    }
    canvas.style.cursor = 'crosshair'
    if (active() === 'fortify') game.showRing(hit || p, (hit?.size || 1) * 1.22)
    else if (active() === 'leaves') game.showRing(p, 0.42)
    else if (painting()) game.showRing(p, radius(p))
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
    } else if (s.type === 'gauge') {
      ui.toast('当前水深 ' + (o.userData.level || 0).toFixed(2) + ' 米')
      return
    } else if (s.type === 'waterwheel') {
      ui.toast('水车转速 ' + ((Math.abs(o.userData.speed) * 30) / Math.PI).toFixed(1) + ' 转 / 分')
      return
    } else if (s.type === 'flume' || s.type === 'pump') {
      o.userData.spec = { ...s, enabled: s.enabled === false }
      ui.toast((s.type === 'pump' ? '水泵' : '引水槽') + (s.enabled === false ? '已启动' : '已关闭'))
      sound.play('water')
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
    if (p.sky) return
    if (active() === 'leaves') {
      if (game.scatter(p.x, p.z)) sound.play('water')
      else ui.toast('点有水的地方撒叶子')
      return
    }
    game.disturb(p.x, p.z)
    if (active() === 'fortify') {
      if (!game.fortify(p.hit)) return ui.toast('请点一下要加固的沙堡')
      sound.play('sand')
      game.puff(p.hit.position, 12)
      ui.toast('地基已用湿沙压紧')
    } else if (state.tool === 'erase') {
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
      const wetDecor =
        state.tool === 'decor' &&
        !s.support &&
        game.beach.water[game.beach.index(s.x, s.z)] > game.beach.height(s.x, s.z)
      if (wetDecor || (s.type === 'boat' && p.water)) {
        game.ripple(s.x, s.z)
        sound.play('water')
      } else if (s.type === 'boat') {
        game.puff(obj.position, 8)
        sound.play('sand')
        ui.toast('小船已搁浅，挖条水道让它浮起来吧')
      } else {
        game.puff(obj.position, 25)
        sound.play('build')
        if (s.type === 'sluice') ui.toast('点按开关，上下拖动手轮调节开度')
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
    ui.marquee()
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
      ui.marquee()
      if (drag?.changed) game.load(drag.before)
      drag = null
      gesture = gestureState()
      gesture.anchor = game.anchorAt(gesture)
      return
    }
    const nav =
      e.button === 2 || e.ctrlKey
        ? 'orbit'
        : space || e.button === 1 || e.shiftKey || state.moving
          ? 'pan'
          : null
    if (nav) {
      const origin = position(e)
      drag = { mode: nav, origin, anchor: game.anchorAt(origin), moved: false }
      canvas.style.cursor = 'grabbing'
      return
    }
    if (state.tool === 'group' && !state.pasting) {
      drag = { mode: 'box', origin: position(e) }
      ui.marquee(drag.origin, drag.origin)
      return
    }
    const start = pick(e)
    if (start.sky) return
    if (start.water && state.time === 'glow') game.ripple(start.x, start.z, 1.1)
    if (state.tool === 'group') {
      drag = { mode: 'paste' }
      return
    }
    const star = start.hit?.userData.spec.treasure
    const target = start.hit?.userData.spec
    const interactive = canInteract(target)
    const mode = star ? 'star' : interactive ? 'interact' : painting() ? 'brush' : 'place'
    const now = performance.now()
    drag = {
      mode,
      start,
      last: start,
      point: start,
      before: game.snapshot(),
      next: now + 185,
      origin: position(e),
      aperture: target?.aperture ?? Number(!!target?.open),
    }
    if (mode === 'brush') {
      drag.waiting = true
      if (e.pointerType !== 'touch') firstTouch()
      game.showRing(start, radius(start))
    } else if (mode === 'place') showPreview(start)
  })
  function dragPoint(e) {
    if (spans.has(active()) && Math.hypot(e.clientX - drag.origin.x, e.clientY - drag.origin.y) < 5)
      return drag.start
    if (drag.mode === 'brush' || spans.has(active())) {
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
      game.moveAnchor(gesture.anchor, next, next.d / gesture.d, next.angle - gesture.angle, gesture)
      gesture = next
      return
    }
    if (!drag) return
    if (drag.mode === 'box') return ui.marquee(drag.origin, position(e))
    if (drag.mode === 'paste') return showPreview(pick(e))
    if (drag.mode === 'interact' && drag.start.hit.userData.spec.type === 'sluice') {
      const dy = drag.origin.y - e.clientY
      if (Math.abs(dy) >= 4 || drag.changed) {
        const level = game.adjust(drag.start.hit, drag.aperture + dy / Math.min(120, innerHeight * 0.24))
        drag.changed = true
        ui.toast('水闸开度 ' + Math.round(level * 100) + '%', 850)
      }
      return
    }
    if (drag.mode === 'orbit' || drag.mode === 'pan') {
      if (!drag.moved && Math.hypot(e.clientX - drag.origin.x, e.clientY - drag.origin.y) < 3) return
      drag.moved = true
      if (drag.mode === 'pan') game.moveAnchor(drag.anchor, position(e), 1, 0, prev)
      else {
        game.orbit(e.clientX - prev.x, e.clientY - prev.y)
        if (state.camera === 'top' && game.view.pitch < 1.47) {
          state.camera = 'normal'
          ui.clockControls()
        }
      }
      return
    }
    if (
      drag.mode === 'interact' &&
      spans.has(active()) &&
      ['waterwheel', 'gauge', 'pump', 'flume'].includes(drag.start.hit.userData.spec.type) &&
      Math.hypot(e.clientX - drag.origin.x, e.clientY - drag.origin.y) > 8
    )
      drag.mode = 'place'
    if (drag.mode === 'star' || drag.mode === 'interact') return
    const p = dragPoint(e)
    if (p.sky) {
      drag.offMap = true
      game.hidePreview()
      return
    }
    if (drag.offMap) {
      drag.offMap = false
      drag.last = p
    }
    drag.point = p
    if (drag.mode === 'brush') {
      if (!drag.waiting || Math.hypot(p.x - drag.start.x, p.z - drag.start.z) > 0.07)
        stroke(p, performance.now())
    }
    showPreview(p)
  })
  canvas.addEventListener('pointerup', (e) => {
    if (!pointers.delete(e.pointerId)) return
    if (!pointers.size) gesture = null
    if (!drag) return
    if (drag.mode === 'box') {
      ui.marquee()
      selection = game.boxed(drag.origin, position(e))
      state.count = selection.length
      ui.options()
      game.outline(selection)
      if (!selection.length) ui.toast('没有选中建筑，试着框住建筑底部')
    } else if (drag.mode === 'paste') {
      const p = pick(e)
      if (!p.sky) placeGroup(p)
    } else if (drag.mode === 'pan' || drag.mode === 'orbit') {
      if (!drag.moved) {
        const { x, y, z, sky } = game.anchorAt(drag.origin, true)
        if (!sky) {
          if (state.time === 'glow') game.ripple(x, z, 1.1)
          game.focus(x, z, y)
        }
      }
    } else if (drag.mode === 'star') collect(drag.start.hit)
    else if (drag.mode === 'interact') {
      if (drag.changed) {
        sound.play('water')
        remember(drag.before)
      } else interact(drag.start.hit)
    } else if (drag.mode === 'place') place(dragPoint(e))
    else if (drag.mode === 'brush') {
      const end = dragPoint(e)
      if (!end.sky && !drag.offMap) stroke(end, 0)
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
        game.zoom(
          Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : e.deltaMode === 1 ? 0.033 : 0.00155)),
          position(e),
        )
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
      if (!drag && state.tool === 'group') select('tower')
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
    if (k === 'p') pause()
    if (k === 'v') camera(state.camera === 'top' ? 'normal' : 'top')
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
    if (k === 'f') camera('origin')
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
    const busy = (state.speed > 1 && !state.frozen) || t < activeUntil || drag || gesture || keys.size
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
    if (drag?.mode === 'brush' && !drag.offMap) {
      if (drag.waiting && t >= drag.next - 95) firstTouch()
      if (t >= drag.next) stroke(drag.point, t)
    }
    game.tick(dt)
    if (movie.recording) {
      movie.tick(t)
      if (!movie.recording) {
        ui.clockControls()
        ui.toast(movie.frames.length ? '录制结束，点摄像机回看' : '此设备未能录制画面')
      }
    }
    ui.setTide(state.frozen ? '时间暂停' : game.tideStatus())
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
