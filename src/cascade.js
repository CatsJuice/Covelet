import * as T from 'three'
import { AXIS, CORE, N, STEP } from './grid.js'

const maxRun = 7

// The usual water mesh hugs the bed. At a steep lip a sheet of water travels
// forward before meeting the pool. Each instance spans one wet grid column.
const vertex = /*glsl*/ `
attribute vec4 lip;
attribute vec4 landing;
varying vec3 ribbon;
void main(){
  float t=position.y;
  vec2 axis=landing.xy;
  vec2 side=vec2(-axis.y,axis.x);
  vec2 p=lip.xz+axis*(landing.z*t)+side*position.x;
  float u=dot(side,p);
  float ruffle=sin(21.*u+t*3.-clock*4.)*.014+sin(32.*u-t*11.+clock*7.)*.008;
  float y=lip.y-landing.w*t*t+(ruffle+.036)*sin(t*3.141593);
  ribbon=vec3(u,t,lip.w);
  gl_Position=projectionMatrix*viewMatrix*vec4(p.x,y,p.y,1.);
}
`
const fragment = /*glsl*/ `
uniform float night;
uniform float glow;
uniform float sunset;
varying vec3 ribbon;
void main(){
  float u=ribbon.x, t=ribbon.y;
  // t is time of flight. Equal intervals stretch apart as the sheet falls.
  float phase=t-clock*2.6;
  float braid=noise2d(vec2(u*10.,phase*2.));
  float streams=noise2d(vec2(u*31.+braid*1.6,phase*4.));
  float flecks=noise2d(vec2(u*55.,phase*17.));
  float lace=smoothstep(.31,.89,.47*streams+.35*braid+.18*flecks+.10*t);
  float crest=1.-smoothstep(0.,.24,t);
  float foot=smoothstep(.68,.99,t);
  vec3 color=mix(vec3(.025,.44,.51),vec3(.91,1.,.98),min(1.,lace+.21*crest+.32*foot));
  color*=mix(vec3(1.),vec3(1.,.78,.73),sunset);
  color*=mix(vec3(1.),vec3(.16,.28,.48),night);
  color+=glow*vec3(.02,.71,.84)*lace;
  float edge=smoothstep(0.,.14,t+.06*streams)*(1.-smoothstep(.87,1.,t+.09*(.5-flecks)));
  gl_FragColor=vec4(color,ribbon.z*(.76+.23*lace)*edge);
  #include <colorspace_fragment>
}
`

export function createCascades(common, uniforms, mobile) {
  const capacity = mobile ? 80 : 160
  const geometry = new T.InstancedBufferGeometry()
  const strip = new T.PlaneGeometry(STEP * 1.04, 1, 1, mobile ? 4 : 7).translate(0, 0.5, 0)
  geometry.setAttribute('position', strip.attributes.position)
  geometry.setIndex(strip.index)
  const attribute = (name) => {
    const a = new T.InstancedBufferAttribute(new Float32Array(4 * capacity), 4)
    geometry.setAttribute(name, a.setUsage(T.DynamicDrawUsage))
    return a
  }
  const lip = attribute('lip'), landing = attribute('landing')
  const material = new T.ShaderMaterial({
    uniforms, vertexShader: common + vertex, fragmentShader: common + fragment,
    transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.visible = false
  const feet = new Int32Array(capacity)
  let count = 0

  function add(i, flow, beach) {
    if (count >= capacity) return
    const { depth, vx, vz } = flow, { water, barrier } = beach
    const across = Math.abs(vx[i]) > Math.abs(vz[i])
    const v = across ? vx[i] : vz[i]
    const sign = Math.sign(v), step = sign * (across ? 1 : N)
    const x = i % N, z = Math.floor(i / N)
    // Only the fine grid can resolve both the crest and the pool. Ignore
    // upstream scatter, moving shorelines and the rest of this same slope.
    const along = across ? x : z
    if (
      Math.abs(AXIS[along]) > CORE - maxRun * STEP ||
      Math.abs(AXIS[across ? z : x]) > CORE ||
      Math.abs(v) < 0.26 || depth[i - step] < 0.02 || depth[i + step] < 0.01 ||
      barrier?.[i + step] || water[i] - water[i + step] < 0.08 || water[i - step] - water[i] >= 0.08
    ) return
    const flux = across ? flow.east : flow.south
    if (flux && sign * flux[sign > 0 ? i : i + step] <= 0) return
    let cells = 1
    for (; cells < maxRun; cells++) {
      const k = i + (cells + 1) * step
      if (barrier?.[k] || depth[k] < 0.01) break
      const drop = water[i] - water[k - step]
      const run = Math.min(1.9, Math.abs(v)) * Math.sqrt(Math.max(0, drop) / 9)
      if (cells * STEP >= run && water[k - step] - water[k] < 0.06) break
    }
    const foot = i + cells * step, drop = water[i] - water[foot]
    if (drop < 0.28 || cells < 2) return
    const strength = Math.min(1, (drop - 0.28) * 3, depth[i] * 12, Math.abs(v) * 1.5)
    lip.setXYZW(count, AXIS[x], water[i], AXIS[z], strength)
    landing.setXYZW(count, across ? sign : 0, across ? 0 : sign, cells * STEP, drop + 0.035)
    feet[count++] = foot
  }

  // Stamp the aerated pool after the normal foam pass so that downstream
  // cells don't erase it when flow points in the positive grid direction.
  function finish(region, width, flow, beach, spray) {
    geometry.instanceCount = count
    mesh.visible = count > 0
    if (!count) return
    lip.needsUpdate = landing.needsUpdate = true
    const foam = uniforms.sedimentField.value.image.data
    const { x0, z0, x1, z1 } = region
    for (let j = 0; j < count; j++) {
      const dx = landing.getX(j), dz = landing.getY(j)
      const foot = feet[j], x = foot % N, z = Math.floor(foot / N)
      const strength = lip.getW(j)
      if (spray && strength > 0.5) spray(AXIS[x], beach.water[foot], AXIS[z], dx, dz)
      for (let d = -2; d <= 6; d++) {
        const ix = x + d * dx, iz = z + d * dz
        if (ix < x0 || ix > x1 || iz < z0 || iz > z1) continue
        if (flow.depth[iz * N + ix] < 0.01) break
        const pixel = ((iz - z0) * width + ix - x0) * 2 + 1
        foam[pixel] = Math.max(foam[pixel], 255 * strength * (1 - Math.abs(d) / 7))
      }
    }
    count = 0
  }
  return { mesh, add, finish }
}
