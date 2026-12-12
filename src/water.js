import * as T from 'three'
import { AXIS, N, clamp } from './terrain.js'
import { createCascades } from './cascade.js'

// The two moving normal layers are advected by measured horizontal velocity.
// They blend across a wrap so a change of current never resets the whole sea.
const waves = /*glsl*/ `
uniform sampler2D motionField;
uniform sampler2D sedimentField;
uniform float swell;
uniform float river;
uniform float sunset;
uniform float night;
uniform float glow;
uniform vec4 eddies[4];
uniform float rush;
float openSea(vec2 p){
  return mix(1., 1.-smoothstep(-3.1,.3,p.y),river);
}
vec2 velocity(vec2 p){
  return (texture2D(motionField,fieldUv(p)).rg*255.-128.)/48.;
}
float bob(vec2 p,float t) {
  return .024*sin(1.17*p.x+2.42*p.y-t*1.92+sin(p.x*.94-p.y)) +
        .015*sin(5.73*p.y-.71*p.x-t*3.56) + .009*cos(4.68*p.x+3.1*p.y+t*2.51);
}
`
const vert = /*glsl*/ `
varying float energy;
void main(){
  vec2 p=position.xz;
  vec4 f=texture2D(field,fieldUv(p));
  float offshore=openSea(p);
  float depth=max(0.,f.b-f.r);
  energy=(.09+offshore*.91)*swell;
  float y=f.b+bob(p,clock)*energy*(.3+.7*smoothstep(.025,.31,depth));
  for(int i=0;i<4;i++){
    if(eddies[i].w<=0.)continue;
    vec2 d=p-eddies[i].xy;
    y-=min(.044,depth*.42)*eddies[i].w*exp(-35.*dot(d,d));
  }
  wPos=vec3(p.x,y,p.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(wPos,1.);
}
`
const frag = /*glsl*/ `
uniform sampler2D sceneCopy;
uniform sampler2D mirror;
uniform mat4 mirrorMatrix;
uniform bool useMirror;
uniform vec3 heading;
uniform vec2 resolution;
uniform vec2 focal;
uniform vec4 ripples[5];
varying float energy;
vec2 sampleSlope(vec2 p, float t){
  vec2 a=texture2D(noiseMap,(p*vec2(3.9,6.7)+vec2(t*.81,-t*2.5))/256.).rg;
  vec2 b=texture2D(noiseMap,(p.yx*vec2(12.4,6.3)-vec2(t*2.86,t*.35))/256.).ra;
  vec2 c=texture2D(noiseMap,(p*vec2(1.07,1.55)-vec2(t*.22,t*.66))/256.).ga;
  return (a-.5)*.42+(b-.5)*.18+(c-.5)*.47;
}
// Stretch small flecks along the local current, including around bends.
float streamNoise(vec2 p,vec2 dir){
  vec2 q=p*13.;
  return .4*noise2d(q)+.3*(noise2d(q-dir)+noise2d(q+dir));
}
void main(){
  vec2 p=wPos.xz;
  vec3 eye=normalize(cameraPosition-wPos);
  vec2 scale=focal*gl_FragCoord.w;
  vec4 f=texture2D(field,fieldUv(p));
  float depth=wPos.y-f.r;
  if(f.a<.18 || depth<-.005)discard;
  float t=clock;
  float seaFactor=openSea(p);
  vec2 sediment=texture2D(sedimentField,fieldUv(p)).rg;
  // Two passes per tick inland. Ease back to ocean speed at the mouth.
  vec2 v=velocity(p)*(2.-seaFactor);
  float speed=length(v);
  float phase=fract(t*mix(.53,1.22,river));
  float blend=abs(phase-.5)*2.;
  vec2 a=p-v*(phase-.5)*.75;
  vec2 b=p-v*(fract(phase+.5)-.5)*.75;
  vec2 slope=mix(sampleSlope(a,t),sampleSlope(b,t),blend);
  float eddyFoam=0.;
  for(int i=0;i<4;i++){
    if(eddies[i].w<=0.)continue;
    vec2 d=p-eddies[i].xy;
    float radius=length(d);
    if(radius>.59)continue;
    float turn=eddies[i].z;
    float spin=eddies[i].w*(1.-smoothstep(.13,.59,radius));
    float spiral=2.*atan(d.y,d.x+.0001)+turn*(radius*18.-t*5.);
    float arm=sin(spiral);
    slope+=spin*(d*.44+turn*vec2(-d.y,d.x)*(.58+arm*.35));
    eddyFoam+=spin*(.22+.62*smoothstep(.59,.93,arm))*smoothstep(.01,.09,radius);
  }
  float disturbance=0.;
  for(int i=0;i<5;i++){
    float age=t-ripples[i].z;
    if(age<0. || age>2.5)continue;
    vec2 d=p-ripples[i].xy;
    float dr=length(d);
    if(dr>4.)continue;
    float wave=dr-age*1.47;
    float ring=exp(-wave*wave*13.)*(1.-smoothstep(.05,2.5,age))*ripples[i].w;
    disturbance+=cos(26.*wave)*ring;
    slope+=sin(26.*wave)*ring*.36*d/(.001+dr);
  }
  slope*=.46+.56*energy+.31*min(1.6,speed);
  float below=smoothstep(.0,.14,depth);
  // Refract the opaque scene at full display resolution. Include seabed,
  // fish, goings-on under a pier, shadows and submerged portions of a wall.
  vec2 uv=gl_FragCoord.xy/resolution;
  vec2 offset=slope*scale*(.041+.14*min(depth,1.6))*below;
  vec3 bed=pow(texture2D(sceneCopy,uv+offset).rgb,vec3(2.2));
  float n=noise2d(p*.67+t*.083);
  vec2 q=p+.061*slope+.087*vec2(sin(p.y*1.9+t*1.2),cos(p.x*1.41+t*.83));
  float cells=texture2D(noiseMap,q*.174+t*.011).b;
  float lace=texture2D(noiseMap,q.yx*.211-t*.018).b;
  float caustic=(.32*min(cells,lace)+.07*(cells+lace))*below;
  bed+=vec3(.85,1.,.82)*caustic*(.45+.55*bed.g);
  // Absorption rises with the optical path. The bed stays visible under
  // shallow water and the warm channel loses red first as it gets deeper.
  float path=max(.0,depth)*(.74+.26/max(.36,eye.y));
  vec3 transmit=exp(-path*vec3(3.16,1.35,.91));
  float blue=smoothstep(.22,1.92,path+.16*(n-.5));
  vec3 scatter=mix(vec3(.013,.515,.483), vec3(.005,.124,.307),blue);
  scatter+=vec3(.006,.038,.034)*(n-.5);
  scatter=mix(scatter,scatter*vec3(.95,.6,.69)+vec3(.055,.018,.025),sunset);
  // Keep deeper excavations legible through the water. The unedited
  // seafloor starts at -1.8, and can be carved down to -4.2.
  scatter*=1.-.43*smoothstep(1.8,2.28,-f.r)-.29*smoothstep(2.28,4.2,-f.r);
  vec3 color=bed*transmit+scatter*(1.-transmit);
  float cloud=sediment.r*smoothstep(.006,.12,depth);
  color=mix(color,vec3(.54,.351,.17)*(.78+.39*noise2d(a*3.1)),cloud*.76);
  vec3 normal=normalize(vec3(slope.x,1.,slope.y));
  vec3 ray=reflect(-eye,normal);
  float fresnel=.026+.72*pow(1.-max(0.,dot(normal,eye)),4.);
  vec4 reflection=vec4(0.);
  if(useMirror){
    vec4 projected=mirrorMatrix*vec4(p.x,-f.b,p.y,1.);
    vec2 reflectionUv=projected.xy/projected.w*.5+.5;
    reflection=texture2D(mirror,reflectionUv+scale*(slope*.86));
  }
  vec3 sky=mix(vec3(.51,.83,1.),vec3(1.,.54,.32),sunset);
  sky=mix(sky,vec3(.047,.082,.18),night);
  vec3 reflected=mix(sky,reflection.rgb,reflection.a);
  color=mix(color,reflected,below*clamp(fresnel+.31*reflection.a+.024,0.,.82));
  // Long bands of sun glints break into small highlights, not solid white paint.
  vec3 sun=normalize(vec3(-heading.x+.22,.72,-heading.z-.17));
  float spec=pow(max(0.,dot(ray,sun)),465.);
  float fleck=smoothstep(.735,.94,noise2d(q*vec2(13.,18.)+vec2(.7,-2.2)*t));
  color+=mix(vec3(1.,.987,.88),vec3(1.,.68,.41),sunset)*below*(spec*.30+fleck*spec*1.4+.06*disturbance);
  // Keep the low sun's broken golden reflection aligned with the sky.
  float golden=pow(max(0.,dot(ray,normalize(vec3(.24,.145,-1.)))),105.);
  color+=sunset*vec3(1.,.61,.19)*golden*(.35+1.6*fleck);
  float grain=noise2d(p*19.+slope*.62+vec2(-t*.43,t*.76));
  float foamy=noise2d(p*4.9+slope*.28+vec2(-t*.4,t*1.19));
  float edge=depth+.042*(foamy-.5)+.017*(grain-.5);
  float washed=seaFactor*swell;
  float shore=(1.-smoothstep(.015,.056,edge))*(.13+.9*washed);
  float wavePhase=t*1.16+9.7*depth+1.9*n;
  float line=abs(sin(wavePhase*.5));
  float wavelet=(1.-smoothstep(.0,.36,line))*(1.-smoothstep(.09,.49,depth))*washed;
  float foam=smoothstep(.45,.8,foamy*.52+.48*grain+.49*wavelet+.22*shore);
  float curl=wavelet*(.25+.75*foam);
  float streak=0.;
  if(speed>.14){
    vec2 dir=v/speed;
    float chop=mix(streamNoise(a,dir),streamNoise(b,dir),blend);
    streak=smoothstep(.60,.82,chop)*smoothstep(.14,1.05,speed)*.42;
    // The leading lip breaks into brighter, irregular whitewater.
    float front=smoothstep(1.,1.68,f.a);
    streak+=front*(.37+.75*smoothstep(.35,.65,.38*grain+.27*foamy+.35*chop));
  }
  float roller=rush*smoothstep(.13,.36,f.b)*seaFactor;
  float crest=smoothstep(.3,.71,.6*grain+.41*foamy+roller*.26);
  float bubbles=max(shore*(.52+.48*foam),curl)+streak+max(0.,disturbance)*.32+roller*(.08+.76*crest);
  // Aerated water collects at the foot of drops and on exposed rocks.
  bubbles+=sediment.g*(.35+.87*smoothstep(.32,.78,.48*grain+.52*foamy))+eddyFoam*(.36+.8*grain);
  color=mix(color,vec3(.945,1.,.968),clamp(bubbles,0.,.96));
  if(night>0.){
    float moon=pow(max(0.,dot(ray,normalize(vec3(.24,.145,-1.)))),125.);
    color*=mix(vec3(1.),vec3(.103,.185,.35),night);
    color+=vec3(.57,.76,1.)*night*below*(moon*(.17+fleck)+.12*spec);
  }
  if(glow>0.){
    float wake=clamp(bubbles+.31*abs(disturbance)+.37*wavelet+.19*speed,.0,1.);
    float sparks=smoothstep(.69,.98,grain+.06*sin(t*4.+n*18.));
    vec3 light=mix(vec3(.004,.24,.77),vec3(.025,1.,.87),sparks);
    color+=light*glow*(wake*(.39+1.24*sparks)+.24*sparks*cells*seaFactor);
  }
  float horizon=smoothstep(13.,29.,distance(cameraPosition.xz,p))*(1.-smoothstep(.08,.24,eye.y));
  vec3 distant=mix(vec3(.067,.354,.57),vec3(.87,.435,.233),sunset);
  distant=mix(distant,vec3(.004,.011,.031),night);
  color=mix(color,distant,horizon*.92);
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
}
`

