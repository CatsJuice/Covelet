import { createOcean } from './water.js'
import * as T from 'three'
import { N, SPAN, HALF, STEP, CORE, OUTER_STEP, SHELF, FAR_STEP, AXIS, width, grid } from './grid.js'

function randomTexture() {
  const size = 256,
    bytes = new Uint8Array(size * size * 4)
  let seed = 31
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const noise = Array.from({ length: 64 * 64 }, rand)
  const at = (i, j) => noise[(i & 63) + (j & 63) * 64]
  const cells = 6
  for (let z = 0; z < size; z++)
    for (let x = 0; x < size; x++) {
      const i = (x + z * size) * 4
      bytes[i] = rand() * 255
      bytes[i + 1] = rand() * 255
      // Tileable cellular edges, warped and blended twice by the ocean shader.
      const u = (x / size) * cells,
        v = (z / size) * cells
      let first = 5,
        second = 5
      for (let a = Math.floor(u) - 1; a <= Math.floor(u) + 1; a++)
        for (let b = Math.floor(v) - 1; b <= Math.floor(v) + 1; b++) {
          const cx = (a + cells) % cells,
            cz = (b + cells) % cells
          const dx = u - a - 0.12 - 0.76 * at(cx, cz),
            dz = v - b - 0.12 - 0.76 * at(cx + 10, cz)
          const d = Math.sqrt(dx * dx + dz * dz)
          if (d < first) {
            second = first
            first = d
          } else if (d < second) second = d
        }
      bytes[i + 2] = 255 * Math.exp(-6.4 * (second - first))
      bytes[i + 3] = rand() * 255
    }
  const tex = new T.DataTexture(bytes, size, size)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.generateMipmaps = true
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.needsUpdate = true
  return tex
}

const shared = /*glsl*/ `
uniform sampler2D field;
uniform sampler2D noiseMap;
uniform float sea;
uniform float clock;
varying vec3 wPos;
vec2 fieldUv(vec2 p){
  vec2 center=clamp(p,vec2(-${CORE}.),vec2(${CORE}.));
  vec2 shelf=clamp(p,vec2(-${SHELF}.),vec2(${SHELF}.));
  return (center/${STEP}+(shelf-center)/${OUTER_STEP}+(p-shelf)/${FAR_STEP})/${N}. + .5;
}
float noise2d(vec2 p){
  vec2 f = fract(p);
  return textureLod(noiseMap, (floor(p)+f*f*(3.-2.*f)+.5)/256., 0.).r;
}
float waves(vec2 p,float t) {
  return .021*sin(.95*p.x-2.55*p.y+sin(p.x*1.56+p.y)+t*1.63) +
         .012*cos(2.4*p.x+.98*p.y+t*1.25) + .01*sin(4.*p.y-t*2.31);
}
`

