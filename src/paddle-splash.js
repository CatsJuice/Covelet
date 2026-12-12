import * as T from 'three'

const { abs, sin, cos, min, max, sqrt, acos, PI } = Math
const pitch = (2 * PI) / 12
const gravity = 18
const fraction = (t) => t - Math.floor(t)

// Small ellipsoids face the viewer and stretch along the projected velocity.
// Negative radii mark surface rings, which stay horizontal as the camera turns.
const vertex = /*glsl*/ `
attribute vec4 spot;
attribute vec4 motion;
varying vec2 disk;
varying float froth;
void main(){
  disk=position.xy;
  froth=motion.w;
  vec4 p=viewMatrix*vec4(spot.xyz,1.);
  if(spot.w<0.){
    p+=viewMatrix*vec4(-disk.x*spot.w,0.,-disk.y*spot.w,0.);
  }else{
    vec2 v=(mat3(viewMatrix)*motion.xyz).xy;
    vec2 dir=v/max(.01,length(v));
    p.xy+=spot.w*(disk+dir*dot(disk,dir)*min(1.85,.8*length(v)));
  }
  gl_Position=projectionMatrix*p;
}
`
const fragment = /*glsl*/ `
uniform float clock, night, glow, sunset;
varying vec2 disk;
varying float froth;
void main(){
  float r=dot(disk,disk);
  if(r>1.) discard;
  float luster;
  if(froth<0.){
    float lace=sin(11.*disk.x+clock*3.)*sin(8.*disk.y-clock*4.);
    if(abs(r-.69-.13*lace)>.16*(-froth) || lace<-.36) discard;
    luster=.28+.43*lace-.27*froth;
  }else{
    vec2 q=disk-vec2(-.27,.34);
    luster=.22+froth*(.39+.26*r)+.65*exp(-7.*dot(q,q));
  }
  vec3 color=mix(vec3(.058,.51,.55),vec3(.95,1.,.98),clamp(luster,0.,1.));
  color*=mix(vec3(1.),vec3(1.,.81,.74),sunset);
  color*=mix(vec3(1.),vec3(.15,.27,.46),night);
  color+=glow*vec3(.015,.67,.82)*luster;
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
}
`