// Reserve a little room for panning. Shrink only after zooming in far
// enough to release two blocks, to avoid reallocating at block boundaries.
function capacity(length, current = 0) {
  if (length <= current && current - length < 128) return current
  return Math.min(N, Math.ceil(length / 64) * 64)
}

// The stream must be fed from behind and point into shallower, lower
// water or dry ground. A stationary shore or a closed gate has no crest.
function frontFoam(i, stride, velocity, depth, beach) {
  const speed = Math.abs(velocity)
  if (speed <= 0.14) return 0
  const step = velocity > 0 ? stride : -stride
  const ahead = i + step
  if (!(depth[ahead] < 0.08 && depth[i - step] > 0.015) || beach.barrier?.[ahead]) return 0
  const drop = beach.water[i] - beach.h[ahead] - depth[ahead]
  return clamp((speed - 0.14) * 2, 0, 1) * clamp(drop * 18, 0, 1) * clamp((0.08 - depth[ahead]) * 20, 0, 1)
}

function fallingFoam(i, stride, velocity, depth, water) {
  if (Math.abs(velocity) < 0.26) return 0
  const step = velocity > 0 ? stride : -stride
  const lip = depth[i + step] > 0.001 ? water[i] - water[i + step] : 0
  const foot = depth[i - step] > 0.001 ? water[i - step] - water[i] : 0
  return clamp((Math.max(lip, foot) - 0.065) * 8, 0, 1) * Math.min(1, Math.abs(velocity))
}

