import { Flow, waterStep } from './flow.js'
import { deltaScene, mouthZ, riverLift } from './estuary.js'
import { migrateEstuary } from './storage.js'
import { buildSluice } from './sluice.js'
import { createReef } from './reef.js'
import * as T from 'three'
import { Beach, tideAt, clamp, HALF, MAX_HEIGHT, MIN_HEIGHT } from './terrain.js'
import { fitView, centerView, LOOK_HEIGHT, offsetAt, anchorView, applyViewGesture, setCamera } from './view.js'
import { createCoast } from './coast.js'
import { createCastleKit, starterCastle } from './castle.js'
import { createBeachKit } from './beach.js'
import { mobileProfiles, pixelRatio, profiles, waterSteps } from './performance.js'

const { cos, sin, abs, max, min } = Math
const castleTypes = new Set(['tower', 'wall', 'keep', 'gate', 'flag'])
const V = T.Vector3

function startingProps(beach, starter) {
  const list = []
  const prop = (type, x, z, size = 1, rotation = 0, variant = 0, extra = {}) => {
    list.push({ type, x, z, size, rotation, variant, ...extra })
  }
  const coast = beach.coast
  if (coast === 3) return deltaScene(beach, starter)
  const palms = [
    [
      [-7.94, 2.62, 1, 0.22],
      [-8.94, 3.86, 0.73, 2.02],
      [8.52, 4.25, 0.95, 0.35],
      [-6.7, 9.05, 0.86, -0.9],
    ],
    [
      [-7.45, 2.13, 1, 0.27],
      [-6.4, 3.77, 0.7, 1.7],
      [7.1, 3.9, 1, 3.44],
      [5.93, 4.36, 0.7, 3.6],
    ],
    [
      [-8.7, 0.34, 1, 0],
      [-7.87, 1.2, 0.75, 2.4],
      [7.94, 2.77, 0.92, 2.6],
      [4.8, -4.6, 0.75, 2.1],
    ],
  ][coast]
  for (const [i, [x, z, size, angle]] of palms.entries()) {
    prop('palm', x, z, size, angle, i % 3)
    prop('grass', x + 0.68, z + 0.35, 1.1, i * 3.24, 1)
    prop('grass', x - 0.53, z + 0.2, 0.68, i * 0.98)
    prop('rock', x - 0.54, z - 0.26, 1.7, 1.7)
    prop('rock', x + 0.65, z - 0.74, 0.89, 0, 1)
  }
  if (coast === 0) {
    prop('umbrella', -4.74, 5.6, 0.91, -0.2)
    prop('crab', 2.83, 3.92, 1.08, -0.16)
    prop('grass', 5.38, -1.24, 1.26, 2.2, 1)
    prop('rock', 5.9, -1.46, 1.92, 0.73)
    prop('rock', 5.14, -1.64, 1.16, 0.4, 1)
    prop('grass', 5.94, -0.85, 0.72, 2.4)
    prop('rock', -5.45, -2.18, 1.51, 1.3, 1)
    prop('grass', -5.13, -1.75, 0.89, 2.2, 2)
    prop('wood', -5.14, 0.36, 0.89, 0.48)
    prop('shell', -1.86, 3.69, 1.18, 0.93)
    prop('shell', 4.63, 0.58, 0.89, -0.32, 1)
    prop('shell', 5.67, 3.52, 1.01, 1.24, 2)
    prop('pebbles', 1.3, 3.22, 0.8, 0.77)
    prop('pebbles', -1.75, 4.15, 0.47, -0.3)
    prop('pebbles', -4.85, 2.35, 1.2, 0.8)
    prop('pebbles', 4.8, 1.43, 1.2, -0.52)
  } else {
    prop('crab', -2, 3.16, 1, 0.31)
    prop('umbrella', -5.51, -0.07, 1, -0.2, coast)
  }
  let seed = 1542 + coast
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296
  for (let i = 0; i < 76; i++) {
    const x = rand() * 21 - 10.5,
      z = rand() * 17 - 6
    const y = beach.height(x, z)
    if (y < 0.012 || (abs(x) < 4.3 && abs(z) < 3.8)) continue
    const type = ['pebbles', 'pebbles', 'shell', 'pebbles', 'rock', 'pebbles', 'grass'][i % 7]
    if (abs(x) < 7.2 && z < 6.2 && type === 'grass') continue
    prop(type, x, z, 0.39 + rand() * 0.64, rand() * 6.28, i % 3)
  }
  const stars = [
    [
      [-4.7, -1],
      [0.47, 4.13],
      [6.94, 1.06],
      [-6.34, 7.67],
      [2.1, -3.68],
    ],
    [
      [-4.76, -0.38],
      [0.47, 4.13],
      [6.42, 2.28],
      [-3.68, -4.3],
      [2.1, 7.5],
    ],
    [
      [-4.7, -1],
      [-2.45, 4.13],
      [6.94, 1.06],
      [-6.34, 6.03],
      [4.41, -3.66],
    ],
  ][coast]
  stars.forEach(([x, z], i) => prop('star', x, z, 1.16, i * 0.6, 0, { treasure: true }))
  if (starter && !coast) list.push(...starterCastle)
  return list
}

