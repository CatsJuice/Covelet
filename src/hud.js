import { playbackFps } from './timelapse.js'
import { catalog, category } from './catalog.js'
import { art, icon } from './icons.js'
import { beaches, presets } from './presets.js'

export const tools = [
  ['sand', '堆沙', '按住或拖动，堆起沙丘'],
  ['dig', '挖沙', '拖出水沟，挖通海边就能引水'],
  ['smooth', '整地', '抹平沙面、耙出条纹或压实沙堆'],
  ['tower', '塔楼', '点击放置，水上自动加沙基'],
  ['wall', '城墙', '拖动拉出城墙，也可以单击放置'],
  ['gate', '拱门', '按 R 旋转，点击放置'],
  ['water', '玩水', '倒水、架桥、升降水闸或放一艘小船'],
  ['decor', '装饰', '放置装饰，小旗和贝壳也能放上塔楼'],
  ['erase', '移除', '点击要拿走的建筑或装饰'],
]
export const ornaments = [
  ['shell', '贝壳'],
  ['flag', '小旗'],
  ['palm', '椰树'],
  ['umbrella', '阳伞'],
  ['crab', '螃蟹'],
  ['grass', '花草'],
  ['reeds', '香蒲'],
  ['rock', '礁石'],
  ['wood', '浮木'],
  ['flower', '小花'],
  ['pebbles', '石子'],
]
export const brushTools = new Set(['sand', 'dig', 'smooth'])
const minScale = 70
const maxScale = 100
const scaleStep = 5

export function normalizeUiScale(value) {
  if (!Number.isFinite(value)) return 90
  return Math.min(maxScale, Math.max(minScale, Math.round(value / scaleStep) * scaleStep))
}

// A Duo-style status column occupies only the upper corner. Keep both
// insets on short/wide phones and on displays with ordinary side cutouts.
export function hasStatusColumn(width, height, left, right) {
  return (
    height >= 420 && width / height <= 5 / 3 && Math.min(left, right) === 0 && Math.max(left, right) >= 64
  )
}

const el = (id) => document.getElementById(id)
const round = (name, tip, id = name) => `<button type="button" id="${id}" class="circle paper"
    data-tip="${tip}" aria-label="${tip}">${icon(name)}</button>`

