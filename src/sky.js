import * as T from 'three'

// Draw only the pixels behind the terrain. The camera normally looks down
// at sand and water, so even the star field doesn't shade the whole screen.
const skyVertex = /*glsl*/ `
varying vec3 ray;
void main(){
  ray=position;
  vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
  gl_Position=clip.xyww;
}
`
const skyFragment = /*glsl*/ `
varying vec3 ray;
uniform float clock, dark, dusk, rain, wind;
uniform sampler2D noiseMap;
uniform vec3 sun;
void main(){
  vec3 d=normalize(ray);
  float y=max(0.,d.y);
  vec3 horizon=mix(vec3(.88,.96,1.),vec3(1.,.69,.39),dusk);
  vec3 zenith=mix(vec3(.16,.57,.91),vec3(.42,.22,.55),dusk);
  horizon=mix(horizon,vec3(.21,.36,.52),dark);
  zenith=mix(zenith,vec3(.019,.039,.144),dark);
  vec3 col=mix(horizon,zenith,1.-exp(-4.5*y));
  vec2 uv=d.xz/(.09+y);
  uv.x-=clock*.008+wind;
  vec3 cloud=texture2D(noiseMap,uv*.005).rga;
  float lace=texture2D(noiseMap,uv*.021).r;
  float bank=smoothstep(.44,.77,dot(cloud,vec3(.47,.21,.14))+.18*lace+.25*rain);
  if(dark>.5){
    vec2 sky=d.xz/(1.+y)*124.;
    vec3 seed=textureLod(noiseMap,(floor(sky)+.5)/256.,0.).rga;
    float dotSize=length(fract(sky)-(.18+.64*seed.rg));
    float sparkle=.68+.32*sin(clock*2.+seed.r*53.);
    col+=smoothstep(.82,.98,seed.b)*sparkle*(1.-smoothstep(.016,.11,dotSize))*smoothstep(.0,.16,y);
  }
  float r=length(sun-d);
  vec3 glow=mix(vec3(1.,.72,.25),vec3(.47,.78,1.),dark);
  col+=glow*(.14*exp(-r*5.)+.36*exp(-r*25.));
  col=mix(col,vec3(1.,.985,.86),1.-smoothstep(.034,.036,r));
  vec3 haze=mix(vec3(1.,.985,.94),vec3(1.,.75,.71),dusk);
  haze=mix(haze,vec3(.25,.33,.50),dark);
  col=mix(col,haze,bank*.8*smoothstep(.02,.14,y));
  col=mix(col,mix(vec3(.31,.42,.56),vec3(.64,.74,.79),bank)*(1.-dark*.68),rain*.88);
  // A sliver of offshore water beyond the editable map meets the sky.
  vec3 sea=mix(vec3(.29,.63,.78),vec3(.94,.69,.52),dusk);
  sea=mix(sea,vec3(.049,.105,.193),dark);
  float chop=texture2D(noiseMap,d.xz*1.9+vec2(clock*.009,d.y*9.)).r;
  sea+=(.55-dark*.35)*glow*pow(max(0.,dot(normalize(d.xz),normalize(sun.xz))),200.)*(chop+.15);
  sea+=.048*(chop-.5);
  col=mix(mix(sea,horizon,.46*exp(min(0.,d.y)*100.)),col,smoothstep(-.001,.001,d.y));
  gl_FragColor=vec4(col,1.);
}
`

// The rain volume is attached to the camera. Project down and wind into
// screen space once per frame so drops still fall correctly after orbiting.
const streakVertex = /*glsl*/ `
uniform vec2 drift, travel;
uniform float gust, weight;
varying float alpha;
void main(){
  float speed=.65+.48*position.y;
  vec2 phase=fract(position.xy+travel*speed);
  vec2 p=phase*2.24-1.12;
  p+=position.z*drift*mix(.034,.19,gust);
  alpha=weight*(.3+.7*position.x)*(.2+.8*position.z);
  if(gust>.5) alpha*=smoothstep(.0,.4,phase.x)*(1.-smoothstep(.6,1.,phase.x));
  gl_Position=vec4(p,0.,1.);
}
`