export function createScene(canvas, profile = profiles[2], onResize = () => {}, xhs = false) {
  const limits = () => (xhs ? mobileProfiles[profiles.indexOf(profile)] : profile)
  const renderer = new T.WebGLRenderer({ canvas, antialias: true })
  renderer.setClearColor(0x2096c1)
  if (xhs) {
    renderer.debug.onShaderError = () => {
      throw new Error('无法编译 WebGL 着色器')
    }
  }
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(34, 1, 0.08, 1200)
  // Layer 1 contains submerged foundations, excluded from reflections.
  camera.layers.enable(1)
  const beach = new Beach()
  const coast = createCoast(scene, beach, xhs)
  const ocean = coast.ocean
  if (xhs) ocean.setReflections(limits().reflections)
  const flow = new Flow(beach)
  const overlays = new T.Scene()
  const reef = createReef(scene, beach, xhs)
  const props = createBeachKit(xhs)
  const kit = createCastleKit(coast.sand, xhs)
  const hemi = new T.HemisphereLight(0xe4efff, 0xfec4a7, 1.72)
  const light = new T.DirectionalLight(0xfff2dc, 2.14)
  function configureShadows() {
    const { shadow } = limits()
    light.castShadow = renderer.shadowMap.enabled = !!shadow
    light.shadow.map?.dispose()
    light.shadow.map = null
    if (shadow) light.shadow.mapSize.set(shadow, shadow)
    renderer.shadowMap.needsUpdate = true
  }
  configureShadows()
  Object.assign(light.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 47 })
  light.shadow.radius = 2.3
  light.shadow.normalBias = 0.016
  light.shadow.bias = -0.00018
  scene.add(hemi, light, light.target)
  const lightDirection = new V()
  function frameSun(x, z, size) {
    light.target.position.set(x, 0, z)
    light.position
      .copy(lightDirection)
      .normalize()
      .multiplyScalar(2 * size + 16)
      .add(light.target.position)
    Object.assign(light.shadow.camera, {
      left: -size,
      right: size,
      top: size,
      bottom: -size,
      far: 4 * size + 32,
    })
    light.shadow.camera.updateProjectionMatrix()
    renderer.shadowMap.needsUpdate = true
  }
  function sunlight(dusk) {
    if (beach.coast === 3) lightDirection.set(dusk ? -8 : 5, dusk ? 7 : 16, dusk ? 10 : 12)
    else lightDirection.set(-11, dusk ? 7 : 16, dusk ? -5 : 6)
    frameSun(light.target.position.x, light.target.position.z, light.shadow.camera.right)
    light.color.set(dusk ? 0xffb978 : 0xfff2dc)
    light.intensity = dusk ? 2.74 : 2.14
    hemi.color.set(dusk ? 0xffc2cc : 0xe4efff)
    hemi.groundColor.set(dusk ? 0xf4b3ac : 0xfec4a7)
    hemi.intensity = dusk ? 1.37 : 1.72
    coast.uniforms.sunset.value = dusk ? 1 : 0
    renderer.shadowMap.needsUpdate = true
  }
  function sandTone(i) {
    coast.ground.material.color.set([0xffdda0, 0xfff1d7, 0xffc49c][i])
    coast.sand.color.set([0xf3c887, 0xf3debf, 0xf2a47b][i])
    ocean.invalidate()
  }
  sunlight(false)

  const defaultCamera = { yaw: 0.385, pitch: 0.69, x: 0, y: LOOK_HEIGHT, z: 0, zoom: 1 }
  const view = { ...defaultCamera }
  let lens,
    homeView = true,
    revision = 0,
    regionChanged = false
  function homePosition() {
    if (beach.coast !== 3) return defaultCamera
    return canvas.clientWidth < canvas.clientHeight * 0.88
      ? { yaw: 0.545, pitch: 0.85, x: -0.35, y: LOOK_HEIGHT, z: 0.84, zoom: 0.8 }
      : { yaw: 1.4, pitch: 0.83, x: -0.42, y: LOOK_HEIGHT, z: 1.25, zoom: 0.77 }
  }
  function updateCamera(anchor, pixel) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    lens = fitView(view, w / h)
    if (anchor) anchorView(view, lens, anchor, (2 * pixel.x) / w - 1, 1 - (2 * pixel.y) / h)
    setCamera(camera, view, lens)
    const { left, right, top, bottom } = lens
    frameSun(
      view.x + (left + right) * 0.5,
      view.z + (top + bottom) * 0.5,
      max(14, 0.5 * Math.hypot(right - left, bottom - top)),
    )
    if (coast.frame(view, lens, limits().segments)) regionChanged = true
    ocean.invalidate()
    revision++
  }
  let renderWidth = 0,
    renderHeight = 0
  function resize() {
    const width = canvas.clientWidth,
      height = canvas.clientHeight
    if (!width || !height) return
    const ratio = pixelRatio(limits(), width, height, window.devicePixelRatio || 1)
    if (renderWidth === width && renderHeight === height && renderer.getPixelRatio() === ratio) return
    renderWidth = width
    renderHeight = height
    if (homeView) Object.assign(view, homePosition())
    renderer.setDrawingBufferSize(width, height, ratio)
    updateCamera()
    onResize()
  }
  resize()
  // WebKit sometimes commits the final CSS size after the window resize event.
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(canvas)
  window.addEventListener('resize', resize)
  function setProfile(next) {
    if (profile === next) return
    profile = next
    configureShadows()
    if (xhs) ocean.setReflections(limits().reflections)
    // The mesh detail may change even when two tiers use the same DPR.
    renderWidth = 0
    resize()
  }
  function restoreContext() {
    // Three recreates the GL state first. Refill application-owned resources,
    // including the cached water reflection, before accepting new input.
    configureShadows()
    ocean.invalidate()
    renderWidth = 0
    resize()
    regionChanged = true
    tick(0)
  }
  function resetView(saved) {
    homeView = !saved || !['yaw', 'pitch', 'x', 'y', 'z', 'zoom'].every((k) => Number.isFinite(saved[k]))
    Object.assign(view, homeView ? homePosition() : saved)
    updateCamera()
  }
  const viewState = () => (homeView ? null : { ...view })
  const viewCorners = () =>
    [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ].map(([i, j]) => {
      const d = offsetAt(lens, i, j, view.y)
      return { x: view.x + d.x, z: view.z + d.z }
    })
  function anchorAt(pixel, objects = false) {
    const p = pick(pixel.x, pixel.y, objects ? 'objects' : 'ground')
    if (p.point && p.point.y >= (p.water?.y ?? p.y)) return p.point
    return p.water || p
  }
  function focus(x, z, y, fromChart = false) {
    homeView = false
    view.x = x
    view.z = z
    view.y = clamp(y ?? max(beach.height(x, z), beach.water[beach.index(x, z)]), MIN_HEIGHT, MAX_HEIGHT)
    if (fromChart) {
      // A map jump leaves enough detail to start building immediately.
      view.pitch = max(view.pitch, 0.8)
      view.zoom = clamp(view.zoom, 0.78, 1.6)
    }
    centerView(view, x, z, canvas.clientWidth / canvas.clientHeight)
    updateCamera()
  }
  function orbit(dx, dy) {
    homeView = false
    view.yaw -= dx * 0.007
    view.pitch += dy * 0.006
    updateCamera()
  }
  function moveAnchor(anchor, pixel, scale = 1, turn = 0) {
    homeView = false
    applyViewGesture(view, scale, turn)
    updateCamera(anchor, pixel)
  }
  function zoom(factor, pixel) {
    if (pixel) moveAnchor(anchorAt(pixel, true), pixel, factor)
    else {
      homeView = false
      view.zoom *= factor
      updateCamera()
    }
  }
  function walk(horizontal, vertical, dt) {
    const step = (dt * lens.height * 0.82) / Math.hypot(horizontal, vertical)
    view.x += step * (horizontal * lens.cy + vertical * lens.sy)
    view.z += step * (-horizontal * lens.sy + vertical * lens.cy)
    homeView = false
    updateCamera()
  }

  const objects = new T.Group()
  let contactsDirty = true,
    instanceRevision = -1
  scene.add(objects)
  const items = () => objects.children.map((o) => o.userData.spec)
  // A water placement owns its footing. It comes away with the object
  // without overwriting the seabed, and gates retain an open central span.
  function build(s) {
    const obj =
      s.type === 'sluice' ? buildSluice(s, xhs) : castleTypes.has(s.type) ? kit.build(s) : props.build(s)
    if (s.deck == null || s.type === 'bridge' || s.type === 'sluice') return obj
    const size = s.size || 1
    const depth = (MAX_HEIGHT - MIN_HEIGHT + 0.4) / size
    function foot(geometry, x = 0) {
      const color = new Float32Array(geometry.attributes.position.count * 3).fill(1)
      geometry.setAttribute('color', new T.BufferAttribute(color, 3))
      const m = new T.Mesh(geometry, coast.sand)
      m.position.set(x, -depth / 2 - 0.002, 0)
      m.receiveShadow = true
      m.layers.set(1)
      m.userData.foot = true
      obj.add(m)
    }
    if (s.type === 'wall') foot(new T.BoxGeometry(s.length / size + 0.04, depth, 0.9))
    else if (s.type === 'gate') {
      for (const side of [-1, 1]) foot(new T.BoxGeometry(0.62, depth, 0.96), 0.79 * side)
    } else {
      const radius =
        { tower: 0.94, keep: 1.58, palm: 0.74, umbrella: 0.77, rock: 0.65, grass: 0.5 }[s.type] || 0.45
      foot(new T.CylinderGeometry(radius, radius + depth * 0.21, depth, 16))
    }
    return obj
  }
  function release(o, type) {
    if (type === 'sluice')
      o.traverse((c) => {
        if (c.isMesh && c.material !== previewMat) c.material.dispose()
      })
    if (castleTypes.has(type) || type === 'sluice') kit.release(o)
    else for (const child of o.children) if (child.userData.foot) child.geometry.dispose()
  }
  function align(obj, s) {
    const h = beach.foundation(s)
    const base = s.support ? Math.max(h, beach.foundation(s.support) + s.lift) : h
    obj.position.set(s.x, base, s.z)
    obj.rotation.y = s.rotation || 0
    if (s.type === 'boat')
      obj.traverse((c) => {
        if (c.isMesh) c.castShadow = false
      })
    if (s.type === 'boat') obj.position.y = max(h, beach.water[beach.index(s.x, s.z)]) + 0.024
    if (s.type === 'chest' && !s.variant) obj.position.y = max(h - 0.85, min(s.buried, h))
    if (s.type === 'sluice') obj.scale.y = 0.78
    if (s.deck == null && !s.support && ['star', 'shell', 'wood', 'pebbles'].includes(s.type)) {
      const slopeX = (beach.height(s.x + 0.1, s.z) - beach.height(s.x - 0.1, s.z)) * 5
      const slopeZ = (beach.height(s.x, s.z + 0.1) - beach.height(s.x, s.z - 0.1)) * 5
      obj.quaternion.setFromUnitVectors(new V(0, 1, 0), new V(-slopeX, 1, -slopeZ).normalize())
      obj.rotateY(s.rotation)
    }
  }
  function add(s) {
    const o = build(s)
    o.userData.spec = s
    align(o, s)
    objects.add(o)
    contactsDirty = true
    return o
  }
  function remove(o) {
    objects.remove(o)
    contactsDirty = true
    const removed = o.userData.spec
    if (castleTypes.has(removed.type)) {
      for (const child of objects.children) {
        const { support, lift, ...rest } = child.userData.spec
        if (
          !support ||
          support.type !== removed.type ||
          support.x !== removed.x ||
          support.z !== removed.z ||
          support.rotation !== removed.rotation
        )
          continue
        child.userData.spec = rest
        align(child, rest)
      }
    }
    release(o, removed.type)
  }
  function refresh(initialize = false) {
    const specs = items()
    objects.updateMatrixWorld(true)
    instanceRevision = -1
    beach.setStructures(specs)
    const level = tideAt(tideTime) * (0.56 + 0.44 * settings.swell)
    if (initialize) {
      flow.reset(level, settings.source)
      particles.length = 0
      reef.reset()
      elapsed = 0
      pendingErosion = false
      dirty = false
      surgeTime = -1
      sunlight(!!coast.uniforms.sunset.value)
    } else flow.step(0, level, settings.source)
    ocean.update(flow)
    ocean.invalidate()
    coast.uniforms.sea.value = level
    // Contact marks depend on object footprints, not the height of the sand.
    if (initialize || contactsDirty) {
      coast.updateContacts(specs.filter((s) => s.type !== 'chest' || s.variant))
      contactsDirty = false
    }
    renderer.shadowMap.needsUpdate = true
  }
  function releaseObjects() {
    for (const o of objects.children) release(o, o.userData.spec.type)
    objects.clear()
  }
  function load(saved) {
    const data = migrateEstuary(saved, riverLift)
    releaseObjects()
    tideTime = data.tideTime || 0
    beach.decode(data)
    coast.updateTerrain()
    for (const spec of data.items) add(spec)
    if (!data.hunt) hideTreasure()
    refresh(true)
  }
  function reset(coastId = 0, starter = false) {
    releaseObjects()
    tideTime = 0
    beach.reset(coastId)
    coast.updateTerrain()
    startingProps(beach, starter).forEach(add)
    hideTreasure()
    refresh(true)
    resetView()
  }

  function hideTreasure() {
    const [x, z] = [
      [-3.44, 4.18],
      [-2.2, 2.84],
      [-4.3, 2.18],
      [3.37, 8.38],
    ][beach.coast]
    add({
      type: 'chest',
      x,
      z,
      rotation: beach.coast === 3 ? 1.11 : 0.31,
      size: 1.12,
      variant: 0,
      buried: beach.height(x, z) - 0.68,
    })
  }
  function toggle(o) {
    const s = o.userData.spec
    o.userData.spec = { ...s, open: !s.open }
    o.userData.setOpen(!s.open)
    ocean.ripple(s.x, s.z, 1.4)
  }
  const raycaster = new T.Raycaster()
  raycaster.layers.enable(1)
  function pick(cx, cy, mode = 'ground', plane) {
    // Pointer capture may send the drag outside the canvas. Continue at
    // the closest screen edge instead of painting invisible terrain.
    const nx = 2 * clamp(cx / canvas.clientWidth, 0, 1) - 1
    const ny = 1 - 2 * clamp(cy / canvas.clientHeight, 0, 1)
    raycaster.setFromCamera({ x: nx, y: ny }, camera)
    const ray = raycaster.ray
    const atY = (y) => max(0, (y - ray.origin.y) / ray.direction.y)
    if (plane != null) {
      const { x, z } = ray.at(atY(plane), new V())
      const y = beach.height(x, z),
        level = beach.water[beach.index(x, z)]
      return { x, z, y, water: level > y ? new V(x, level, z) : null }
    }
    // Find the first sand or water surface under the pointer. A deep bed
    // can project several metres behind the visible patch of sea.
    const probe = new V()
    let t = atY(MAX_HEIGHT + 0.1),
      end = atY(MIN_HEIGHT - 0.1)
    for (; t < end; t += 0.08) {
      ray.at(t, probe)
      if (probe.y < beach.height(probe.x, probe.z)) break
    }
    for (let step = 0.04; step > 0.0005; step *= 0.5) {
      ray.at(t - step, probe)
      if (probe.y < beach.height(probe.x, probe.z)) t -= step
    }
    ray.at(t, probe)
    const p = { x: probe.x, z: probe.z, y: probe.y }
    const surface = new V()
    for (let d = atY(MAX_HEIGHT + 1); d < t; d += 0.055) {
      ray.at(d, surface)
      const level = beach.water[beach.index(surface.x, surface.z)]
      if (level < surface.y) continue
      // Never extrapolate back across a discontinuity in the water field.
      ray.at(max(d - 0.055, atY(level)), surface)
      if (beach.height(surface.x, surface.z) >= level) continue
      p.x = surface.x
      p.z = surface.z
      p.y = beach.height(p.x, p.z)
      p.water = surface
      break
    }
    if (mode !== 'ground') {
      raycaster.far = t + 0.06
      const hit = raycaster.intersectObjects(objects.children, true)[0]
      if (hit) {
        let root = hit.object
        while (root.parent !== objects) root = root.parent
        p.hit = root
        p.point = hit.point
      }
    }
    return p
  }

  let ghost = null,
    prevKey = ''
  const previewMat = new T.MeshBasicMaterial({
    color: 0xfaffea,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  })
  const ring = new T.Mesh(
    new T.RingGeometry(0.95, 1, 100, 3),
    new T.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      depthTest: false,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  )
  const ringPos = ring.geometry.attributes.position
  const coords = ringPos.array.slice()
  ring.renderOrder = 100
  overlays.add(ring)
  ring.visible = false
  function hidePreview() {
    if (ghost) ghost.visible = false
    ring.visible = false
  }
  function showRing(p, r, danger = false) {
    hidePreview()
    ring.visible = true
    ring.material.color.set(danger ? 0xff745c : 0xffffff)
    for (let i = 0; i < ringPos.count; i++) {
      const x = p.x + coords[i * 3] * r,
        z = p.z + coords[i * 3 + 1] * r
      ringPos.setXYZ(i, x, max(beach.height(x, z), beach.water[beach.index(x, z)]) + 0.047, z)
    }
    ringPos.needsUpdate = true
    ring.frustumCulled = false
  }
  function preview(s, blocked = false) {
    hidePreview()
    const key = [
      s.type,
      s.variant,
      s.size,
      s.length?.toFixed(s.type === 'sluice' ? 1 : 2),
      s.open,
      s.deck != null,
    ].join(',')
    if (!ghost || key !== prevKey) {
      if (ghost) {
        overlays.remove(ghost)
        release(ghost, ghost.userData.type)
      }
      ghost = build(s)
      ghost.userData.type = s.type
      ghost.traverse((child) => {
        if (child.isMesh) {
          if (s.type === 'sluice') child.material.dispose()
          child.material = previewMat
          child.castShadow = child.receiveShadow = false
        }
      })
      prevKey = key
      overlays.add(ghost)
    }
    ghost.visible = true
    previewMat.color.set(blocked ? 0xff7364 : 0xfaffea)
    align(ghost, s)
  }

  const dust = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshBasicMaterial(), 120)
  dust.frustumCulled = false
  dust.count = 0
  scene.add(dust)
  const particles = [],
    dummy = new T.Object3D()
  // Share the sand particles' draw call. Only strong advancing crests in
  // the visible patch kick up drops, leaving most slots for brush feedback.
  const sprayColor = new T.Color(0xf3ffff)
  function spray(x, y, z, vx, vz) {
    if (particles.length >= 40 || Math.random() > 0.26) return
    const speed = (1.45 + Math.random()) / Math.hypot(vx, vz)
    const vy = 1.1 + Math.random() * 0.95
    particles.push({
      x, y, z,
      a: vx * speed + Math.random() - 0.5,
      b: vz * speed + Math.random() - 0.5,
      vy,
      c: sprayColor,
      age: 0,
      life: vy / 5,
      size: 0.019 + Math.random() * 0.024,
    })
  }
  function puff(p, count = 12, gold = false) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * 6.28,
        speed = 0.42 + Math.random() * 1.5
      const a = cos(angle) * speed,
        b = sin(angle) * speed
      particles.push({
        x: p.x + a * 0.1,
        y: p.y + 0.055,
        z: p.z + b * 0.1,
        a,
        b,
        vy: 1 + Math.random() * (gold ? 4 : 1.9),
        c: new T.Color((gold ? [0xff7752, 0xffb036, 0xffffd4] : [0xffefc7, 0xf1c181, 0xe2a86c])[i % 3]),
        age: 0,
        life: gold ? 0.78 : 0.42,
        size: (gold ? 0.055 : 0.035) * (0.45 + Math.random()),
      })
    }
    if (particles.length > 120) particles.splice(0, particles.length - 120)
  }
  function updateDust(dt) {
    dust.count = 0
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]
      const t = (p.age += dt)
      if (t >= p.life) {
        particles.splice(i, 1)
        continue
      }
      dummy.position.set(p.x + t * p.a, p.y + p.vy * t - 5 * t * t, p.z + t * p.b)
      dummy.scale.setScalar(p.size * (1 - t / p.life))
      dummy.updateMatrix()
      dust.setMatrixAt(dust.count, dummy.matrix)
      dust.setColorAt(dust.count++, p.c)
    }
    if (dust.count) {
      dust.instanceMatrix.needsUpdate = true
      dust.instanceColor.needsUpdate = true
    }
  }
  // Boats ride the same velocity field as the ripples. They are allowed to
  // ground as water drains, then float off again when the water returns.
  function advanceBoat(o, s, dt) {
    const k = beach.index(s.x, s.z),
      depth = flow.depth[k]
    let x = s.x,
      z = s.z,
      rotation = s.rotation
    if (depth > 0.072 && !s.moored) {
      let vx = flow.vx[k],
        vz = flow.vz[k]
      const speed = Math.hypot(vx, vz)
      if (speed > 0.045) {
        const turn = Math.atan2(vx, vz) - s.rotation
        rotation += Math.atan2(sin(turn), cos(turn)) * min(1, dt * 4)
        const river = beach.coast === 3 && z > mouthZ
        const scale = dt * (river ? min(2, 1.65 / speed) : min(1, 0.96 / speed))
        const nx = x + vx * scale,
          nz = z + vz * scale
        if (
          abs(nx) < HALF - 0.5 &&
          abs(nz) < HALF - 0.5 &&
          flow.depth[beach.index(nx, nz)] > 0.05 &&
          !beach.barrier[beach.index(nx + sin(rotation) * 0.36, nz + cos(rotation) * 0.36)]
        ) {
          x = nx
          z = nz
        }
        if (speed > 0.2 && clock > (o.userData.wakeAt || 0)) {
          o.userData.wakeAt = clock + 0.62
          ocean.ripple(x - sin(rotation) * 0.32, z - cos(rotation) * 0.32, 0.28)
        }
        o.userData.spec = { ...s, x, z, rotation }
      }
    }
    const y = max(beach.height(x, z), beach.water[beach.index(x, z)]) + 0.026
    const bob = depth > 0.03 ? 0.012 * sin(clock * 3.2) : 0
    o.position.set(x, o.position.y + (y + bob - o.position.y) * min(1, dt * 9), z)
    o.rotation.y = rotation
  }

  // Flashing four-point glints mark a dig site without exposing the chest.
  const sparkles = new T.Group()
  const sparkleMat = new T.MeshBasicMaterial({ color: 0xfff9b4, side: T.DoubleSide, transparent: true })
  const sparkleGeometry = new T.BufferGeometry()
  sparkleGeometry.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [
        0, 0.21, 0, 0.028, 0.03, 0, 0.14, 0, 0, 0.028, -0.03, 0, 0, -0.21, 0, -0.028, -0.03, 0, -0.14, 0, 0,
        -0.028, 0.03, 0, 0, 0, 0,
      ],
      3,
    ),
  )
  const glintIndices = []
  for (let i = 0; i < 8; i++) glintIndices.push(8, i, (i + 1) % 8)
  sparkleGeometry.setIndex(glintIndices)
  for (let i = 0; i < 3; i++) sparkles.add(new T.Mesh(sparkleGeometry, sparkleMat))
  scene.add(sparkles)
  function glint(o, s) {
    sparkles.visible = true
    sparkles.position.set(s.x, max(beach.height(s.x, s.z), o.position.y + 0.47) + 0.15, s.z)
    sparkles.quaternion.copy(camera.quaternion)
    sparkles.children.forEach((m, i) => {
      m.position.set(0.21 * sin(i * 2.3), 0.13 * cos(i * 2.3) + 0.06 * sin(clock * 3 + i), 0)
      m.scale.setScalar((i ? 0.72 : 1.16) * (0.15 + 0.85 * (0.5 + 0.5 * sin(clock * 4 - i * 1.82)) ** 2))
    })
  }

  let clock = 0,
    surgeTime = -1,
    tideTime = 0,
    elapsed = 0,
    pendingErosion = false,
    terrainAt = 0,
    dirty = false
  const settings = { tide: true, erode: true, source: 1, swell: 1 }
  function tick(dt) {
    clock += dt
    if (settings.tide) tideTime += dt
    if (surgeTime >= 0) {
      surgeTime += dt
      if (surgeTime > 6) surgeTime = -1
    }
    elapsed += dt
    const steps = max(dirty ? 1 : 0, waterSteps(elapsed))
    if (dirty) beach.setStructures(items())
    for (let i = 0; i < steps; i++) {
      // Carry fractional time across frames, including Safari's rounded
      // timestamps. A brush can request a partial step for immediate feedback.
      const step = dirty ? clamp(elapsed, 0, waterStep) : waterStep
      elapsed -= step
      const surge = surgeTime - elapsed
      const pulse = surge >= 0 ? 0.36 * sin((Math.PI * surge) / 6) ** 2 : 0
      const level =
        tideAt(settings.tide ? tideTime - elapsed : tideTime) * (0.56 + 0.44 * settings.swell) + pulse
      coast.uniforms.sea.value = level
      flow.step(step, level, settings.source)
      if (beach.weather(step, flow, settings.erode, !!coast.uniforms.sunset.value)) pendingErosion = true
    }
    elapsed = min(waterStep, elapsed)
    // Slow, sub-pixel erosion can share a mesh and shadow rebuild. Keep
    // sculpting, new camera regions and snapshots immediate.
    if (dirty || regionChanged || (pendingErosion && (clock - terrainAt >= 0.16 || !dt))) {
      coast.updateTerrain()
      if (dirty || pendingErosion) {
        objects.children.forEach((o) => align(o, o.userData.spec))
        if (xhs) objects.updateMatrixWorld(true)
        instanceRevision = -1
      }
      pendingErosion = false
      terrainAt = clock
      renderer.shadowMap.needsUpdate = true
    }
    const saver = xhs && profile === profiles[0]
    if (xhs && instanceRevision !== revision) {
      props.syncInstances(scene, objects, limits().reflections ? null : camera, saver)
      instanceRevision = revision
    }
    if (steps || regionChanged) ocean.update(flow, steps && dt > 0 ? spray : null)
    dirty = regionChanged = false
    ocean.uniforms.swell.value = settings.swell + (surgeTime >= 0 ? 0.44 : 0)
    ocean.uniforms.rush.value = surgeTime >= 0 ? min(1, 6 - surgeTime) : 0
    coast.uniforms.clock.value = clock
    props.update(clock)
    kit.update(clock)
    reef.tick(clock, saver)
    sparkles.visible = false
    for (const o of objects.children) {
      const s = o.userData.spec
      if (s.type === 'boat') advanceBoat(o, s, dt)
      else if (s.type === 'sluice' && o.userData.tick(dt)) renderer.shadowMap.needsUpdate = true
      else if (s.type === 'chest' && !s.variant) glint(o, s)
    }
    updateDust(dt)
    ocean.render(renderer, scene, camera, overlays)
  }
  function photo() {
    hidePreview()
    // On mobile avoid a full-resolution reallocation or re-enabling costly
    // effects in the middle of saving an image.
    if (xhs) {
      tick(0)
      return canvas.toDataURL('image/png')
    }
    // Take one full-resolution shot without raising the cost of normal play.
    const previous = profile
    try {
      setProfile(profiles[2])
      tick(0)
      return canvas.toDataURL('image/png')
    } finally {
      setProfile(previous)
      if (previous !== profiles[2]) tick(0)
    }
  }
  const snapshot = () => {
    const data = { ...beach.encode(flow), items: items(), tideTime, hunt: true }
    if (beach.coast === 3) data.raisedEstuary = true
    return data
  }
  const sculpt = (mode, x, z, r, force, ...args) => {
    if (mode === 'pour') flow.pour(x, z, r, 0.52 * force)
    else beach.sculpt(mode, x, z, r, force, ...args)
    dirty = true
  }
  function wave() {
    surgeTime = 0
    flow.wave()
  }
  const tideStatus = () =>
    surgeTime >= 0 ? '涌浪中' : settings.tide ? (cos(tideTime * 0.088) > 0 ? '涨潮中' : '退潮中') : '潮汐暂停'
  return {
    beach,
    toggle,
    wave,
    ripple: ocean.ripple,
    add,
    remove,
    items,
    reset,
    load,
    pick,
    showRing,
    hidePreview,
    preview,
    refresh,
    puff,
    sunlight,
    sandTone,
    settings,
    setProfile,
    restoreContext,
    photo,
    tick,
    orbit,
    anchorAt,
    moveAnchor,
    focus,
    walk,
    viewState,
    viewCorners,
    get viewRevision() {
      return revision
    },
    zoom,
    resetView,
    snapshot,
    sculpt,
    tideStatus,
    view,
  }
}
