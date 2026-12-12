// Indices are part of saved games and shared blueprints. The gallery can
// change its display order independently of these permanent identifiers.
export const presets = [
  { name: '贝壳湾', hint: '给沙堡加一层塔楼' },
  { name: '月牙滩', hint: '沿弯月海岸搭营地' },
  { name: '双子屿', hint: '架桥连起两座小岛' },
  { name: '洄湾河口', hint: '关闸看河水漫过低岸', river: true },
  { name: '白浪瀑布', hint: '关闸再开，观察水帘', river: true },
  { name: '双汊三角洲', hint: '开关两道闸分配水流', river: true },
  { name: '峡谷水库', hint: '关闸对比上下游水尺', river: true },
  { name: '水车工坊', hint: '抽水上坡再引回河道', river: true },
  { name: '引水沙渠', hint: '挖开两旗间的沙埂', river: true },
  { name: '环礁浅湖', hint: '封住缺口围出内湖' },
  { name: '潮汐沙洲', hint: '看涨潮淹没沙桥' },
  { name: '灯塔港湾', hint: '切到夜晚看灯塔扫海' },
]
export const beaches = presets.map((p) => p.name)
export const validCoast = (id) => Number.isInteger(id) && id >= 0 && id < presets.length