export function createHUD(state, actions) {
  const hud = el('hud')
  hud.innerHTML = `
    <div class="row left top">
      <button class="location paper" id="where" aria-label="选择场景" data-tip="切换场景">
        ${art('island')}
        <span><b><span id="place"></span>${icon('down')}</b>
        <small>${icon('wave')}<span id="tide"></span></small></span>
      </button>
      <div id="navigation" class="paper">
        <button id="travel" aria-pressed="false" data-tip="拖动画面或点击居中 · G">${icon('travel')}移动</button>
        <button id="atlas" data-tip="打开地图，点击前往 · M">${icon('atlas')}全图</button>
      </div>
    </div>
    <div class="row top right">
      <button id="stars" class="paper" data-tip="寻找海星" aria-label="寻找海星">
        ${art('star')}<b id="found"></b><span>/ 5</span>
      </button>
      ${round('photo', '保存无界面照片')}
      ${round('sound', '关闭声音')}
      ${round('settings', '设置')}
      <div id="timebar" class="paper">
        <button id="pause" aria-label="暂停时间"></button>
        <button id="speed" data-tip="切换模拟速度" aria-label="切换模拟速度"></button>
        <i></i>
        <button id="weather" data-tip="天气与昼夜" aria-label="天气与昼夜"></button>
        <button id="overhead" data-tip="俯视或返回 · V" aria-label="俯视或返回">${icon('overhead')}</button>
        <button id="studio" data-tip="镜头、流向与延时摄影" aria-label="镜头、流向与延时摄影">${icon('studio')}</button>
      </div>
    </div>
    <div id="lower">
      <div class="row left bottom">
        ${round('undo', '撤销  ⌘ Z')}${round('redo', '重做  ⇧ ⌘ Z')}
      </div>
      <div class="row bottom right">
        ${round('home', '复位视角  F')}${round('help', '操作指南')}
      </div>
      <div id="dock">
        <div id="options"></div>
        <nav class="paper" aria-label="建造工具">${tools
          .map(
            ([key, title, tip], i) => `
          <button class="tool" data-tool="${key}" data-tip="${tip} · ${i + 1}" aria-label="${title}">
            ${art(key)}<span>${title}</span>
          </button>`,
          )
          .join('')}</nav>
      </div>
    </div>
    <div id="marquee" hidden></div>
    <div id="toast" role="status"></div><div id="hint" role="tooltip"></div>
    <dialog aria-labelledby="heading" id="modal"></dialog>
    <div id="flash"></div>`

  const dock = el('dock'),
    modal = el('modal'),
    tooltip = el('hint')
  function scaleControls(value) {
    hud.style.setProperty('--ui-scale', value / 100)
    const progress = ((value - minScale) * 100) / (maxScale - minScale)
    modal.style.setProperty('--scale-progress', progress + '%')
  }
  scaleControls(state.uiScale)
  modal.addEventListener('input', (e) => {
    if (e.target.id !== 'uiScale') return
    const value = normalizeUiScale(e.target.valueAsNumber)
    scaleControls(value)
    el('uiScaleValue').value = value + '%'
    e.target.setAttribute('aria-valuetext', value + '%')
    actions.tune('uiScale', value)
  })
  const section = (title, html) => `<header><h2 id="heading">${title}</h2>
    <button aria-label="关闭" data-action="close">${icon('close')}</button></header>${html}`
  let toastTimer,
    hintTimer,
    lastHintTime = 0
  function toast(message, ms = 1800) {
    const note = el('toast')
    note.textContent = message
    note.classList.add('show')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => note.classList.remove('show'), ms)
  }
  function hideHint() {
    if (tooltip.classList.contains('show')) lastHintTime = performance.now()
    clearTimeout(hintTimer)
    tooltip.classList.remove('show')
  }
  function updateInsets() {
    hideHint()
    if (document.documentElement.classList.contains('xhs')) return
    const style = getComputedStyle(hud)
    const left = parseFloat(style.left),
      right = parseFloat(style.right)
    // iOS 27.2 can reserve the status column outside the web view.
    // Only reclaim an inset inside it. Sizing to outerWidth clips the game.
    hud.classList.toggle('status-column', hasStatusColumn(innerWidth, innerHeight, left, right))
  }
  updateInsets()
  if (typeof ResizeObserver === 'function') new ResizeObserver(updateInsets).observe(hud)
  window.addEventListener('resize', updateInsets)
  window.addEventListener('pageshow', updateInsets)
  hud.addEventListener('pointerover', (event) => {
    if (event.pointerType !== 'mouse' || modal.open) return
    const btn = event.target.closest('[data-tip]')
    if (!btn || btn.disabled || btn.contains(event.relatedTarget)) return
    hideHint()
    hintTimer = setTimeout(
      () => {
        const rect = btn.getBoundingClientRect()
        tooltip.textContent = btn.dataset.tip
        const safe = hud.getBoundingClientRect()
        const width = tooltip.offsetWidth
        const x = rect.left + (rect.width - width) / 2 - safe.left
        tooltip.style.left = Math.max(8, Math.min(safe.width - width - 8, x)) + 'px'
        let y = rect.top < innerHeight / 2 ? rect.bottom + 14 : rect.top - tooltip.offsetHeight - 14
        if (dock.contains(btn)) y = dock.getBoundingClientRect().top - tooltip.offsetHeight - 12
        tooltip.style.top = Math.max(8, Math.min(safe.height - tooltip.offsetHeight - 8, y - safe.top)) + 'px'
        tooltip.classList.add('show')
      },
      performance.now() - lastHintTime < 350 ? 25 : 490,
    )
  })
  hud.addEventListener('pointerout', (event) => {
    const btn = event.target.closest('[data-tip]')
    if (btn && !btn.contains(event.relatedTarget)) hideHint()
  })
  document.addEventListener('pointerdown', hideHint)

  function options() {
    const tool = state.moving ? 'travel' : state.tool
    el('travel').setAttribute('aria-pressed', !!state.moving)
    const chip = (tag, i, title, chosen) =>
      `<button data-${tag}="${i}" class="chip" aria-pressed="${chosen}">${title}</button>`
    const special = !state.moving && state.special
    const size =
      special ||
      (tool === 'water' && state.water === 'pour') ||
      brushTools.has(tool) ||
      ['tower', 'wall', 'gate'].includes(tool)
    let html = ''
    if (tool === 'smooth')
      html = [
        ['smooth', '抹平'],
        ['rake', '耙纹'],
        ['press', '压实'],
        ['fortify', '湿沙加固'],
      ]
        .map(([key, label]) => chip('grade', key, label, state.grade === key))
        .join('')
    if (tool === 'water') {
      html =
        [
          ['boat', '放船'],
          ['bridge', '架桥'],
          ['sluice', '水闸'],
          ['pour', '倒水'],
          ['leaves', '撒叶'],
        ]
          .map(([key, label]) => chip('river', key, label, state.water === key))
          .join('') +
        '<i></i><button class="chip wave" data-action="wave" data-tip="从外海发起一阵浪涌">' +
        icon('wave') +
        '造浪</button>'
    }
    if (tool === 'tower')
      html = ['圆塔', '尖塔', '旗塔', '主堡']
        .map((label, i) => chip('style', i, label, state.tower === i))
        .join('')
    if (tool === 'decor')
      html = (state.found === 5 ? [...ornaments, ['star', '海星']] : ornaments)
        .map(([key, label]) => chip('deco', key, label, state.decor === key))
        .join('')
    const groupButton = '<button class="chip" data-action="group">框选</button>'
    if (category[tool]) {
      const more = `<button class="chip more" data-action="catalog">${icon('plus')}${category[tool]}</button>`
      if (special)
        html = `<button class="chip" data-action="basic">返回</button><button class="chip" aria-pressed="true" data-action="catalog">${special[1]}</button>`
      else html = more + '<i></i>' + html
    }
    if (tool === 'tower' || tool === 'travel') html += groupButton
    if (tool === 'group') {
      html = state.count
        ? `<b>已选 ${state.count} 件</b><button class="chip" data-action="copy" aria-pressed="${!!state.pasting}">复制</button>
          <button class="chip" data-action="rotate">${icon('rotate')}旋转</button>
          <button class="chip" data-action="group">重选</button>`
        : '<b>拖出选框</b>'
      html += '<button class="chip" data-action="done">完成</button>'
    }
    if (size && !(tool === 'smooth' && state.grade === 'fortify')) {
      if (html) html += '<i></i>'
      const k = brushTools.has(tool) || (tool === 'water' && !special) ? state.radius : state.scale
      html += ['小', '中', '大']
        .map(
          (label, i) =>
            `<button aria-label="${label}号" data-tip="${label}号" class="dot" data-size="${i}" aria-pressed="${k === i}"><span style="width:${9 + 5 * i}px;height:${9 + 5 * i}px"></span></button>`,
        )
        .join('')
    }
    if (
      special ||
      ['wall', 'tower', 'gate', 'decor'].includes(tool) ||
      (tool === 'water' && ['bridge', 'sluice'].includes(state.water))
    )
      html += `<i></i><button class="rotate" aria-label="旋转" data-action="rotate" data-tip="旋转  R">${icon('rotate')}</button>`
    el('options').classList.toggle('water-tools', tool === 'water' && !special && state.water !== 'pour')
    el('options').innerHTML = html ? `<div class="choices paper">${html}</div>` : ''
    dock
      .querySelectorAll('.tool')
      .forEach((btn) => btn.setAttribute('aria-pressed', btn.dataset.tool === tool))
    requestAnimationFrame(() => {
      el('options')
        .querySelector('.chip[aria-pressed=true]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
  }
  function clockControls() {
    const { speed, frozen, weather, time } = state
    const pause = el('pause')
    pause.innerHTML = icon(frozen ? 'play' : 'pause')
    pause.dataset.tip = frozen ? '继续时间 · P' : '暂停时间 · P'
    pause.setAttribute('aria-label', pause.dataset.tip)
    pause.setAttribute('aria-pressed', !!frozen)
    el('speed').textContent = speed + '×'
    const sky =
      weather === 'wind'
        ? 'wind'
        : weather !== 'sun'
          ? 'cloud'
          : time === 'day'
            ? 'sun'
            : time === 'dusk'
              ? 'sunset'
              : 'moon'
    el('weather').innerHTML = icon(sky)
    el('studio').classList.toggle('recording', actions.movie.recording)
    el('overhead').setAttribute('aria-pressed', state.camera === 'top')
  }
  function update() {
    clockControls()
    const { audio, found, coast, undo, redo } = state
    el('place').textContent = beaches[coast]
    el('undo').disabled = !undo.length
    el('redo').disabled = !redo.length
    el('found').textContent = found
    el('stars').classList.toggle('won', found === 5)
    el('stars').setAttribute('aria-label', '找到 ' + found + ' 只海星，共 5 只')
    const sound = el('sound')
    sound.dataset.tip = audio ? '关闭声音' : '打开声音'
    sound.setAttribute('aria-label', sound.dataset.tip)
    sound.innerHTML = icon(audio ? 'sound' : 'mute')
  }
  let replayTimer
  modal.addEventListener('close', () => clearInterval(replayTimer))
  function show(which) {
    clearInterval(replayTimer)
    modal.dataset.panel = which
    hideHint()
    const { coast, found } = state
    const notice = actions.storageNotice?.()
    const segmented = (title, key, choices) =>
      `<div class="tuning"><span>${title}</span><div>${choices.map(([value, label]) => `<button data-tune="${key}" data-value="${value}" aria-pressed="${state[key] === value}">${label}</button>`).join('')}</div></div>`

    const climate =
      segmented('天气', 'weather', [
        ['sun', '晴天'],
        ['rain', '小雨'],
        ['storm', '暴雨'],
        ['wind', '大风'],
      ]) +
      segmented('时段', 'time', [
        ['day', '晴午'],
        ['dusk', '晚霞'],
        ['night', '月夜'],
        ['glow', '荧光海'],
      ])
    const toggle = (key, title) =>
      `<button class="setting" role="switch" data-option="${key}" aria-checked="${state[key]}">${title}<span></span></button>`
    let html
    if (which === 'catalog') {
      const key = state.tool
      html = section(
        category[key],
        `<div class="catalog">${catalog[key]
          .map(
            (item, i) =>
              `<button data-special="${i}" aria-pressed="${state.special === item}"><b>${item[1]}</b><small>${item[2]}</small></button>`,
          )
          .join('')}</div>`,
      )
    } else if (which === 'weather') {
      html = section(
        '天气与昼夜',
        climate +
          `<p>暴雨会让上游涨水，低洼处也会积水。切到荧光海，轻触水面或放一艘小船试试。</p>
        ${toggle('arrows', '显示水流方向')}
        <button class="soft" data-action="settings">海浪、潮汐与冲刷</button>`,
      )
    } else if (which === 'studio') {
      const movie = actions.movie
      html = section(
        '观察海滩',
        `<div class="themes">
        ${[
          ['normal', '建造视角'],
          ['shore', '贴水漫游'],
          ['top', '俯视'],
          ['origin', '复位'],
        ]
          .map(([k, v]) => `<button data-camera="${k}" aria-pressed="${state.camera === k}">${v}</button>`)
          .join('')}</div>
        ${toggle('arrows', '显示水流方向')}
        <p>贴水时拖动漫游，滚轮或双指捏合调整高度。右键拖动转向，触屏可双指旋转或上下滑动调整俯仰。</p>
        <button class="soft" data-action="record">${movie.recording ? '停止录制 · ' + movie.frames.length + ' 帧' : movie.frames.length ? '重新录制延时摄影' : '开始延时摄影'}</button>
        ${movie.frames.length && !movie.recording ? '<button class="soft" data-action="replay">回看延时摄影</button>' : ''}
        <button class="soft" data-action="archives">存档与蓝图</button>`,
      )
    } else if (which === 'replay') {
      html = section(
        '延时摄影',
        `<img id="replay" alt="海滩建造过程">
        <p>已录制 ${actions.movie.frames.length} 帧。重新录制或离开本页会清空回放。</p>
        ${actions.files ? '<button class="soft" data-action="downloadMovie">导出延时摄影</button>' : ''}
        <button class="soft" data-action="studio">返回镜头设置</button>`,
      )
    } else if (which === 'archives') {
      html = section(
        '存档与蓝图',
        `<p>${notice || '每片海滩自动保存。还可以在这里单独留存三个版本，读取后可以撤销。'}</p>
        ${actions
          .slots()
          .map(
            (slot, i) => `<div class="slot">
          <span>${i + 1} · ${slot ? beaches[slot.map.coast] : '空存档'}<small>${slot ? new Date(slot.saved).toLocaleString() : ''}</small></span>
          <button data-save="${i}">${slot ? '覆盖' : '存入'}</button><button data-read="${i}" ${slot ? '' : 'disabled'}>读取</button></div>`,
          )
          .join('')}
        <div class="themes"><button data-action="exportMap">导出蓝图</button><button data-action="importMap">导入蓝图</button></div>
        <p id="archiveNote" role="status"></p>`,
      )
    } else if (which === 'code') {
      html = section(
        '蓝图文本',
        `<p>长按选取并复制蓝图，或者粘贴收到的完整蓝图再导入。</p>
        <textarea rows="5" id="blueprint" aria-label="蓝图文本"></textarea><button class="soft" data-action="applyCode">导入此蓝图</button>
        <p id="archiveNote" role="status"></p>`,
      )
    } else if (which === 'where') {
      const cards = presets.map(({ name, hint }, i) =>
        `<button data-coast="${i}" aria-pressed="${i === coast}">
          <img width="432" height="252" src="${actions.preview(i)}" alt="" draggable="false">
          ${i === coast ? `<span class="here">${icon('check')}当前</span>` : ''}
          <b>${name}</b><small>${hint}</small>
        </button>`,
      )
      html = section(
        '选择场景',
        `<p>${notice || '预览展示初始场景，每张地图独立保存进度。'}</p>
        <div class="locations">${[...cards.slice(3), ...cards.slice(0, 3)].join('')}</div>
        <div class="scene-actions">
          <button class="soft" data-action="archives">存档与蓝图</button>
          <button class="soft" data-action="sample">恢复初始场景</button>
          <button class="soft warn" data-action="empty">从空沙滩开始</button>
        </div>`,
      )
    } else if (which === 'atlas') {
      html = section(
        beaches[coast] + ' · 全图',
        `<canvas id="chart" aria-label="点击地图切换视角中心"></canvas>
        <p class="chart-hint">点地图前往建造 · 白框是当前视野</p>
        <button class="soft" data-action="origin">${icon('home')} 回到初始视角</button>`,
      )
    } else if (which === 'help') {
      const touch = matchMedia('(pointer:coarse)').matches
      const rows = touch
        ? [
            ['移动模式', '轻点居中，拖动平移'],
            ['全图', '轻点任意位置前往'],
            ['双指滑动', '平移视角'],
            ['双指捏合或旋转', '缩放或转向'],
            ['拖动城墙工具', '连接两端'],
          ]
        : [
            ['移动 G / 全图 M', '平移或跳转到远处'],
            ['WASD / 方向键', '平移视角'],
            ['右键单击', '设为视角中心'],
            ['右键拖动', '旋转视角'],
            ['中键 / 空格 + 拖动', '平移视角'],
            ['滚轮 / 触控板', '围绕指针缩放'],
            ['1 – 9', '切换工具'],
            ['R / F', '旋转物件 / 视角复位'],
            ['⌘ / Ctrl + Z', '撤销，加 Shift 重做'],
          ]
      html = section(
        '操作指南',
        `<p>选「玩水」放船、倒水，或从一岸拖到另一岸搭桥、建闸。点水闸开关，上下拖动手轮调节开度。点船可以停泊和起航。</p>
          <p>「水利」里有水车和水泵。「塔楼」可在楼顶继续叠建，地基被冲空会坍塌，用「整地」里的湿沙加固。点「框选」拖出范围，旋转或复制整组建筑。</p>
          <p>点天气图标切换暴雨或荧光海。点摄像机切换贴水视角、显示流向或录制延时摄影。点海滩名称保存或分享蓝图。</p>
          <dl>${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
          <p>远处的沙地和海底也能开挖。水中放塔楼会带沙基，礁石落在水底，浮木随水位起落。点左上角可换场景。${notice || '进度自动保存。'}</p>`,
      )
    } else if (which === 'stars') {
      html = section(
        '海滩寻宝',
        `<div class="collection">${Array.from({ length: 5 }, (_, i) => `<span class="${i >= found ? 'waiting' : ''}">${art('star')}</span>`).join('')}</div>
          <p>${found === 5 ? '五只都找到啦！装饰栏里多了一颗海星，可以随意摆放。' : '这片海滩上有五只橙色海星，点一下就能捡起。缩小视野，转到塔楼背后找找看。集齐后就能用海星装饰这片海滩。'}</p><p>${state.chest ? '宝箱已开启，解锁了彩色船帆。' : '沙下还藏着宝箱。找到闪着金光的地方，挖到箱盖露出来，再点一下打开。'}</p>`,
      )
    } else if (which === 'settings') {
      html = section(
        '海滩设置',
        `<div class="ui-size">
          <label for="uiScale">界面大小</label>
          <input id="uiScale" type="range" min="${minScale}" max="${maxScale}" step="${scaleStep}"
            value="${state.uiScale}" aria-valuetext="${state.uiScale}%">
          <output id="uiScaleValue" for="uiScale">${state.uiScale}%</output>
        </div>
        ${segmented('画面模式', 'profile', [
          [0, '省电'],
          [1, '均衡'],
          [2, '高清'],
        ])}
        ${climate}
        ${
          presets[coast].river
            ? segmented('上游来水', 'source', [
                [0, '关'],
                [1, '缓流'],
                [2.5, '急流'],
              ])
            : ''
        }
        ${segmented('海浪', 'swell', [
          [0.2, '平静'],
          [1, '微浪'],
          [1.85, '大浪'],
        ])}
        ${segmented('沙色', 'sandTone', [
          [0, '金砂'],
          [1, '白砂'],
          [2, '桃砂'],
        ])}
        ${[
          ['tide', '潮汐起落'],
          ['erode', '浅水冲刷沙堆'],
          ['audio', '海浪与操作音效'],
        ]
          .map(
            ([k, title]) => `
        <button class="setting" role="switch" data-option="${k}" aria-checked="${state[k]}">${title}<span></span></button>`,
          )
          .join('')}
        <div class="settings-links">
          <button class="soft" data-action="where">切换或重置场景</button>
          <button class="soft" data-action="help">操作指南</button>
        </div>`,
      )
    } else if (['empty', 'sample'].includes(which)) {
      const title = which === 'sample' ? '恢复初始场景' : '从空沙滩开始'
      html = section(
        title,
        `<p>将替换「${beaches[coast]}」的地形、建筑、装饰和海星进度，其他海滩不受影响。可以撤销这次操作。</p>
        <div class="themes"><button data-action="close">取消</button>
        <button class="confirm" data-reset="${which}">确定</button></div>`,
      )
    }
    modal.classList.toggle('settings', which === 'settings')
    modal.innerHTML = html
    if (which === 'replay') {
      const frames = actions.movie.frames
      let i = 0
      const play = () => {
        el('replay').src = frames[i++ % frames.length]
      }
      play()
      replayTimer = setInterval(play, 1000 / playbackFps)
    }
    if (which === 'atlas') actions.chart(el('chart'))
    if (!modal.open) modal.showModal()
    if (which === 'where') modal.querySelector('[aria-pressed="true"]').scrollIntoView({ block: 'nearest' })
    actions.leave()
  }
  modal.addEventListener('click', (e) => {
    const r = modal.getBoundingClientRect()
    if (
      e.target === modal &&
      (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    )
      modal.close()
  })
  hud.addEventListener('click', (e) => {
    const button = e.target.closest('button')
    if (!button) return
    if (e.detail) button.blur()
    hideHint()
    const d = button.dataset,
      act = d.action || button.id
    if (act === 'photo') return // Each host binds the photo button directly.
    actions.click()
    if (d.special != null) {
      modal.close()
      state.special = catalog[state.tool][+d.special]
      state.angle = 0
      options()
      toast(state.special[2], 2400)
    } else if (act === 'basic') {
      state.special = null
      options()
    } else if (d.camera) {
      modal.close()
      actions.camera(d.camera)
    } else if (d.save != null) {
      if (actions.slots()[+d.save] && !button.dataset.confirm) {
        button.dataset.confirm = 'yes'
        button.textContent = '确认覆盖'
        return
      }
      const message = actions.store(+d.save)
      show('archives')
      el('archiveNote').textContent = message
    } else if (d.read != null) actions.restore(actions.slots()[+d.read])
    else if (
      [
        'weather',
        'studio',
        'catalog',
        'archives',
        'replay',
        'where',
        'atlas',
        'help',
        'stars',
        'settings',
        'empty',
        'sample',
      ].includes(act)
    )
      show(act)
    else if (act === 'origin') {
      modal.close()
      actions.home()
    } else if (act === 'close') modal.close()
    else if (act === 'sound') actions.option('audio')
    else if (d.tune) {
      actions.tune(d.tune, ['time', 'weather'].includes(d.tune) ? d.value : +d.value)
      show(modal.dataset.panel)
    } else if (d.option) {
      actions.option(d.option)
      show(modal.dataset.panel)
    } else if (d.coast != null || d.reset) {
      modal.close()
      if (d.reset) actions.reset(d.reset === 'sample')
      else actions.island(+d.coast)
    } else if (d.tool) actions.select(d.tool)
    else if (d.grade || d.river) {
      if (d.grade) state.grade = d.grade
      if (d.river) state.water = d.river
      state.angle = 0
      options()
      const tip = {
        pour: '按住倒水，也能往坑里蓄水',
        boat: '点水面放船，点船停泊或起航',
        bridge: '从一岸拖到另一岸架桥',
        sluice: '拖动建闸，点按开关，上下拖动手轮调节开度',
        leaves: '点水面撒一把树叶，看看会漂去哪里',
        fortify: '点击沙堡，用湿沙压实地基',
        press: '压实沙面，减慢水流冲刷',
        rake: '顺着拖动方向耙出沙纹',
        smooth: '以落笔处的高度抹平沙面',
      }
      toast(tip[d.grade || d.river])
    } else if (d.size != null || d.style != null || d.deco) {
      if (d.size != null)
        state[brushTools.has(state.tool) || (state.tool === 'water' && !state.special) ? 'radius' : 'scale'] =
          +d.size
      if (d.style != null) state.tower = +d.style
      if (d.deco) state.decor = d.deco
      options()
    } else if (act) actions[act]?.()
  })
  function flash() {
    el('flash').animate?.([{ opacity: 0.68 }, { opacity: 0 }], { duration: 280, easing: 'ease-out' })
  }
  function setTide(label) {
    if (el('tide').textContent !== label) el('tide').textContent = label
  }
  function marquee(a, b) {
    const box = el('marquee')
    box.hidden = !a
    if (!a) return
    Object.assign(box.style, {
      left: Math.min(a.x, b.x) + 'px',
      top: Math.min(a.y, b.y) + 'px',
      width: Math.abs(a.x - b.x) + 'px',
      height: Math.abs(a.y - b.y) + 'px',
    })
  }
  return { options, marquee, clockControls, update, flash, toast, setTide, show, modal }
}
