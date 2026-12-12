import { downloadMovie } from './movie.js'
import { maxFileSize } from './blueprint.js'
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
      return true
    } catch {
      if (!warned) warn('浏览器存储空间不足，进度暂时只保留在本页')
      warned = true
      return false
    }
  },
}

function warn(message) {
  const note = document.getElementById('toast')
  note.textContent = message
  note.classList.add('show')
  setTimeout(() => note.classList.remove('show'), 4000)
}

const files = {
  downloadMovie,
  save(text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = '潮汐小筑-蓝图-' + Date.now() + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  },
  pick(accept, fail) {
    const picker = document.createElement('input')
    picker.type = 'file'
    picker.accept = '.json,application/json'
    picker.onchange = async () => {
      const file = picker.files[0]
      if (!file) return
      try {
        if (file.size > maxFileSize) throw new Error('file size')
        accept(await file.text())
      } catch {
        fail()
      }
    }
    picker.click()
  },
}

try {
  const { capturePhoto, toast } = startGame({ storage, files })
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
