import * as T from 'three'

// A single skin follows the open channel, then curls over the lip. Each
// ring in the falling section represents an equal interval of flight time.
const vertex = /*glsl*/ `
uniform float travel,rate,span,fall,reach,pump,lip,hub;
uniform vec4 wheel;
varying vec3 surface;
varying vec3 coord;
varying float broken;
void main(){
  float t=(1.-uv.y-lip)/(1.-lip);
  float flight=max(0.,t);
  float channel=lip>0. ? min(1.,(1.-uv.y)/lip) : 1.;
  float a=-6.2831853*uv.x;
  float u=sin(a);
  float along=channel*span + flight*sqrt(fall/9.)*(.86+.84*rate);
  float crest=along-travel;
  float wave=.55*sin(crest*6.2+u*2.4)+.29*sin(crest*13.-u*3.1)+.16*sin(crest*21.+u*4.);
  float ribbon=sqrt(rate);
  float water=.024+.046*ribbon;
  float width=mix(.264,.109,pump);
  float thickness=mix(water,.109,pump);
  float x=span*(channel-.5)+reach*flight;
  float y=mix(1.056-.18*channel+water,.412,pump)-fall*flight*flight;
  float bend=smoothstep(0.,.16,flight);
  float edge=smoothstep(.65,1.,abs(u));
  float rim=(.011*wave+.012*edge)*(1.-bend)*(1.-pump);
  float pinch=inversesqrt(1.+flight*(1.3+fall*.64));
  float narrow=mix(1.,pinch,flight*(2.-flight));
  width*=mix(.48+.52*ribbon,ribbon,max(pump,bend))*narrow;
  thickness*=mix(1.,ribbon,pump)*pinch;
  float flutter=1.+(.035+.145*flight)*wave;
  float crossSection=mix(clamp(1.8*cos(a),-1.,1.),cos(a),max(pump,bend));
  float offset=thickness*crossSection*flutter;
  vec2 normalDir=normalize(vec2(max(pump,2.*fall*flight),max(.0001,reach)));
  if(t<=0. && pump<.5) normalDir=vec2(0.,1.);
  vec3 p=vec3(x+normalDir.x*offset,y+rim+normalDir.y*offset,u*width*flutter);
  p.z+=.018*flight*sin(17.*crest);
  // The sheet follows the swept tips of the upper blades, then leaves
  // the wheel vertically at the axle instead of curling underneath.
  float dy=max(0.,y-hub);
  float radius=sqrt(max(0.,wheel.w*wheel.w-dy*dy));
  float push=max(0.,radius-wheel.z-reach*flight*wheel.x)*smoothstep(0.,.22,flight);
  broken=smoothstep(.01,.16,push);
  float spray=sin(crest*24.+u*3.3);
  p.xz+=wheel.xy*(push+broken*(.026+.04*wave+.016*spray));
  p.x+=broken*(.021*sin(crest*18.+u*2.)+.034*crossSection);
  p.z+=broken*(.062*u+.033*sin(crest*13.+u*4.));
  coord=vec3(along,u,flight);
  surface=(modelMatrix*vec4(p,1.)).xyz;
  gl_Position=projectionMatrix*viewMatrix*vec4(surface,1.);
}
`

const fragment = /*glsl*/ `
uniform float travel,rate,night,sunset,glow,pump;
uniform sampler2D noiseMap;
varying vec3 surface;
varying vec3 coord;
varying float broken;
void main(){
  float fall=coord.z;
  float edge=abs(coord.y);
  // Advection along the channel is slower at the sidewalls. Streaks
  // stretch as the jet accelerates, without scrolling a repeating decal.
  vec2 q=vec2(coord.x*5.3+fall*2.4,coord.y*3.8);
  vec2 drift=vec2(-travel*5.3,0.);
  vec3 fine=texture2D(noiseMap,(q*vec2(2.1,3.6)+drift*2.05)/256.).rga;
  vec3 chop=texture2D(noiseMap,(q+drift+.8*fine.rg)/256.).rga;
  vec3 bank=texture2D(noiseMap,(q*vec2(.7,1.8)+drift*.49)/256.).rga;
  float grain=mix(chop.r,bank.r,edge*.74);
  vec3 n=normalize(cross(dFdx(surface),dFdy(surface)));
  n=normalize(n+vec3(chop.g-.5,grain-.5,bank.b-.5)*.36);
  vec3 eye=normalize(cameraPosition-surface);
  vec3 refl=reflect(-eye,n);
  float fresnel=pow(max(0.,1.-abs(dot(n,eye))),3.);
  float glint=pow(max(0.,dot(refl,normalize(vec3(.32,.84,.46)))),35.);
  float aerated=max(pump*.3,smoothstep(.0,.8,fall));
  float streak=.50*grain+.31*fine.b+.19*chop.b;
  float froth=smoothstep(.63,.88,streak+.06*edge+.10*aerated+.065*broken);
  float bubbles=froth+smoothstep(.7,.96,fine.r)*(.08+.26*edge+.24*aerated);
  vec3 water=mix(vec3(.013,.23,.25),vec3(.075,.65,.62),grain);
  vec3 sky=mix(vec3(.55,.83,1.),vec3(.99,.54,.34),sunset);
  vec3 color=mix(water,sky,.11+.36*fresnel+.11*chop.g+.18*aerated);
  color=mix(color,vec3(.94,1.,.99),min(.96,bubbles));
  color+=glint*vec3(.82,.84,.79);
  color*=mix(vec3(1.),vec3(.11,.21,.38),night);
  color+=glow*vec3(.01,.79,.89)*(.065+.69*bubbles+.32*glint);
  float opacity=clamp(.57+.22*grain+.16*fresnel+.26*bubbles+.08*rate,.46,.98);
  if(broken>.01 && grain+.25*fine.b<broken*(.22+.23*edge)) discard;
  opacity*=1.-.31*broken*(1.-froth);
  gl_FragColor=vec4(color,opacity);
  #include <colorspace_fragment>
}
`

