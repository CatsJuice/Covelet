import { createOcean } from './water.js'
import * as T from 'three'
import { N, SPAN, HALF, STEP } from './terrain.js'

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
vec2 fieldUv(vec2 p){return p * ${(N - 1) / (SPAN * N)} + .5;}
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
  shadowCanvas.width = shadowCanvas.height = 1024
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
  const ground = new T.Mesh(geometry, grainMaterial(true))
  ground.receiveShadow = ground.castShadow = true
  scene.add(ground)
  function updateTerrain() {
    const { position, normal } = geometry.attributes
    const h = beach.h
    for (let i = 0; i < h.length; i++) {
      position.array[i * 3 + 1] = h[i]
      if (i < N || i >= N * (N - 1)) continue
      const x = h[i - 1] - h[i + 1],
        z = h[i - N] - h[i + N]
      const k = 1 / Math.sqrt(x * x + z * z + 4 * STEP * STEP)
      normal.setXYZ(i, x * k, 2 * STEP * k, z * k)
    }
    position.needsUpdate = normal.needsUpdate = true
    field.needsUpdate = true
  }

  // Bake soft contact shadows for small shells, tower foundations and foliage.
  function updateContacts(specs) {
    const c = shadowCanvas.getContext('2d')
    c.fillStyle = '#fff'
    c.fillRect(0, 0, 1024, 1024)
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
      c.translate((s.x + HALF) * 32, (s.z + HALF) * 32)
      c.rotate(-s.rotation || 0)
      const wall = s.type === 'wall' || s.type === 'gate'
      const radius = wall && s.length ? s.length / 2 : r * k
      const ry = wall ? 0.48 * k : s.type === 'wood' ? 0.19 * k : r * k
      const dx = wall ? Math.max(0, radius - ry) : 0
      c.scale((radius - dx) * 32 * 1.35, ry * 32 * 1.35)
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

  const ocean = createOcean(beach, uniforms, shared, ground)
  updateTerrain()
  return { sand, ground, uniforms, updateTerrain, updateContacts, ocean }
}
