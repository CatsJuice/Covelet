import * as T from 'three'
import { N, HALF, STEP, SPAN, clamp } from './terrain.js'

// The two moving normal layers are advected by measured horizontal velocity.
// They blend across a wrap so a change of current never resets the whole sea.
const waves = /*glsl*/ `
uniform sampler2D motionField;
uniform float swell;
uniform float river;
uniform float sunset;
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
  wPos=vec3(p.x,y,p.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(wPos,1.);
}
`
const frag = /*glsl*/ `
uniform sampler2D sceneCopy;
uniform sampler2D mirror;
uniform mat4 mirrorMatrix;
uniform vec3 eye;
uniform vec2 resolution;
uniform vec2 scale;
uniform vec4 ripples[5];
varying float energy;
vec2 sampleSlope(vec2 p, float t){
  vec2 a=texture2D(noiseMap,(p*vec2(3.9,6.7)+vec2(t*.81,-t*2.5))/256.).rg;
  vec2 b=texture2D(noiseMap,(p.yx*vec2(12.4,6.3)-vec2(t*2.86,t*.35))/256.).ra;
  vec2 c=texture2D(noiseMap,(p*vec2(1.07,1.55)-vec2(t*.22,t*.66))/256.).ga;
  return (a-.5)*.42+(b-.5)*.18+(c-.5)*.47;
}
void main(){
  vec2 p=wPos.xz;
  vec4 f=texture2D(field,fieldUv(p));
  float depth=wPos.y-f.r;
  if(f.a<.18 || depth<-.005)discard;
  float t=clock;
  vec2 v=velocity(p);
  float speed=min(1.6,length(v));
  float seaFactor=openSea(p);
  float phase=fract(t*.53);
  float blend=abs(phase-.5)*2.;
  vec2 a=p-v*(phase-.5)*.75;
  vec2 b=p-v*(fract(phase+.5)-.5)*.75;
  vec2 slope=mix(sampleSlope(a,t),sampleSlope(b,t),blend);
  float disturbance=0.;
  for(int i=0;i<5;i++){
    vec2 d=p-ripples[i].xy;
    float age=t-ripples[i].z;
    float dr=length(d);
    if(age<0. || age>2.5 || dr>4.)continue;
    float wave=dr-age*1.47;
    float ring=exp(-wave*wave*13.)*(1.-smoothstep(.05,2.5,age))*ripples[i].w;
    disturbance+=cos(26.*wave)*ring;
    slope+=sin(26.*wave)*ring*.36*d/(.001+dr);
  }
  slope*=.46+.56*energy+.31*speed;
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
  vec3 color=bed*transmit+scatter*(1.-transmit);
  vec3 normal=normalize(vec3(slope.x,1.,slope.y));
  vec3 ray=reflect(-eye,normal);
  float fresnel=.026+.72*pow(1.-max(0.,dot(normal,eye)),4.);
  vec4 projected=mirrorMatrix*vec4(p.x,-f.b,p.y,1.);
  vec2 reflectionUv=projected.xy/projected.w*.5+.5;
  vec4 reflection=texture2D(mirror,reflectionUv+scale*(slope*.86));
  vec3 sky=mix(vec3(.51,.83,1.),vec3(1.,.54,.32),sunset);
  vec3 reflected=mix(sky,reflection.rgb,reflection.a);
  color=mix(color,reflected,below*clamp(fresnel+.31*reflection.a+.024,0.,.82));
  // Long bands of sun glints break into small highlights, not solid white paint.
  vec3 sun=normalize(vec3(-eye.x+.22,.72,-eye.z-.17));
  float spec=pow(max(0.,dot(ray,sun)),465.);
  float fleck=smoothstep(.735,.94,noise2d(q*vec2(13.,18.)+vec2(.7,-2.2)*t));
  color+=mix(vec3(1.,.987,.88),vec3(1.,.68,.41),sunset)*below*(spec*.30+fleck*spec*1.4+.06*disturbance);
  float grain=noise2d(p*19.+slope*.62+vec2(-t*.43,t*.76));
  float foamy=noise2d(p*4.9+slope*.28+vec2(-t*.4,t*1.19));
  float chop=mix(noise2d(a*vec2(15.,3.7)),noise2d(b*vec2(15.,3.7)),blend);
  float edge=depth+.042*(foamy-.5)+.017*(grain-.5);
  float washed=seaFactor*swell;
  float shore=(1.-smoothstep(.015,.056,edge))*(.13+.9*washed);
  float wavePhase=t*1.16+9.7*depth+1.9*n;
  float line=abs(sin(wavePhase*.5));
  float wavelet=(1.-smoothstep(.0,.36,line))*(1.-smoothstep(.09,.49,depth))*washed;
  float foam=smoothstep(.45,.8,foamy*.52+.48*grain+.49*wavelet+.22*shore);
  float curl=wavelet*(.25+.75*foam);
  float streak=smoothstep(.66,.95,chop)*smoothstep(.13,1.52,speed)*.33;
  float roller=rush*smoothstep(.13,.36,f.b)*seaFactor;
  float crest=smoothstep(.3,.71,.6*grain+.41*foamy+roller*.26);
  float bubbles=max(shore*(.52+.48*foam),curl)+streak+max(0.,disturbance)*.32+roller*(.08+.76*crest);
  color=mix(color,vec3(.945,1.,.968),clamp(bubbles,0.,.96));
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
}
`

