import { art, icon } from './icons.js'
import { beaches } from './terrain.js'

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
  return height >= 420 && width / height <= 5 / 3 && Math.min(left, right) === 0 && Math.max(left, right) >= 64
}

const el = (id) => document.getElementById(id)
const round = (name, tip, id = name) => `<button type="button" id="${id}" class="circle paper"
    data-tip="${tip}" aria-label="${tip}">${icon(name)}</button>`

export function createHUD(state, actions) {
  const hud = el('hud')
  hud.innerHTML = `
    <div class="row left top">
      <button class="location paper" id="where" aria-label="选择海滩" data-tip="切换海滩">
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
    const column = hasStatusColumn(innerWidth, innerHeight, left, right)
    hud.classList.toggle('status-column', column)
    // Allow for a status column missing from the installed app's viewport.
    // A larger difference can be a split view or a fold still in progress.
    if (navigator.standalone) {
      const gap = window.outerWidth - innerWidth
      const useWindow = column && gap >= 0 && gap <= Math.max(left, right)
      document.documentElement.style.minWidth = useWindow ? window.outerWidth + 'px' : ''
    }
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
    const size =
      (tool === 'water' && state.water === 'pour') ||
      brushTools.has(tool) ||
      ['tower', 'wall', 'gate'].includes(tool)
    let html = ''
    if (tool === 'smooth')
      html = [
        ['smooth', '抹平'],
        ['rake', '耙纹'],
        ['press', '压实'],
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
    if (size) {
      if (html) html += '<i></i>'
      const k = brushTools.has(tool) || tool === 'water' ? state.radius : state.scale
      html += ['小', '中', '大']
        .map(
          (label, i) =>
            `<button aria-label="${label}号" data-tip="${label}号" class="dot" data-size="${i}" aria-pressed="${k === i}"><span style="width:${9 + 5 * i}px;height:${9 + 5 * i}px"></span></button>`,
        )
        .join('')
    }
    if (
      ['wall', 'tower', 'gate', 'decor'].includes(tool) ||
      (tool === 'water' && ['bridge', 'sluice'].includes(state.water))
    )
      html += `<i></i><button class="rotate" aria-label="旋转" data-action="rotate" data-tip="旋转  R">${icon('rotate')}</button>`
    el('options').innerHTML = html ? `<div class="choices paper">${html}</div>` : ''
    dock.querySelectorAll('.tool').forEach((btn) => btn.setAttribute('aria-pressed', btn.dataset.tool === tool))
    requestAnimationFrame(() => {
      el('options')
        .querySelector('.chip[aria-pressed=true]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
  }
  function update() {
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
  function show(which) {
    hideHint()
    const { coast, found } = state
    const notice = actions.storageNotice?.()
    const segmented = (title, key, choices) =>
      `<div class="tuning"><span>${title}</span><div>${choices.map(([value, label]) => `<button data-tune="${key}" data-value="${value}" aria-pressed="${state[key] === value}">${label}</button>`).join('')}</div></div>`

    let html
    if (which === 'where') {
      html = section(
        '选择海滩',
        `<p>${notice || '每片海滩会在这台设备上独立保存。'}</p>
        <div class="locations">${beaches
          .map(
            (label, i) => `<button data-coast="${i}" aria-pressed="${i === coast}">
          <span class="map map${i}"></span><b>${label}</b>${i === coast ? icon('check') : ''}</button>`,
          )
          .join('')}</div>
        ${coast === 0 || coast === 3 ? '<button class="soft" data-action="sample">恢复示例场景</button>' : ''}
        <button class="soft warn" data-action="empty">从空沙滩开始</button>`,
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
        `<p>选「玩水」放船、倒水，或从一岸拖到另一岸搭桥、建闸。直接点水闸就能开关，点船可以停泊和起航。</p>
          <dl>${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
          <p>远处的沙地和海底也能开挖。水中建造会自动加基座，搁浅的船遇水就能起航。点左上角可换海滩。${notice || '进度自动保存。'}</p>`,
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
        <div class="themes">
        <button data-dusk="0" aria-pressed="${!state.dusk}">${icon('sun')} 晴午</button>
        <button data-dusk="1" aria-pressed="${state.dusk}">${icon('sunset')} 晚霞</button></div>
        ${
          coast === 3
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
          <button class="soft" data-action="where">切换或清空海滩</button>
          <button class="soft" data-action="help">操作指南</button>
        </div>`,
      )
    } else if (['empty', 'sample'].includes(which)) {
      const title = which === 'sample' ? '恢复示例场景' : '从空沙滩开始'
      html = section(
        title,
        `<p>将替换「${beaches[coast]}」的地形、建筑、装饰和海星进度，其他海滩不受影响。可以撤销这次操作。</p>
        <div class="themes"><button data-action="close">取消</button>
        <button class="confirm" data-reset="${which}">确定</button></div>`,
      )
    }
    modal.classList.toggle('settings', which === 'settings')
    modal.innerHTML = html
    if (which === 'atlas') actions.chart(el('chart'))
    if (!modal.open) modal.showModal()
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
    if (['where', 'atlas', 'help', 'stars', 'settings', 'empty', 'sample'].includes(act)) show(act)
    else if (act === 'origin') {
      modal.close()
      actions.home()
    } else if (act === 'close') modal.close()
    else if (act === 'sound') actions.option('audio')
    else if (d.tune) {
      actions.tune(d.tune, +d.value)
      show('settings')
    } else if (d.option || d.dusk != null) {
      actions.option(d.option || 'dusk', d.dusk === '1')
      show('settings')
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
        sluice: '横跨河道拖动建闸，点闸门开关',
        press: '压实沙面，减慢水流冲刷',
        rake: '顺着拖动方向耙出沙纹',
        smooth: '以落笔处的高度抹平沙面',
      }
      toast(tip[d.grade || d.river])
    } else if (d.size != null || d.style != null || d.deco) {
      if (d.size != null)
        state[brushTools.has(state.tool) || state.tool === 'water' ? 'radius' : 'scale'] = +d.size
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
  return { options, update, flash, toast, setTide, show, modal }
}
