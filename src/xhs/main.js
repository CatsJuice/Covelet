import { startGame } from '../main.js'
import './style.css'
import { getVersion, bindAlbumButton } from './bridge.js'
import { installLayout } from './layout.js'
import { createMonitor } from './quality.js'
import { openStorage } from './storage.js'

const shore = document.getElementById('shore')
const progress = document.getElementById('progress')
const retry = document.getElementById('retry')
let resumeGame
retry.addEventListener('click', () => {
  if (resumeGame) resumeGame()
  else location.reload()
})

function status(message, failed = false, resume) {
  resumeGame = resume
  retry.textContent = resume ? '继续游戏' : '重新打开'
  shore.hidden = !message
  progress.textContent = message || ''
  retry.hidden = !failed
  document.getElementById('hint-load').hidden = failed
}

function fail(error) {
  console.error(error)
  status(/WebGL|context/i.test(error?.message)
    ? '这台设备暂时无法开启 WebGL 2，请更新小红书或换一台设备。'
    : '海滩画面未能加载，请重试。', true)
}

async function launch() {
  const miniTool = window.xhs?.miniTool
  const version = await getVersion(window.xhs)
  installLayout(miniTool, version)
  status('正在读取海滩进度…')
  let toast, pending
  const storage = await openStorage(miniTool, version, (message) => {
    if (toast) toast(message, 4500)
    else pending = message
  })
  status('正在铺沙，准备潮水…')
  // Paint the static shore before the first terrain and shader work.
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))
  const game = startGame({
    xhs: true,
    storage,
    shouldReduce: createMonitor(),
    status,
    fail,
  })
  toast = game.toast
  bindAlbumButton(document.getElementById('photo'), miniTool, version, game)
  if (pending) toast(pending, 4500)
}
launch().catch(fail)
