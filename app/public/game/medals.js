import * as art from './medal-art.js';

// One entry per chapter, independent of teaching order and date of award.
const presets = {
  '6a:1': {
    name: '相反数跷跷板', draw: art.seesaw,
    text: '一个在零的左边，一个在右边，离零都是三格。它们是一对相反数。',
    description: '数轴的零点是支点，两枚大小相同的圆片停在 −3 和 3，左右各三格',
  },
  '6a:2': {
    name: '第 n 串珠链', draw: art.beads,
    text: '两颗金珠一直都在，青珠每次多三颗。排到第 n 串，就是 2＋3n 颗。',
    description: '第一串有两颗金珠和一组三颗青珠，第二串多一组，第三串再多一组。每组都有绳结',
  },
  '6a:3': {
    name: '等式天平', draw: art.balance,
    text: '两边各拿走两枚圆片，天平依然平衡。神秘砝码正好抵三枚！',
    description: '左盘一个未知砝码和两枚圆片，右盘五枚圆片。两端各有两枚圆片被同色圈选',
  },
  '6a:4': {
    name: '角平分折扇', draw: art.angleFan,
    text: '中间这根扇骨，把 80° 分成了两个 40°。',
    description: '带刻度的两根扇骨张开 80°，中间一根扇骨分出两段相等的圆弧',
  },
  '6b:5': {
    name: '等比调色瓶', draw: art.paintBottles,
    text: '黄色和蓝色都加倍，调出的绿色还是同一种。',
    description: '一小一大两瓶分层颜料，黄和蓝的份数分别是 1 比 2、2 比 4，瓶盖显示相同的混合色',
  },
  '6b:6': {
    name: '四分之一圆钟', draw: art.quarterClock,
    text: '分针从 12 走到 3，扫过 90°，刚好涂满钟面的四分之一。',
    description: '钟面上从 12 点到 3 点的扇形着色，圆心处留直角记号',
  },
  '6b:7': {
    name: '抛币记录章', draw: art.coinToss,
    text: '这十次里有六次正面。再抛一次这枚均匀的硬币，正面朝上的机会还是一半。',
    description: '一枚正反面都有标记的均匀硬币，下面两列记录格分别亮起 6 格和 4 格',
  },
  '6b:8': {
    name: '「三杯满」量杯', draw: art.measuringCups,
    text: '底一样大，高也一样。用圆锥杯装满水，倒三次，正好装满圆柱杯！',
    description: '等底等高的圆锥杯和圆柱杯并排，锥尖朝下。圆锥杯满水，圆柱杯水位在三等分的第一格',
  },
  '6b:9': {
    name: '联立双天平', draw: art.doubleBalance,
    text: '下面只多了一个球，却重了两格。原来球重两格，方块重三格，两架天平都平了！',
    description: '上秤放一个方块和一个球，平衡 5 格砝码。下秤多一个同样的球，平衡 7 格。上下相同的物件对齐',
  },
  '7a:10': {
    name: '同类项拼牌', draw: art.likeTerms,
    text: '隔着一个 y，2x 和 x 也能合成 3x。别忘了，y 还在！',
    description: '三张牌依次刻着 2x、y、x。两张 x 牌拼成 3x，异形的 y 牌单独留下',
  },
  '7a:11': {
    name: '完全平方拼盘', draw: art.squareOfSum,
    text: '大小两块正方形之间，正好嵌着两块一样的长方形。原来 2ab 是这么来的！',
    description: '边长 a＋b 的方盘由 a²、b² 两块正方形和两块同色的 ab 长方形组成',
  },
  '7a:12': {
    name: '平方差拼板', draw: art.differenceOfSquares,
    text: '少了一角的正方形，换个拼法就有了长和宽。原来 a²−b² 可以写成 (a＋b)(a−b)。',
    description: '边长 a 的方片挖去边长 b 的一角。把剩下的短臂转过去，拼成边长 a＋b 和 a−b 的长方形',
  },
  '7a:13': {
    name: '分母密码锁', draw: art.fractionLock,
    text: '拨到 4，分母就变成了 0。这把锁偏偏不能选 4！',
    description: '锁面是分式 3/(x−4)，下方的 x 拨轮在数字 4 处有一道红色止挡',
  },
  '7a:14': {
    name: '旋转风车', draw: art.pinwheel,
    text: '叶尖绕着轴心转，每次转 90°，四次就回到出发的地方。',
    description: '同一片不对称叶片绕轴旋转，每隔 90° 留一个轮廓，四个位置各标同一个角点',
  },
  '7b:15': {
    name: '解集滑尺', draw: art.interval,
    text: '两条色带都盖住的地方就是答案。−1 留在门外，2 正好在里面。',
    description: '两条透明刻度条，一条从 −1 的空心圈向右，一条从 2 的实心点向左，叠出的区间单独着色',
  },
  '7b:16': {
    name: '内错角双轨尺', draw: art.parallelRulers,
    text: '沿着 Z 看过去，两条平行线之间的这两个角一样大。',
    description: '两根平行尺和一条截线形成醒目的 Z，两处内错角镶嵌相同的金色角片',
  },
  '7b:17': {
    name: '内角拼扇', draw: art.angleSum,
    text: '三个角大小不同，拼在一起却刚好铺平，合起来就是 180°。',
    description: '不等边三角形的三个角各用一色。取下三个角，顶点合在一起拼成一把平角扇',
  },
  '7b:18': {
    name: '三线合一折纸', draw: art.foldedTriangle,
    text: '一条折痕做了三件事，平分顶角、平分底边，还和底边垂直。',
    description: '两腰有相同刻痕，顶点到底边的金色折痕旁标出相等的半顶角、相等的底边两段和直角',
  },
  '8a:19': {
    name: '√2 圆规', draw: art.compass,
    text: '√2 的小数写不完，圆规却能把它准确地落在数轴上。',
    description: '从原点量取单位正方形的对角线，用圆弧把长度转到数轴上 1 与 2 之间',
  },
  '8a:20': {
    name: '根号拼砖', draw: art.radicalTiles,
    text: '大正方形的面积是 18，一条边正好排了三块小砖，所以 √18＝3√2。',
    description: '九块面积各为 2 的小方砖拼成三行三列，一边标出三个 √2，总面积标 18',
  },
  '8a:21': {
    name: '双根路标', draw: art.signpost,
    text: '让左边的因式变成零，或让右边的变成零。这道方程的两个解都找到了！',
    description: '顶牌刻着 (x−3)(x＋2)＝0，两条支路分别通往 3 和 −2，各自点亮一个为零的因式',
  },
  '8a:22': {
    name: '勾股方格章', draw: art.pythagoras,
    text: '小方板有 9 格，另一块有 16 格，加起来正好是大方板的 25 格。',
    description: '直角三角形三边向外各接一块方格板，边长为 3、4、5，直角留白标记',
  },
  '8b:23': {
    name: '菱形骨架', draw: art.rhombus,
    text: '两根骨架一长一短，却都被对方从正中间分开，还交成了直角。',
    description: '菱形四边等长，这两根长短不同的骨架在各自中点交叉，用直角铆钉连接',
  },
  '8b:24': {
    name: '坐标寻宝盘', draw: art.treasure,
    text: '从原点向右三格，再向上两格。宝石的地址是 (3, 2)。',
    description: '在带原点和正方向的方格盘上，横向滑轨走到 3，纵向滑轨走到 2，交点嵌着小宝石',
  },
  '8b:25': {
    name: '直线登山扣', draw: art.climbingRoute,
    text: '从高度 1 出发，每往右一格就升高两格。这条路线就是 y＝2x＋1。',
    description: '直线穿过纵轴上的 1。扣环依次停在 (0, 1)、(1, 3)、(2, 5)，两级台阶一样高',
  },
  '8b:26': {
    name: '等积双曲线框', draw: art.hyperbola,
    text: '沿着曲线滑动右上角，框可以变宽、变矮，围住的面积一直是 6 格。',
    description: '在 y＝6/x 位于第一象限的曲线上，用 (2, 3) 和 (3, 2) 作两只长方形的顶点，对角都在原点',
  },
};

function preset(term, chapter) {
  if (typeof term !== 'string' || !Number.isInteger(chapter)) return null;
  return presets[`${term}:${chapter}`] ?? null;
}

export function getChapterMedal(term, chapter) {
  const medal = preset(term, chapter);
  return medal && { name: medal.name, text: medal.text };
}

export function medalIcon(term, chapter, { small = false } = {}) {
  const medal = preset(term, chapter);
  if (!medal) return null;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '-3 -2 206 208');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  if (small) {
    svg.setAttribute('aria-hidden', 'true');
  } else {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', medal.description);
  }
  // Only static artwork enters the SVG. Award data does not supply markup.
  svg.innerHTML = art.frame(term, medal.draw, small);
  return svg;
}