export function createPaddleSplash(scene, uniforms, mobile = false) {
  const capacity = mobile ? 192 : 512
  const geometry = new T.InstancedBufferGeometry()
  const quad = new T.PlaneGeometry(2, 2)
  geometry.setAttribute('position', quad.attributes.position)
  geometry.setIndex(quad.index)
  function attribute(name) {
    const attr = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    geometry.setAttribute(name, attr.setUsage(T.DynamicDrawUsage))
    return attr
  }
  const spot = attribute('spot'), motion = attribute('motion')
  // Write only the actual bead / broken crest to depth, so the subsequent
  // ocean pass can still draw water all the way up to its outline.
  const mesh = new T.Mesh(geometry, new T.ShaderMaterial({
    uniforms, vertexShader: vertex, fragmentShader: fragment, side: T.DoubleSide,
  }))
  mesh.name = 'paddle-splash'
  mesh.layers.set(1)
  mesh.visible = mesh.frustumCulled = false
  mesh.raycast = () => {}
  scene.add(mesh)
  let count
  function begin() {
    count = 0
  }
  function wheel(o, flow, clock) {
    const omega = o.userData.speed, speed = abs(omega)
    if (speed < 0.055 || count >= capacity) return
    const { beach, depth } = flow
    const { x, y, z } = o.position
    const size = o.scale.x, hub = y + 0.6 * size
    const c = cos(o.rotation.y), s = sin(o.rotation.y)
    const center = beach.index(x, z)
    const level = (beach.water[center] - hub) / size
    if (abs(level) >= 1.137 || depth[center] < 0.025) return

    const angle = o.getObjectByName('rotor').rotation.x
    const sign = Math.sign(omega), lanes = mobile ? 6 : 12
    const strength = min(1, speed * size * 1.3, (1.137 - abs(level)) * 6)
    const contact = sqrt(1.137 ** 2 - level ** 2)
    // One sample per strip across the paddle. Compute the angular distance
    // travelled since each blade crossed the local waterline, so the beads
    // follow the actual rotor even when it reverses or time is paused.
    for (let side = -1; side <= 1; side += 2) {
      const lifting = side !== sign
      for (let i = 0; i < lanes; i++) {
        const a = fraction(i * 0.618 + 0.41), b = fraction(i * 0.391 + 0.79)
        const axial = ((i + a) / lanes - 0.5) * 0.91 * size
        const cx = x + c * axial, cz = z - s * axial
        const k = beach.index(cx + s * side * contact * size, cz + c * side * contact * size)
        if (depth[k] < 0.02) continue
        const line = beach.water[k]
        const radius = (1.015 + 0.122 * b) * size
        const h = (line - hub) / radius
        if (abs(h) >= 1) continue
        const crossing = side * acos(h)
        // Generate a bead on the trailing face rather than inside the board.
        const face = lifting ? -0.057 : 0.046
        const phase = fraction((sign * (angle - crossing) + face) / pitch) * pitch
        const delay = lifting ? (0.055 + 0.27 * a) * strength : 0
        for (let turn = phase; turn < delay + 0.74 * speed; turn += pitch) {
          if (count >= capacity) return
          // Water clings to the rising board briefly, then departs along
          // the tangent. The descending board pushes a short spray upward.
          const theta = crossing + sign * min(turn, delay)
          const t = max(0, (turn - delay) / speed)
          const rim = radius * sin(theta)
          const up = lifting ? -omega * rim : strength * (0.72 + b * 1.26)
          const along = omega * radius * cos(theta) * (lifting ? 0.91 : -0.64)
          const across = (a - 0.5) * strength * 1.17
          const vx = s * along + c * across, vz = c * along - s * across
          const height = hub + radius * cos(theta) - line
          const px = cx + s * rim + vx * t, pz = cz + c * rim + vz * t
          const py = line + height + (up - 0.5 * gravity * t) * t
          const landing = beach.index(px, pz)
          if (depth[landing] <= 0.01) continue
          const surface = beach.water[landing]
          if (py > surface) {
            const r = (0.012 + 0.018 * b) * size * sqrt(strength)
            spot.setXYZW(count, px, py, pz, r)
            motion.setXYZW(count++, vx, up - gravity * t, vz, 0.75 + 0.23 * sin(clock * 7 + i))
          } else if (i % 3 === 1 && t > 0) {
            const flight = (up + sqrt(max(0, up * up + 2 * gravity * (height + line - surface)))) / gravity
            const age = (t - flight) / 0.32
            if (age < 0 || age >= 1) continue
            const radius = (0.042 + age * 0.17) * size * strength
            const x = px + (t - flight) * (flow.vx[landing] - vx)
            const z = pz + (t - flight) * (flow.vz[landing] - vz)
            const wake = beach.index(x, z)
            if (depth[wake] < 0.018) continue
            spot.setXYZW(count, x, beach.water[wake] + 0.018, z, -radius)
            motion.setXYZW(count++, 0, 0, 0, age - 1)
          }
        }
      }
    }
  }
  // Reconstruct the positions of the tips at the instant each droplet
  // left the sheet. Older drops keep falling while the next blade arrives.
  function scatter(hit, clock) {
    const { wheel, axial, lip, side } = hit
    const { x, y, z } = wheel.position
    const c = cos(wheel.rotation.y), s = sin(wheel.rotation.y)
    const radius = 1.137 * wheel.scale.x, hub = y + 0.6 * wheel.scale.x
    const angle = wheel.getObjectByName('rotor').rotation.x, omega = wheel.userData.speed
    const force = sqrt(hit.strength)
    const lanes = Math.ceil((mobile ? 10 : 24) * force)
    for (let i = 0; i < lanes && count < capacity; i++) {
      const frame = clock * 2.2 + 0.618 * i, t = fraction(frame) / 2.2
      const seed = i * 2.4 + Math.floor(frame) * 1.87
      const phase = (angle - omega * t) * side
      const a = phase + Math.floor((PI / 2 - phase) / pitch) * pitch - (i % 2) * pitch
      const start = hub + radius * cos(a)
      if (start >= lip) continue
      const rim = radius * sin(a) * side
      const up = (0.34 + 0.83 * sin(3 * seed)) * force - omega * rim * 0.29
      const py = start + (up - 0.5 * gravity * t) * t
      if (py <= hit.y) continue
      const across = 0.81 * cos(seed) * force, outward = (0.74 + 0.54 * sin(seed)) * force * side
      const vx = c * across + s * outward, vz = c * outward - s * across
      const lane = axial + 0.11 * cos(seed)
      const px = x + c * lane + s * rim + vx * t, pz = z - s * lane + c * rim + vz * t
      spot.setXYZW(count, px, py, pz, (0.018 + 0.009 * sin(seed)) * force)
      motion.setXYZW(count++, vx, up - gravity * t, vz, 0.9)
    }
  }
  // A continuous jet has no paddle phase. Stagger the launches and choose
  // each trajectory once per flight, keeping it unchanged between frames.
  function impact(hit, flow, clock) {
    if (!hit || !(hit.strength > 0.01) || count >= capacity) return
    if (hit.wheel) scatter(hit, clock)
    const { x, y, z } = hit
    const { beach, depth } = flow
    const k = beach.index(x, z)
    if (depth[k] < 0.007) return
    const force = sqrt(min(1, hit.strength))
    const drops = Math.ceil(force * (mobile ? 4 : 7))
    for (let i = 0; i < drops && count < capacity; i++) {
      const frame = clock * 4.6 + 0.618 * i
      const angle = 2.4 * i + Math.floor(frame) * 1.87
      const up = (1.47 + 0.39 * sin(3.1 * angle)) * force
      const t = fraction(frame) * 2 * up / gravity
      const speed = (0.82 + 0.37 * cos(4.3 * angle)) * force
      const px = x + (0.047 + speed * t) * cos(angle), pz = z + (0.047 + speed * t) * sin(angle)
      const r = (0.016 + 0.006 * sin(angle)) * force
      spot.setXYZW(count, px, y + (up - 0.5 * gravity * t) * t, pz, r)
      motion.setXYZW(count++, speed * cos(angle), up - gravity * t, speed * sin(angle), 0.89)
    }
    for (let i = 0; i < 2 && count < capacity; i++) {
      const age = fraction(clock * 1.7 + i * 0.5)
      const px = x + flow.vx[k] * age * 0.22, pz = z + flow.vz[k] * age * 0.22
      const wake = beach.index(px, pz)
      if (depth[wake] < 0.012) continue
      spot.setXYZW(count, px, beach.water[wake] + 0.016, pz, -(0.12 + age * 0.39) * force)
      motion.setXYZW(count++, 0, 0, 0, (age - 1) * 0.89)
    }
  }
  function end() {
    geometry.instanceCount = count
    mesh.visible = count > 0
    if (count) spot.needsUpdate = motion.needsUpdate = true
  }
  return { begin, wheel, impact, end }
}