export function createOcean(beach, base, common, ground) {
  const field = base.field.value
  const flowData = new Uint8Array(N * N * 4)
  const motion = new T.DataTexture(flowData, N, N)
  motion.minFilter = motion.magFilter = T.LinearFilter
  const waterScene = new T.Scene()
  const mirrorCamera = new T.OrthographicCamera()
  const mirrored = new T.WebGLRenderTarget(580, 360)
  const size = new T.Vector2(),
    look = new T.Vector3(),
    bg = new T.Color()
  const rings = Array.from({ length: 5 }, () => new T.Vector4(0, 0, -10, 0))
  const uniforms = {
    ...base,
    motionField: { value: motion },
    sceneCopy: { value: null },
    mirror: { value: mirrored.texture },
    mirrorMatrix: { value: new T.Matrix4() },
    eye: { value: new T.Vector3() },
    resolution: { value: size },
    scale: { value: new T.Vector2() },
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
  const sea = new T.Mesh(new T.PlaneGeometry(SPAN, SPAN, N - 1, N - 1).rotateX(-Math.PI / 2), mat)
  waterScene.add(sea)
  // One extra border of large quads continues the exact last row of the map,
  // including its banks. Never ring the upper end of the river with ocean.
  const outerPos = [],
    indices = [],
    inside = []
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < N; i++) {
      const along = i * STEP - HALF
      const idx = outerPos.length / 3
      for (const scale of [1, 6]) {
        const x = [along, HALF, -along, -HALF][side]
        const z = [-HALF, along, HALF, -along][side]
        outerPos.push(x * scale, 0, z * scale)
        inside.push(beach.index(x, z))
      }
      if (i > 0) indices.push(idx - 2, idx, idx - 1, idx, idx + 1, idx - 1)
    }
  }
  const outer = new T.BufferGeometry()
  outer.setAttribute('position', new T.Float32BufferAttribute(outerPos, 3))
  outer.setIndex(indices)
  const extension = new T.Mesh(outer, mat)
  waterScene.add(extension)
  const land = new T.Mesh(outer.clone(), ground.material)
  land.receiveShadow = true
  ground.parent.add(land)
  function updateBorder() {
    const pos = land.geometry.attributes.position
    for (let i = 0; i < inside.length; i++) pos.setY(i, beach.h[inside[i]])
    pos.needsUpdate = true
    land.geometry.computeVertexNormals()
    land.visible = beach.coast === 3
    uniforms.river.value = land.visible ? 1 : 0
  }
  let nextRing = 0,
    copy = null,
    dirty = true,
    reflectionAt = -1
  function ripple(x, z, power = 1) {
    rings[nextRing++ % rings.length].set(x, z, base.clock.value, power)
  }
  const half = T.DataUtils.toHalfFloat
  function update(flow) {
    const { depth, vx, vz } = flow
    const { h, water, wet, packed } = beach
    const f = field.image.data
    for (let i = 0, k = 0; i < h.length; i++, k += 4) {
      const waterHere = depth[i] > 0.001
      let value = water[i]
      if (!waterHere) {
        // Expand the surface one cell past the shoreline. Depth testing
        // cuts out the true sloping bank without a staircase at cell edges.
        let sum = 0,
          n = 0
        if (depth[i - 1] > 0.001) {
          sum += water[i - 1]
          n++
        }
        if (depth[i + 1] > 0.001) {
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
      } else f[k + 3] = 0x3c00
      f[k] = half(h[i])
      f[k + 1] = half(wet[i] + packed[i] / 525)
      f[k + 2] = half(value)
      flowData[k] = clamp(128 + vx[i] * 48, 0, 255)
      flowData[k + 1] = clamp(128 + vz[i] * 48, 0, 255)
    }
    motion.needsUpdate = field.needsUpdate = true
  }
  function render(renderer, scene, camera, overlays) {
    const clock = base.clock.value
    renderer.getDrawingBufferSize(size)
    if (!copy || size.x !== copy.image.width || size.y !== copy.image.height) {
      copy?.dispose()
      copy = new T.FramebufferTexture(size.x, size.y)
      copy.magFilter = copy.minFilter = T.LinearFilter
      uniforms.sceneCopy.value = copy
      mirrored.setSize(640, Math.min(940, Math.round((640 * size.y) / size.x)))
      dirty = true
    }
    camera.getWorldDirection(look)
    uniforms.eye.value.copy(look).negate()
    uniforms.scale.value.set(1 / (camera.right - camera.left), 1 / (camera.top - camera.bottom))
    renderer.render(scene, camera)
    renderer.copyFramebufferToTexture(copy)
    if (dirty || clock - reflectionAt > 0.23) {
      reflectionAt = clock
      dirty = false
      mirrorCamera.copy(camera)
      mirrorCamera.position.y *= -1
      mirrorCamera.up.set(0, -1, 0)
      look.y *= -1
      mirrorCamera.lookAt(look.add(mirrorCamera.position))
      mirrorCamera.updateMatrixWorld()
      uniforms.mirrorMatrix.value.multiplyMatrices(
        mirrorCamera.projectionMatrix,
        mirrorCamera.matrixWorldInverse,
      )
      ground.visible = land.visible = false
      for (const o of scene.children) if (o.userData.underwater) o.visible = false
      renderer.setRenderTarget(mirrored)
      renderer.getClearColor(bg)
      renderer.setClearColor(0, 0)
      renderer.render(scene, mirrorCamera)
      renderer.setClearColor(bg, 1)
      renderer.setRenderTarget(null)
      for (const o of scene.children) if (o.userData.underwater) o.visible = true
      ground.visible = true
      land.visible = beach.coast === 3
    }
    renderer.autoClear = false
    renderer.render(waterScene, camera)
    if (overlays.children.some((o) => o.visible)) renderer.render(overlays, camera)
    renderer.autoClear = true
  }
  return {
    update,
    render,
    updateBorder,
    ripple,
    uniforms,
    invalidate() {
      dirty = true
    },
  }
}
