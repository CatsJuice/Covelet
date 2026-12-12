import { startGame } from './main.js'

if (import.meta.env.PROD && location.protocol !== 'file:' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((error) => console.warn('离线缓存不可用', error))
}

const prefix = 'covelet.1.'
const slots = new Map()
let warned = false
const storage = {
  read(key) {
    if (slots.has(key)) return slots.get(key)
    try {
      return JSON.parse(localStorage.getItem(prefix + key))
    } catch {
      return undefined
    }
  },
  write(key, value) {
    slots.set(key, value)
    try {
      localStorage.setItem(prefix + key, JSON.stringify(value))
    } catch {
      if (!warned) warn('浏览器存储空间不足，进度暂时只保留在本页')
      warned = true
    }
  },
}

function warn(message) {
  const note = document.getElementById('toast')
  note.textContent = message
  note.classList.add('show')
  setTimeout(() => note.classList.remove('show'), 4000)
}

try {
  const { capturePhoto, toast } = startGame({ storage })
  document.getElementById('photo').addEventListener('click', () => {
    try {
      const shot = capturePhoto()
      if (!shot) return
      const link = document.createElement('a')
      link.download = '潮汐小筑-' + shot.beach + '-' + Date.now() + '.png'
      link.href = shot.data
      link.click()
      toast('照片已生成')
    } catch {
      toast('未能生成照片，请重试')
    }
  })
} catch (error) {
  document.body.textContent = '海滩需要 WebGL 2 才能打开，请在浏览器里启用硬件加速后刷新。'
  throw error
}
