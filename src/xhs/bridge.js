// The final three digits identify the build, not the app version.
function clientVersion(options) {
  const value = options?.miniToolEnv?.buildVersion
  if (!['number', 'string'].includes(typeof value) || !/^[1-9]\d{6,}$/.test(String(value))) return 0
  const build = Number(value)
  return Number.isSafeInteger(build) ? Math.floor(build / 1000) : 0
}

export async function withTimeout(task, ms) {
  let timer
  try {
    return await Promise.race([
      task,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('小红书客户端响应超时')), ms)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export async function getVersion(xhs) {
  const version = clientVersion(xhs?.launchOptions)
  if (version || typeof xhs?.miniTool?.getLaunchOptions !== 'function') return version
  try {
    return clientVersion(await withTimeout(xhs.miniTool.getLaunchOptions(), 2000))
  } catch {
    return 0
  }
}

export function bindAlbumButton(button, tool, version, { capturePhoto, toast }) {
  let saving = false
  button.addEventListener('click', async (event) => {
    if (!event.isTrusted || saving) return
    if (!(version >= 9420) || typeof tool?.saveImageToPhotosAlbum !== 'function') {
      toast('当前环境不支持保存照片，请在新版小红书中打开')
      return
    }
    saving = true
    try {
      // Pass the PNG directly, before any await can lose the user's gesture.
      const shot = capturePhoto()
      if (!shot) return
      const request = tool.saveImageToPhotosAlbum({ filePath: shot.data })
      const result = await withTimeout(request, 60000)
      if (result?.errMsg !== 'saveImageToPhotosAlbum:ok') throw new Error('Photo save not confirmed')
      toast('照片已保存到相册')
    } catch {
      toast('未能确认照片已保存，请检查相册权限', 3500)
    } finally {
      saving = false
    }
  })
}