function streamMesh(o, mobile, light) {
  const pump = o.name === 'pump'
  const span = o.userData.spec.length / o.scale.x
  const trough = pump ? 0 : Math.min(112, Math.ceil(span * (mobile ? 5 : 10)))
  const rings = trough + (mobile ? 10 : 20)
  const uniforms = {
    noiseMap: light.noiseMap ?? { value: null },
    night: light.night ?? { value: 0 },
    sunset: light.sunset ?? { value: 0 },
    glow: light.glow ?? { value: 0 },
    pump: { value: Number(pump) },
    span: { value: span },
    lip: { value: trough / rings },
    travel: { value: 0 },
    hub: { value: 0 },
    wheel: { value: new T.Vector4(0, 0, 0, 0) },
    rate: { value: 0 },
    fall: { value: 0 },
    reach: { value: 0 },
  }
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1, 1, mobile ? 10 : 18, rings),
    new T.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, uniforms,
      transparent: true, depthWrite: true,
    }),
  )
  mesh.name = 'stream'
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  o.add(mesh)
  return mesh
}

// Test the free jet at axle height in each nearby wheel's local frame.
// Keep the water solver's inlet and outlet fixed at the player's endpoints.
function catchWheel(o, hit, uniforms, x, z, lip, reach) {
  const size = o.scale.x
  for (const w of o.parent?.children ?? []) {
    if (w.name !== 'waterwheel') continue
    const scale = w.scale.x
    const hub = w.position.y + 0.6 * scale
    if (lip <= hub || hit.y >= hub) continue
    const s = Math.sin(w.rotation.y), c = Math.cos(w.rotation.y)
    const angle = w.rotation.y - o.rotation.y
    const along = Math.sin(angle)
    const arc = reach * Math.sqrt((lip - hub) / (lip - hit.y))
    const rx = x - w.position.x, rz = z - w.position.z
    const axial = rx * c - rz * s + arc * Math.cos(angle)
    if (Math.abs(axial) > 0.465 * scale) continue
    const offset = rx * s + rz * c
    const side = Math.sign(offset + along * arc)
    const radius = 1.137 * scale
    if (!side || offset * side < 0 || Math.abs(offset + along * arc) >= radius) continue
    uniforms.wheel.value.set(side * along, side * Math.cos(angle), side * offset / size, radius / size)
    uniforms.hub.value = (hub - o.position.y) / size
    const push = Math.max(0, radius - side * (offset + along * reach))
    hit.x += s * side * push
    hit.z += c * side * push
    hit.wheel = w
    hit.axial = axial
    hit.side = side
    hit.lip = lip
    return
  }
}

// Use the receiving surface, including dry ground, to stop the trajectory.
// Re-sample at the end of the arc, which can be lower than the lip's cell.
export function updateConduit(o, state, flow, rate, dt, mobile, light) {
  if (rate <= 0.002) {
    if (state.stream) state.stream.visible = false
    return
  }
  const mesh = state.stream ??= streamMesh(o, mobile, light)
  const uniforms = mesh.material.uniforms
  const { beach, depth } = flow
  const pump = o.name === 'pump'
  const size = o.scale.x
  const dx = Math.cos(o.rotation.y), dz = -Math.sin(o.rotation.y)
  const x = o.position.x + dx * o.userData.spec.length * 0.5
  const z = o.position.z + dz * o.userData.spec.length * 0.5
  const lip = o.position.y + size * (pump ? 0.412 : 0.9 + 0.046 * Math.sqrt(rate))
  let reach = 0, fall = 0
  for (let i = 0; i < 3; i++) {
    const k = beach.index(x + dx * reach, z + dz * reach)
    fall = Math.max(0, lip - beach.h[k] - depth[k])
    // Downturned pump spouts have no horizontal launch velocity.
    if (pump) break
    reach = Math.min(0.49 * size, (0.44 + 0.64 * rate) * Math.sqrt(fall / 9))
  }
  const hit = state.impact ??= {}
  hit.x = x + dx * reach
  hit.z = z + dz * reach
  hit.y = lip - fall
  hit.wheel = null
  uniforms.wheel.value.set(0, 0, 0, 0)
  if (fall > 0.045) {
    catchWheel(o, hit, uniforms, x, z, lip, reach)
    if (hit.wheel) {
      const k = beach.index(hit.x, hit.z)
      hit.y = beach.h[k] + depth[k]
      fall = Math.max(0, lip - hit.y)
    }
  }
  mesh.visible = !pump || fall > 0.01
  uniforms.travel.value += dt * (0.86 + rate * 0.84)
  uniforms.rate.value = rate
  uniforms.fall.value = (fall + 0.016) / size
  uniforms.reach.value = reach / size
  if (fall > 0.045) {
    hit.strength = Math.sqrt(rate) * Math.min(1, fall * 1.8)
    return hit
  }
}