export function createSky({ scene, overlays, camera, ocean, mobile, beach, flow, view }) {
  const u = {
    clock: { value: 0 },
    dark: { value: 0 },
    dusk: { value: 0 },
    rain: { value: 0 },
    wind: { value: 0 },
    sun: { value: new T.Vector3(0.24, 0.145, -1).normalize() },
    noiseMap: ocean.uniforms.noiseMap,
  }
  const dome = new T.Mesh(
    new T.SphereGeometry(1, 24, 12),
    new T.ShaderMaterial({
      uniforms: u,
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
      depthWrite: false,
      side: T.BackSide,
    }),
  )
  dome.name = 'Horizon'
  dome.layers.set(1)
  dome.frustumCulled = false
  dome.renderOrder = 100
  scene.add(dome)

  const count = mobile ? 650 : 1200
  const data = new Float32Array(count * 6)
  for (let i = 0; i < count; i++) {
    const x = (i * 0.754877666) % 1,
      y = (i * 0.569840296) % 1
    data.set([x, y, 0, x, y, 1], i * 6)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(data, 3))
  const drift = new T.Vector2()
  const drop = new T.Vector3()
  const uniforms = {
    drift: { value: drift },
    travel: { value: new T.Vector2() },
    weight: { value: 0 },
    gust: { value: 0 },
  }
  const rain = new T.LineSegments(
    geometry,
    new T.ShaderMaterial({
      uniforms,
      vertexShader: streakVertex,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      fragmentShader: 'varying float alpha; void main(){gl_FragColor=vec4(.82,.95,1.,alpha);}',
    }),
  )
  rain.name = 'Rain and wind'
  rain.frustumCulled = false
  overlays.add(rain)
  // Keep the brush, boat and sluice ripple slots free even during a storm.
  // Each rain ring stays in world space until it fades, including on pans.
  const rings = new T.InstancedMesh(
    new T.RingGeometry(0.88, 1, 14).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      vertexShader: `
      varying float fade;
      void main(){
        fade=instanceMatrix[1][1];
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
      fragmentShader: 'varying float fade; void main(){gl_FragColor=vec4(.87,.97,1.,.64*fade);}',
      transparent: true,
      depthWrite: false,
    }),
    mobile ? 100 : 180,
  )
  const drops = Array.from({ length: rings.instanceMatrix.count }, () => ({ cycle: -1 }))
  const pose = new T.Matrix4()
  rings.name = 'Rain rings'
  rings.frustumCulled = false
  overlays.add(rings)
  function impacts(clock, intensity, saver) {
    const radius = Math.min(28, 9 / (view?.zoom || 1))
    const limit = Math.floor(drops.length * intensity * (saver ? 0.5 : 1))
    rings.count = 0
    for (let i = 0; i < limit; i++) {
      const drop = drops[i]
      const t = clock * 2.1 + i * 0.618
      const age = t % 1
      if (drop.cycle !== Math.floor(t)) {
        drop.cycle = Math.floor(t)
        drop.x = (view?.x || 0) + radius * (2 * Math.random() - 1)
        drop.z = (view?.z || 0) + radius * (2 * Math.random() - 1)
      }
      const k = beach.index(drop.x, drop.z)
      if (flow.depth[k] < 0.055) continue
      const r = 0.035 + age * 0.16
      pose.makeScale(r, 1 - age, r).setPosition(drop.x, beach.water[k] + 0.036, drop.z)
      rings.setMatrixAt(rings.count++, pose)
    }
    rings.visible = rings.count > 0
    if (rings.visible) rings.instanceMatrix.needsUpdate = true
  }
  function tick(dt, clock, weather, time, wind, saver) {
    const storm = weather === 'storm'
    const gust = weather === 'wind'
    const intensity = storm ? 1 : weather === 'rain' ? 0.36 : 0
    u.clock.value = clock
    // Leave the full disc visible within the narrower portrait lens.
    u.sun.value.set(Math.min(0.24, camera.aspect * 0.27), 0.145, -1).normalize()
    u.wind.value += dt * wind * 0.075
    u.dark.value = time === 'night' || time === 'glow' ? 1 : 0
    u.dusk.value = time === 'dusk' ? 1 : 0
    u.rain.value = intensity
    impacts(clock, intensity, saver)
    rain.visible = gust || intensity > 0
    if (!rain.visible) return
    drop.set(wind * 0.56, gust ? 0 : -1, wind * 0.196).transformDirection(camera.matrixWorldInverse)
    drift.set(drop.x / camera.aspect, gust ? drop.y : Math.min(-0.38, drop.y))
    drift.multiplyScalar(gust ? 0.55 : storm ? 1.27 : 0.85)
    uniforms.travel.value.addScaledVector(drift, dt)
    uniforms.weight.value = gust ? 0.37 : storm ? 0.74 : 0.51
    uniforms.gust.value = Number(gust)
    const density = gust ? 0.055 : storm ? 1 : 0.31
    geometry.setDrawRange(0, 2 * Math.floor(count * density * (saver ? 0.58 : 1)))
  }
  return { tick }
}
