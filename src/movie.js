import { playbackFps } from './timelapse.js'

function player(frames) {
  // Escape markup before embedding the JSON in the standalone document.
  const data = JSON.stringify(frames).replace(/</g, '\\u003c')
  return new Blob(
    [
      `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>潮汐小筑 · 延时摄影</title>
<style>
body{margin:0;background:#103440;color:#ffefcc;font:16px system-ui;text-align:center}
main{display:grid;align-content:center;gap:1em;min-height:100vh}
img{width:100%;height:77vh;object-fit:contain}
div{display:flex;justify-content:center;align-items:center;gap:1em}
input{width:min(60vw,600px);accent-color:#f4bb65}
button{font:inherit;border:0;border-radius:2em;padding:.4em 1em;color:#103440;background:#ffdfab}
</style>
<main><img alt="潮汐小筑 · 延时摄影"><div><button>暂停</button><input type="range" aria-label="播放位置" min="0" max="${frames.length - 1}" value="0"></div></main>
<script>
const frames=${data}, picture=document.querySelector('img'), seek=document.querySelector('input'), button=document.querySelector('button')
let playing=true
function show(i){seek.value=i;picture.src=frames[i]}
function pause(value){playing=!value;button.textContent=value?'播放':'暂停'}
show(0)
seek.oninput=()=>{pause(true);show(+seek.value)}
button.onclick=()=>pause(playing)
setInterval(()=>{if(playing)show((+seek.value+1)%frames.length)},1000/${playbackFps})
</script>
</html>`,
    ],
    { type: 'text/html;charset=utf-8' },
  )
}

function decode(url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = url
  })
}

async function encode(frames) {
  const mimeType = ['video/webm;codecs=vp8', 'video/mp4', 'video/webm'].find((type) =>
    MediaRecorder.isTypeSupported(type),
  )
  if (!mimeType) throw new Error('No supported recording format')
  const canvas = document.createElement('canvas')
  let image = await decode(frames[0])
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d', { alpha: false })
  const stream = canvas.captureStream(playbackFps * 2)
  try {
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2300000 })
    const chunks = []
    let failed = false
    const ended = new Promise((resolve) => {
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data)
      }
      recorder.onerror = () => {
        failed = true
        resolve()
      }
      recorder.onstop = resolve
    })
    recorder.start()
    const start = performance.now()
    for (let i = 0; i < frames.length; i++) {
      if (failed || recorder.state === 'inactive') throw new Error('Recording interrupted')
      context.drawImage(image, 0, 0)
      // Decode one frame ahead rather than retaining hundreds of bitmaps.
      const delay = Math.max(
        1000 / (2 * playbackFps),
        start + ((i + 1) * 1000) / playbackFps - performance.now(),
      )
      const wait = new Promise((resolve) => setTimeout(resolve, delay))
      if (i + 1 < frames.length) image = await decode(frames[i + 1])
      await wait
    }
    recorder.stop()
    await ended
    if (failed || !chunks.length) throw new Error('Empty recording')
    return new Blob(chunks, { type: mimeType })
  } finally {
    for (const track of stream.getTracks()) track.stop()
  }
}

export async function downloadMovie(frames) {
  if (!frames.length) throw new Error('没有可导出的画面')
  const snapshot = frames.slice()
  let blob
  try {
    blob = await encode(snapshot)
  } catch {
    blob = player(snapshot)
  }
  const ext = blob.type.startsWith('text/') ? 'html' : blob.type.startsWith('video/mp4') ? 'mp4' : 'webm'
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = '潮汐小筑-延时摄影-' + Date.now() + '.' + ext
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  return ext
}
