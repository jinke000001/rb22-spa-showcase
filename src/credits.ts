export interface CreditEntry {
  category: string;
  name: string;
  author: string;
  sourceUrl?: string;
  license: string;
  modifications: string;
}

export const ASSET_CREDITS: CreditEntry[] = [
  {
    category: '核心赛车',
    name: '2026 Red Bull RB22 精细赛车（由主网格拆分为车体与五个逻辑零件）',
    author: 'Dave Love SketchFab（@Tyler_Dave）',
    sourceUrl: 'https://sketchfab.com/3d-models/2026-redbull-rb22-0a3d24a58e0549d591a5a48c22eec383',
    license: 'CC BY 4.0（Attribution）',
    modifications:
      '本项目进行了如下修改：修复 5 处贴花/玻璃透明 Alpha 节点接线、调整车漆粗糙度与清漆参数、沿原网格边界拆出四轮与鼻锥前翼总成（wheel_fl/fr/rl/rr、nose_frontwing）、补建内缩式钛合金中心锁紧花键与车首定位销/背面隔板，并派生 WebP 贴图用于浏览器加载。',
  },
  {
    category: '工位人员',
    name: '数据工程师 A（Man in Polo Shirt）',
    author: 'vinish.dev',
    sourceUrl: 'https://vinish.dev/free-3d-models/casual-people',
    license: 'CC BY 4.0（Attribution）',
    modifications:
      '本项目将浅绿 Polo 衫改色为红牛深海军蓝团队配色，加装无线通话耳机麦克风，通过双骨 IK 调整为注视遥测双屏与操作台面平板的工位站姿，并静态烘焙网格用于网页渲染。',
  },
  {
    category: '工位人员',
    name: '轮边技师 B & 前翼装配技师 C（Pit Crew Member）',
    author: 'tevy',
    sourceUrl: 'https://tevy.dev/models/pit-crew',
    license: 'CC0 1.0 Universal',
    modifications:
      '将原版 KTX2 贴图转换为 PNG 兼容版本以便本机 Blender 制作；重摆为半跪持枪与扶握前翼车推把双姿态，并静态烘焙网格、派生 WebP 贴图。',
  },
  {
    category: '作业工具',
    name: '气动轮枪（Pit Wheel Gun）',
    author: 'tevy',
    sourceUrl: 'https://tevy.dev/models/wheel-gun',
    license: 'CC0 1.0 Universal',
    modifications: '将原版 KTX2 贴图转换为 PNG 兼容版本，对位至轮边技师双手并衔接供气软管，派生 WebP 贴图。',
  },
  {
    category: '作业工具',
    name: '前千斤顶（Front Pit Jack）',
    author: 'tevy',
    sourceUrl: 'https://tevy.dev/models/pit-jack',
    license: 'CC0 1.0 Universal',
    modifications: '将原版 KTX2 贴图转换为 PNG 兼容版本，停放于右前待命区（拆件承重由车底静止维修支承承担），派生 WebP 贴图。',
  },
  {
    category: '工位设备',
    name: '气源卷盘（Air line reel）',
    author: '3D Assets（@3dassets）',
    sourceUrl: 'https://3dassets.dev/assets/petrol-station-and-forecourt-shop-air-line-reel-2a607dc9',
    license: 'CC0 1.0 Universal',
    modifications: '调整外壳与卷鼓材质为枪灰/红鼓，并衔接自建墙面供气硬管与地面供气软管。',
  },
  {
    category: '工位设备',
    name: '备胎推车（Pit wheel trolley）',
    author: '3D Assets（@3dassets）',
    sourceUrl: 'https://3dassets.dev/assets/grand-prix-circuit-and-open-wheel-wheel-trolley-37220a66',
    license: 'CC0 1.0 Universal',
    modifications: '对轮胎子网格执行顶点焊接平滑与暗哑光橡胶改色，归置于后墙左区。',
  },
  {
    category: '本项目原创',
    name: '红牛单车位 P 房建筑外壳、工作台与遥测双屏 UI、右后备胎架、车底维修支承、四组轮胎停放位、带轮前翼车、诊断平板与供气管路',
    author: '本项目团队（Blender 5.3.0 原创建模）',
    license: '项目自有资产',
    modifications: '为网页实时渲染对静态建筑外壳与固定设备做背景合批，不改变五个可拆装零件的独立结构。',
  },
];

export const TRADEMARK_NOTICE =
  '重要声明：上述三维模型所附的 CC BY 4.0 / CC0 许可仅覆盖原作者发布的几何体与随模贴图，并不等同于 Oracle Red Bull Racing、FIA、赞助商商标或 2026 官方实车涂装/摄影作品的商标与版权授权。本网页分发包未包含任何官网参考照片，仅用于本地学习与交互展示；如需对外发布或商业使用，须另行核实并取得相关商标权人授权。';

export function renderCreditsHtml(): string {
  const rows = ASSET_CREDITS.map((c) => {
    const link = c.sourceUrl
      ? `<a href="${c.sourceUrl}" target="_blank" rel="noopener noreferrer">${c.sourceUrl}</a>`
      : '<span class="muted">本地原创建模</span>';
    return `
      <article class="credit-item">
        <div class="credit-top">
          <span class="credit-cat">${c.category}</span>
          <span class="credit-lic">${c.license}</span>
        </div>
        <h3>${c.name}</h3>
        <div class="credit-meta"><strong>作者 / 来源：</strong>${c.author}</div>
        <div class="credit-meta"><strong>模型页：</strong>${link}</div>
        <div class="credit-meta"><strong>本项目修改：</strong>${c.modifications}</div>
      </article>
    `;
  }).join('');

  return `
    <div class="credits-notice">${TRADEMARK_NOTICE}</div>
    <div class="credits-list">${rows}</div>
  `;
}