export function createCoast(scene, beach) {
  const field = new T.DataTexture(new Uint16Array(N * N * 4), N, N, T.RGBAFormat, T.HalfFloatType)
  field.minFilter = field.magFilter = T.LinearFilter
  const shadowCanvas = document.createElement('canvas')
  const shadowSize = 1536,
    density = shadowSize / SPAN
  shadowCanvas.width = shadowCanvas.height = shadowSize
  const ao = new T.CanvasTexture(shadowCanvas)
  ao.flipY = false
  const uniforms = {
    field: { value: field },
    contact: { value: ao },
    noiseMap: { value: randomTexture() },
    clock: { value: 0 },
    sea: { value: 0 },
    sunset: { value: 0 },
  }

  function grainMaterial(ground) {
    const mat = new T.MeshStandardMaterial({
      color: ground ? 0xffdda0 : 0xf3c887,
      roughness: 1,
      vertexColors: !ground,
    })
    mat.customProgramCacheKey = () => (ground ? 'beach' : 'build')
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader =
        'varying vec3 wPos;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\n wPos=(modelMatrix*vec4(transformed,1.)).xyz;',
        )
      shader.fragmentShader =
        shared +
        'uniform sampler2D contact;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          /*glsl*/ `
          #include <color_fragment>
          vec2 pt = wPos.xz+vec2(.71,-.87)*wPos.y;
          vec4 micro=texture2D(noiseMap,pt*.43, -.65);
          vec4 speck=texture2D(noiseMap,pt*.158, -.45);
          float fleck = smoothstep(.77,.94,speck.x);
          float grain = .26*(micro.r-.5)+.13*(micro.g-.5)+.082*(speck.a-.5) + .06*(noise2d(pt*2.)-.5);
          diffuseColor.rgb*=1.+grain-fleck*.235 + .185*smoothstep(.79,.94,speck.g);
          ${
            ground
              ? `
            vec4 f = texture2D(field,fieldUv(wPos.xz));
            float darkness = texture2D(contact,wPos.xz/${SPAN}.+.5).r;
            float lip = wPos.y-sea-.07*(noise2d(pt*1.25)-.5);
            float damp = min(1.,max(f.g*.85, (1.-smoothstep(.02,.225,lip))*.75));
            float stripe = .5+.5*cos(lip*46. + .5*noise2d(pt*3.));
            diffuseColor.rgb*=mix(vec3(1.),vec3(.75,.65,.53)+.049*stripe,damp);
            diffuseColor.rgb*=mix(vec3(.33,.205,.14), vec3(1.),darkness);
            float ripple = sin(pt.y*24.+pt.x*5.+noise2d(pt*.96)*4.);
            diffuseColor.rgb *= 1.+ .039*ripple*noise2d(pt*.63);
          `
              : `
            diffuseColor.rgb*=1.+.08*(noise2d(pt*5.)-.5);
          `
          }
        `,
        )
    }
    return mat
  }
  const sand = grainMaterial(false)
  const geometry = new T.PlaneGeometry(SPAN, SPAN, N - 1, N - 1).rotateX(-Math.PI / 2)
  const { position, normal } = geometry.attributes
  position.setUsage(T.DynamicDrawUsage)
  normal.setUsage(T.DynamicDrawUsage)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) position.setXYZ(j * N + i, AXIS[i], 0, AXIS[j])
  // Keep the whole simulation running, but draw only rows and columns
  // around the current camera. Reuse the index buffer for both render passes.
  const allIndices = geometry.index.array.slice()
  geometry.index.setUsage(T.DynamicDrawUsage)
  // Positions, normals and water texture samples outside the camera bounds
  // can wait until the view moves. Simulation and saves still cover the world.
  const region = { x0: 0, x1: N - 1, z0: 0, z1: N - 1 }
  let previous = ''
  function frame(view, bounds) {
    const lo = (v) => Math.floor(grid(v - 2) / 16) * 16
    const hi = (v) => Math.min(N - 1, Math.ceil(grid(v + 2) / 16) * 16)
    const x0 = lo(view.x + bounds.left),
      x1 = hi(view.x + bounds.right)
    const z0 = lo(view.z + bounds.top),
      z1 = hi(view.z + bounds.bottom)
    const key = [x0, x1, z0, z1].join()
    if (key === previous) return
    previous = key
    Object.assign(region, { x0, x1, z0, z1 })
    let length = 0
    const stride = (x1 - x0) * 6
    for (let j = z0; j < z1; j++) {
      const start = (j * (N - 1) + x0) * 6
      geometry.index.array.set(allIndices.subarray(start, start + stride), length)
      length += stride
    }
    geometry.setDrawRange(0, length)
    geometry.index.clearUpdateRanges()
    geometry.index.addUpdateRange(0, length)
    geometry.index.needsUpdate = true
    return true
  }
  const ground = new T.Mesh(geometry, grainMaterial(true))
  ground.receiveShadow = ground.castShadow = true
  scene.add(ground)
  function updateTerrain() {
    const h = beach.h
    const { x0, x1, z0, z1 } = region
    for (let j = z0; j <= z1; j++) {
      const row = j * N
      const scaleZ = 1 / ((j === 0 || j === N - 1 ? 1 : 2) * width[j])
      for (let i = x0; i <= x1; i++) {
        const k = row + i
        position.array[k * 3 + 1] = h[k]
        const x =
          (h[i ? k - 1 : k] - h[i === N - 1 ? k : k + 1]) / ((i === 0 || i === N - 1 ? 1 : 2) * width[i])
        const z = (h[j ? k - N : k] - h[j === N - 1 ? k : k + N]) * scaleZ
        const norm = 1 / Math.sqrt(x * x + z * z + 1)
        normal.setXYZ(k, x * norm, norm, z * norm)
      }
    }
    for (const attribute of [position, normal]) {
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(z0 * N * 3, (z1 - z0 + 1) * N * 3)
      attribute.needsUpdate = true
    }
  }

  // Bake soft contact shadows for small shells, tower foundations and foliage.
  function updateContacts(specs) {
    const c = shadowCanvas.getContext('2d')
    c.fillStyle = '#fff'
    c.fillRect(0, 0, shadowSize, shadowSize)
    for (const s of specs) {
      const r = {
        palm: 0.83,
        reeds: 0.39,
        chest: 0.47,
        star: 0.34,
        rock: 0.62,
        crab: 0.43,
        keep: 1.72,
        tower: 1,
        grass: 0.5,
        flag: 0.14,
        umbrella: 0.45,
        shell: 0.31,
        wood: 0.53,
        gate: 1.14,
        wall: 1,
      }[s.type]
      if (!r || s.lift > 0.1) continue
      const k = s.size || 1
      c.save()
      c.translate((s.x + HALF) * density, (s.z + HALF) * density)
      c.rotate(-s.rotation || 0)
      const wall = s.type === 'wall' || s.type === 'gate'
      const radius = wall && s.length ? s.length / 2 : r * k
      const ry = wall ? 0.48 * k : s.type === 'wood' ? 0.19 * k : r * k
      const dx = wall ? Math.max(0, radius - ry) : 0
      c.scale((radius - dx) * density * 1.35, ry * density * 1.35)
      const fade = c.createRadialGradient(0, 0, 0.12, 0, 0, 1)
      fade.addColorStop(0, '#000d')
      fade.addColorStop(0.52, '#0009')
      fade.addColorStop(0.77, '#0003')
      fade.addColorStop(1, '#0000')
      c.fillStyle = fade
      const steps = dx > 0 ? Math.ceil((dx / (radius - dx)) * 2) : 0
      for (let p = 0; p <= steps; p++) {
        c.save()
        c.translate(steps ? (((2 * p) / steps - 1) * dx) / (radius - dx) / 1.35 : 0, 0)
        if (steps) c.globalAlpha = 0.58
        c.fillRect(-1, -1, 2, 2)
        c.restore()
      }
      c.restore()
    }
    ao.needsUpdate = true
  }

  const ocean = createOcean(beach, uniforms, shared, ground, region)
  updateTerrain()
  return { sand, ground, uniforms, updateTerrain, updateContacts, ocean, frame }
}
