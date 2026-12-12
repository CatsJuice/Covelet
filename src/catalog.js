// The same description appears in the catalogue and when picking up a tool.
export const catalog = {
  water: [
    ['waterwheel', '水车', '放进水流里，转动轮轴方向找最快的水流'],
    ['gauge', '水位尺', '漂标随水位升降，点一下查看水深'],
    ['flume', '木引水槽', '从高水面拖到低处，点按开关'],
    ['pump', '排水泵', '从积水拖到出口，可向高处抽水，点按开关'],
    ['stoneDam', '石堤', '拖动筑起高堤，水满后越过堤顶'],
    ['pileDam', '木桩坝', '拖动排桩，留出一部分水流'],
    ['bagDam', '沙袋', '拖动铺设矮堤，少量渗水'],
  ],
  tower: [
    ['stairs', '楼梯', '贴着塔楼放置，支持叠加'],
    ['archBridge', '拱桥', '从一岸拖到另一岸，桥下可以通水'],
    ['spiral', '旋梯', '放在地面或楼顶，连接不同高度'],
    ['lighthouse', '灯塔', '在夜晚亮起旋转灯光'],
    ['windmill', '风车', '风越大，叶片转得越快'],
    ['mold', '海龟模具', '按下模具，压出海龟沙雕', 0],
    ['mold', '海豚模具', '按下模具，压出海豚沙雕', 1],
    ['mold', '海螺模具', '按下模具，压出海螺沙雕', 2],
  ],
  decor: [
    ['path', '小路', '拖动铺一段小路'],
    ['fence', '栅栏', '拖动连接栅栏'],
    ['campfire', '营火', '火苗随风摇晃，涨水时熄灭'],
    ['hammock', '吊床', '放在沙滩边，随海风摇摆'],
  ],
}
export const category = { water: '水利', tower: '建筑与模具', decor: '营地' }
