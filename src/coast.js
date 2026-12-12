import { createOcean } from './water.js'
import * as T from 'three'
import { mobileProfiles } from './performance.js'
import { createTerrainMesh, TILE } from './terrain-mesh.js'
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
uniform vec4 fieldWindow;
uniform sampler2D noiseMap;
uniform float sea;
uniform float clock;
varying vec3 wPos;
vec2 fieldUv(vec2 p){
  vec2 center=clamp(p,vec2(-${CORE}.),vec2(${CORE}.));
  vec2 shelf=clamp(p,vec2(-${SHELF}.),vec2(${SHELF}.));
  vec2 offset=center/${STEP}+(shelf-center)/${OUTER_STEP}+(p-shelf)/${FAR_STEP};
  return (offset+fieldWindow.xy)*fieldWindow.zw;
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

export function createCoast(scene, beach, mobile = false) {
  const shadowCanvas = document.createElement('canvas')
  const shadowSize = mobile ? 1024 : 1536,
    density = shadowSize / SPAN
  shadowCanvas.width = shadowCanvas.height = shadowSize
  const ao = new T.CanvasTexture(shadowCanvas)
  ao.flipY = false
  const uniforms = {
    field: { value: null },
    fieldWindow: { value: new T.Vector4() },
    contact: { value: ao },
    noiseMap: { value: randomTexture() },
    clock: { value: 0 },
    sea: { value: 0 },
    sunset: { value: 0 },
    night: { value: 0 },
    glow: { value: 0 },
  }

  function grainMaterial(ground) {
    const mat = new T.MeshStandardMaterial({
      color: ground ? 0xffdda0 : 0xf3c887,
      roughness: 1,
      vertexColors: !ground || mobile,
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
          // Keep the grain from stretching into stripes on steep sand banks.
          vec2 pt = wPos.xz+vec2(${ground && mobile ? '.18,-.22' : '.71,-.87'})*wPos.y;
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
            // Newly exposed sand stays dark while patches of dry grains
            // spread. A dry pit below sea level need not look saturated.
            float damp = smoothstep(.015,.96,f.g+.11*(noise2d(pt*3.1)-.5));
            float stripe = .5+.5*cos(lip*46. + .5*noise2d(pt*3.));
            diffuseColor.rgb*=mix(vec3(1.),vec3(.69,.57,.45)+.049*stripe,damp);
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
  // Compact the visible patch into fixed buffers shared by land and water.
  // The simulation, cursor and textures still use the complete world grid.
  const cap = mobile ? mobileProfiles[2].segments : N - 1
  const geometry = new T.BufferGeometry()
  const position = new T.BufferAttribute(new Float32Array((cap + 1) ** 2 * 3), 3)
  const normal = new T.BufferAttribute(new Float32Array(position.array.length), 3)
  const indices = mobile ? new Uint16Array(cap * cap * 6) : new Uint32Array(cap * cap * 6)
  geometry.setAttribute('position', position.setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('normal', normal.setUsage(T.DynamicDrawUsage))
  geometry.setIndex(new T.BufferAttribute(indices, 1).setUsage(T.DynamicDrawUsage))
  // The camera can move outside the previous patch's computed bounds.
  geometry.boundingSphere = new T.Sphere(new T.Vector3(), SPAN)
  const cells = mobile ? new Uint32Array(position.count) : null
  const region = { x0: 0, x1: 0, z0: 0, z1: 0, cells, count: 0 }
  let previous = ''
  const rebuild = mobile ? createTerrainMesh(beach, indices, cells) : null
  // The mobile ground does not cast shadows. Bake occlusion into the edited
  // sand and let the normal and the current sun direction light the crest.
  const tint = mobile ? new T.BufferAttribute(new Uint8Array(position.array.length), 3, true) : null
  if (tint) geometry.setAttribute('color', tint.setUsage(T.DynamicDrawUsage))
  const attributes = mobile ? [position, normal, tint] : [position, normal]
  let budget = cap, previousCols = 0, previousRows = 0
  function uploadIndices(length) {
    geometry.setDrawRange(0, length)
    geometry.index.clearUpdateRanges()
    geometry.index.addUpdateRange(0, length)
    geometry.index.needsUpdate = true
  }
  function frame(view, bounds, limit = cap) {
    const lo = (v) => Math.floor(grid(v - 2) / TILE) * TILE
    const hi = (v) => Math.min(N - 1, Math.ceil(grid(v + 2) / TILE) * TILE)
    const x0 = lo(view.x + bounds.left),
      x1 = hi(view.x + bounds.right)
    const z0 = lo(view.z + bounds.top),
      z1 = hi(view.z + bounds.bottom)
    const key = [x0, x1, z0, z1, limit].join()
    if (key === previous) return
    previous = key
    Object.assign(region, { x0, x1, z0, z1 })
    if (mobile) {
      budget = Math.min(cap, limit)
      return true
    }
    const cols = x1 - x0, rows = z1 - z0
    // Panning without a change in patch dimensions keeps the same topology.
    if (cols === previousCols && rows === previousRows) return true
    previousCols = cols
    previousRows = rows
    let length = 0
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = j * (cols + 1) + i,
          b = a + cols + 1
        indices[length++] = a
        indices[length++] = b
        indices[length++] = a + 1
        indices[length++] = b
        indices[length++] = b + 1
        indices[length++] = a + 1
      }
    }
    uploadIndices(length)
    return true
  }
  const ground = new T.Mesh(geometry, grainMaterial(true))
  ground.receiveShadow = true
  ground.castShadow = !mobile
  scene.add(ground)
  function sandShade(k, i, j, up) {
    const { h, base } = beach
    if (!base) return 0
    const lift = h[k] - base[k]
    const reach = lift < -0.01 ? 0.75 : 0.45
    const dx = Math.max(1, Math.round(reach / width[i]))
    const dz = Math.max(1, Math.round(reach / width[j]))
    const left = k - Math.min(i, dx), right = k + Math.min(N - 1 - i, dx)
    const back = k - N * Math.min(j, dz), front = k + N * Math.min(N - 1 - j, dz)
    if (lift < -0.01) {
      const rim = (h[left] + h[right] + h[back] + h[front]) * 0.25
      return Math.min(1, -lift * 0.53 + Math.max(0, rim - h[k]) * 0.75, -lift * 2)
    }
    // Higher neighbours shade the foot of a mound. Measure only added
    // material so ordinary dunes and the flat top stay bright.
    const nearby = Math.max(
      h[left] - base[left], h[right] - base[right],
      h[back] - base[back], h[front] - base[front],
    )
    const raised = Math.max(0, lift)
    const shelter = Math.max(0, nearby - raised)
    const slope = (1 - up) * Math.min(1, raised * 5)
    const shade = 1.25 * shelter + 0.6 * slope
    return shade / (1 + shade)
  }
  function updateTerrain() {
    const h = beach.h
    const { x0, x1, z0, z1 } = region
    let vertex = 0
    function write(k, i, j) {
      position.setXYZ(vertex, AXIS[i], h[k], AXIS[j])
      const x = (h[i ? k - 1 : k] - h[i === N - 1 ? k : k + 1]) / ((i === 0 || i === N - 1 ? 1 : 2) * width[i])
      const z = (h[j ? k - N : k] - h[j === N - 1 ? k : k + N]) / ((j === 0 || j === N - 1 ? 1 : 2) * width[j])
      const norm = 1 / Math.sqrt(x * x + z * z + 1)
      normal.setXYZ(vertex++, x * norm, norm, z * norm)
    }
    if (mobile) {
      const { count, length } = rebuild(region, budget)
      region.count = count
      uploadIndices(length)
      for (let v = 0; v < count; v++) {
        const k = cells[v]
        const i = k % N, j = Math.floor(k / N)
        write(k, i, j)
        const shade = sandShade(k, i, j, normal.getY(v))
        tint.setXYZ(v, 1 - 0.52 * shade, 1 - 0.67 * shade, 1 - 0.76 * shade)
      }
    } else {
      for (let j = z0; j <= z1; j++)
        for (let i = x0; i <= x1; i++) write(j * N + i, i, j)
    }
    for (const attribute of attributes) {
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0, vertex * 3)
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

  const ocean = createOcean(beach, uniforms, shared, ground, region, mobile)
  return { sand, ground, uniforms, updateTerrain, updateContacts, ocean, frame }
}