// Track a few of the strongest vortices. Reject uniform currents and pure
// shear at a straight bank by requiring rotation across both directions.
function findEddies({ vx, vz, depth }, region, candidates) {
  for (const point of candidates) point.w = 0
  for (let j = Math.max(2, region.z0); j <= Math.min(N - 3, region.z1); j += 2) {
    for (let i = Math.max(2, region.x0); i <= Math.min(N - 3, region.x1); i += 2) {
      const k = j * N + i
      if (depth[k] < 0.065 || depth[k] > 1.1) continue
      const a = vz[k + 2] - vz[k - 2]
      const b = vx[k - N * 2] - vx[k + N * 2]
      if (a * b <= 0.06) continue
      const strength = Math.min(1, Math.sqrt(a * b) * 1.36)
      let target = candidates[0]
      for (const point of candidates) {
        if ((point.x - AXIS[i]) ** 2 + (point.y - AXIS[j]) ** 2 < 1) {
          target = point
          break
        }
        if (point.w < target.w) target = point
      }
      if (strength > target.w) target.set(AXIS[i], AXIS[j], Math.sign(a), strength)
    }
  }
}

export function createOcean(beach, base, common, ground, region, mobile = false) {
  const waterScene = new T.Scene()
  const mirrorCamera = new T.PerspectiveCamera()
  const mirrored = new T.WebGLRenderTarget(580, 360)
  const size = new T.Vector2(),
    look = new T.Vector3(),
    bg = new T.Color()
  const rings = Array.from({ length: 5 }, () => new T.Vector4(0, 0, -10, 0))
  const eddies = Array.from({ length: 4 }, () => new T.Vector4(0, 0, 1, 0))
  const candidates = eddies.map((point) => point.clone())
  const uniforms = {
    night: { value: 0 },
    glow: { value: 0 },
    ...base,
    motionField: { value: null },
    sedimentField: { value: null },
    eddies: { value: eddies },
    sceneCopy: { value: null },
    mirror: { value: null },
    useMirror: { value: !mobile },
    mirrorMatrix: { value: new T.Matrix4() },
    heading: { value: new T.Vector3() },
    resolution: { value: size },
    focal: { value: new T.Vector2() },
    ripples: { value: rings },
    river: { value: 0 },
    swell: { value: 1 },
    rush: { value: 0 },
  }
  const mat = new T.ShaderMaterial({
    uniforms,
    vertexShader: common + waves + vert,
    fragmentShader: common + waves + frag,
  })
  // Water, terrain, simulation and picking all reference the same grid.
  // No decorative quads are needed outside the playable area.
  const sea = new T.Mesh(ground.geometry, mat)
  const cascades = createCascades(common, uniforms, mobile)
  waterScene.add(sea, cascades.mesh)
  let nextRing = 0,
    copy = null,
    hasWater = false,
    dirty = true,
    reflectionAt = -1
  function ripple(x, z, power = 1) {
    rings[nextRing++ % rings.length].set(x, z, base.clock.value, power)
  }
  function fitTextures() {
    const { x0, x1, z0, z1 } = region
    const image = uniforms.field.value?.image
    const width = capacity(x1 - x0 + 1, image?.width)
    const height = capacity(z1 - z0 + 1, image?.height)
    // The world origin lies in the middle of a texel on the odd-sized grid.
    uniforms.fieldWindow.value.set(N / 2 - x0, N / 2 - z0, 1 / width, 1 / height)
    if (image?.width === width && image.height === height) return

    // Keep the uniform objects shared with the sand shader. Three.js needs
    // a new texture when its dimensions change after the first upload.
    uniforms.field.value?.dispose()
    uniforms.motionField.value?.dispose()
    uniforms.sedimentField.value?.dispose()
    const field = new T.DataTexture(
      new Uint16Array(width * height * 4),
      width,
      height,
      T.RGBAFormat,
      T.HalfFloatType,
    )
    const motion = new T.DataTexture(new Uint8Array(width * height * 2), width, height, T.RGFormat)
    const sediment = new T.DataTexture(new Uint8Array(width * height * 2), width, height, T.RGFormat)
    field.minFilter = field.magFilter = motion.minFilter = motion.magFilter = T.LinearFilter
    sediment.minFilter = sediment.magFilter = T.LinearFilter
    uniforms.field.value = field
    uniforms.motionField.value = motion
    uniforms.sedimentField.value = sediment
  }
  const half = T.DataUtils.toHalfFloat
  // The adaptive mesh can connect a wet vertex directly to dry sand several
  // cells up the bank. Keep the water plane below that bank instead of
  // interpolating up to the dry ground height. Leave the wet mask untouched.
  const pixels = region.cells && new Uint32Array(region.cells.length)
  let meshVersion = -1
  function extendBanks(f, width) {
    const { index, drawRange } = ground.geometry
    if (index.version !== meshVersion) {
      meshVersion = index.version
      for (let i = 0; i < region.count; i++) {
        const k = region.cells[i]
        pixels[i] = 4 * ((Math.floor(k / N) - region.z0) * width + k % N - region.x0)
      }
    }
    const read = T.DataUtils.fromHalfFloat
    function lower(k, level) {
      if (read(f[k + 2]) > level) f[k + 2] = half(level)
    }
    for (let i = 0; i < drawRange.count; i += 3) {
      const a = pixels[index.array[i]], b = pixels[index.array[i + 1]], c = pixels[index.array[i + 2]]
      const wa = f[a + 3], wb = f[b + 3], wc = f[c + 3]
      if ((wa && wb && wc) || !(wa || wb || wc)) continue
      const level = Math.min(
        wa ? read(f[a + 2]) : Infinity,
        wb ? read(f[b + 2]) : Infinity,
        wc ? read(f[c + 2]) : Infinity,
      )
      if (!wa) lower(a, level)
      if (!wb) lower(b, level)
      if (!wc) lower(c, level)
    }
  }
  function update(flow, spray) {
    fitTextures()
    uniforms.river.value = beach.river ? 1 : 0
    const { depth, vx, vz } = flow
    const { h, water, wet, packed, turbidity, rocks } = beach
    const { data: f, width } = uniforms.field.value.image
    const flowData = uniforms.motionField.value.image.data
    const sediment = uniforms.sedimentField.value.image.data
    const { x0, x1, z0, z1 } = region
    const clock = base.clock.value
    findEddies(flow, region, candidates)
    for (let j = 0; j < candidates.length; j++) {
      const target = candidates[j], point = eddies[j]
      if (point.w < 0.02) point.copy(target)
      else if (!target.w || (target.x - point.x) ** 2 + (target.y - point.y) ** 2 > 1)
        point.w *= 0.73
      else point.lerp(target, 0.26)
    }
    hasWater = false
    for (let row = z0; row <= z1; row++) {
      const end = row * N + x1
      for (let i = row * N + x0, pixel = (row - z0) * width; i <= end; i++, pixel++) {
        const k = pixel * 4
        const waterHere = depth[i] > 0.001
        sediment[pixel * 2] = (turbidity?.[i] || 0) * 255
        sediment[pixel * 2 + 1] = 0
        let value = water[i]
        if (!waterHere) {
          // Expand the surface one cell past the shoreline. Depth testing
          // cuts out the true sloping bank without a staircase at cell edges.
          let sum = 0,
            n = 0
          if (i % N && depth[i - 1] > 0.001) {
            sum += water[i - 1]
            n++
          }
          if (i % N !== N - 1 && depth[i + 1] > 0.001) {
            sum += water[i + 1]
            n++
          }
          if (depth[i - N] > 0.001) {
            sum += water[i - N]
            n++
          }
          if (depth[i + N] > 0.001) {
            sum += water[i + N]
            n++
          }
          value = n ? sum / n : h[i] - 0.035
          f[k + 3] = n ? 0x3800 : 0
        } else {
          // Alpha 0 and .5 mark dry land and the extended shoreline. Reuse
          // the range [1,2] for moving fronts without another texture.
          const x = i % N
          const alongX = x && x < N - 1 ? frontFoam(i, 1, vx[i], depth, beach) : 0
          const alongZ = row && row < N - 1 ? frontFoam(i, N, vz[i], depth, beach) : 0
          const front = Math.max(alongX, alongZ)
          f[k + 3] = front ? half(1 + front) : 0x3c00
          const fall = Math.max(
            x && x < N - 1 ? fallingFoam(i, 1, vx[i], depth, water) : 0,
            row && row < N - 1 ? fallingFoam(i, N, vz[i], depth, water) : 0,
          )
          if (fall && depth[i] > 0.02) cascades.add(i, flow, beach)
          let wash = 0
          if (rocks?.[i]) {
            const crest = Math.sin(1.17 * AXIS[x] + 2.42 * AXIS[row] - 1.92 * clock)
            const force = uniforms.swell.value * (0.5 + 0.5 * crest) + Math.abs(vx[i]) + Math.abs(vz[i])
            wash = clamp((rocks[i] * 0.59 - depth[i]) * 2.7, 0, 1) * Math.min(1, force)
          }
          sediment[pixel * 2 + 1] = Math.max(wash, fall) * 255
          if (spray && Math.max(front, fall) > 0.65 && depth[i] > 0.04)
            spray(AXIS[x], value, AXIS[row], vx[i], vz[i])
          else if (spray && wash > 0.81 && (i + Math.floor(clock * 19)) % 29 === 0)
            spray(AXIS[x], value, AXIS[row], vx[i], vz[i] || 0.8)
        }
        if (f[k + 3]) hasWater = true
        f[k] = half(h[i])
        f[k + 1] = half(wet[i] + packed[i] / 525)
        f[k + 2] = half(value)
        flowData[pixel * 2] = clamp(128 + vx[i] * 48, 0, 255)
        flowData[pixel * 2 + 1] = clamp(128 + vz[i] * 48, 0, 255)
      }
    }
    if (region.count && hasWater) extendBanks(f, width)
    cascades.finish(region, width, flow, beach, spray)
    uniforms.field.value.needsUpdate = true
    if (hasWater) {
      uniforms.motionField.value.needsUpdate = true
      uniforms.sedimentField.value.needsUpdate = true
    } else dirty = true
  }
  // Add the jet's impact to the same foam field as rapids and rocks.
  // This runs after the regular update and before its pending GPU upload.
  function churn({ x, z, strength }, depth) {
    const k = beach.index(x, z)
    const i = k % N, j = Math.floor(k / N)
    const { x0, x1, z0, z1 } = region
    const { data, width } = uniforms.sedimentField.value.image
    for (let iz = Math.max(z0, j - 3); iz <= Math.min(z1, j + 3); iz++) {
      for (let ix = Math.max(x0, i - 3); ix <= Math.min(x1, i + 3); ix++) {
        if (depth[iz * N + ix] < 0.007) continue
        const r2 = (AXIS[ix] - x) ** 2 + (AXIS[iz] - z) ** 2
        const index = ((iz - z0) * width + ix - x0) * 2 + 1
        data[index] = Math.max(data[index], 255 * strength * Math.exp(-21 * r2))
      }
    }
  }
  function captureWaterInputs(renderer, scene, camera) {
    const clock = base.clock.value
    renderer.getDrawingBufferSize(size)
    if (!copy || size.x !== copy.image.width || size.y !== copy.image.height) {
      copy?.dispose()
      copy = new T.FramebufferTexture(size.x, size.y)
      copy.magFilter = copy.minFilter = T.LinearFilter
      uniforms.sceneCopy.value = copy
      const width = Math.min(mobile ? 320 : 640, size.x)
      mirrored.setSize(width, Math.min(mobile ? 480 : 940, Math.round((width * size.y) / size.x)))
      dirty = true
    }
    camera.getWorldDirection(look)
    uniforms.heading.value.copy(look).negate()
    uniforms.focal.value.set(
      camera.projectionMatrix.elements[0] * 0.5,
      camera.projectionMatrix.elements[5] * 0.5,
    )
    renderer.copyFramebufferToTexture(copy)
    if (!uniforms.useMirror.value) return
    if (dirty || clock - reflectionAt > (mobile ? 0.45 : 0.23)) {
      reflectionAt = clock
      dirty = false
      mirrorCamera.copy(camera)
      mirrorCamera.layers.set(0)
      mirrorCamera.position.y *= -1
      mirrorCamera.up.set(0, -1, 0)
      look.y *= -1
      mirrorCamera.lookAt(look.add(mirrorCamera.position))
      mirrorCamera.updateMatrixWorld()
      uniforms.mirrorMatrix.value.multiplyMatrices(
        mirrorCamera.projectionMatrix,
        mirrorCamera.matrixWorldInverse,
      )
      ground.visible = false
      for (const o of scene.children) if (o.userData.underwater) o.visible = false
      renderer.setRenderTarget(mirrored)
      renderer.getClearColor(bg)
      renderer.setClearColor(0, 0)
      try {
        renderer.render(scene, mirrorCamera)
        uniforms.mirror.value = mirrored.texture
      } finally {
        renderer.setClearColor(bg, 1)
        renderer.setRenderTarget(null)
        for (const o of scene.children) if (o.userData.underwater) o.visible = true
        ground.visible = true
      }
    }
  }
  function render(renderer, scene, camera, overlays) {
    renderer.render(scene, camera)
    if (hasWater) captureWaterInputs(renderer, scene, camera)
    renderer.autoClear = false
    if (hasWater) renderer.render(waterScene, camera)
    if (overlays.children.some((o) => o.visible)) renderer.render(overlays, camera)
    renderer.autoClear = true
  }
  return {
    update,
    render,
    ripple,
    churn,
    uniforms,
    setReflections(enabled) {
      if (enabled === uniforms.useMirror.value) return
      uniforms.useMirror.value = enabled
      if (!enabled) {
        uniforms.mirror.value = null
        mirrored.dispose()
      }
      dirty = true
    },
    invalidate() {
      dirty = true
    },
  }
}
