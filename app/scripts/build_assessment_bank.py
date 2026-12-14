"""Import the reviewed local exercise bank. Does not rewrite historical papers."""
from pathlib import Path
from html.parser import HTMLParser
import base64
import hashlib
import json

root = Path(__file__).resolve().parents[2]
source = root / 'output/练习选题_2026-11-09/练习题标记_v1.json'
pack = root / 'output/测试组装_2026-11-09'
bank = json.loads(source.read_text())
blueprint = json.loads((pack / '测试蓝图_v1.json').read_text())

class Prompts(HTMLParser):
    def __init__(self):
        super().__init__(); self.capture = False; self.value = ''; self.values = []
    def handle_starttag(self, tag, attrs):
        if tag == 'p' and dict(attrs).get('class') == 'prompt':
            self.capture = True; self.value = ''
    def handle_data(self, data):
        if self.capture: self.value += data
    def handle_endtag(self, tag):
        if tag == 'p' and self.capture:
            self.values.append(self.value); self.capture = False

prompts = {}
for name, records in [('A卷_学习者直接作答.html', blueprint['main']),
                      ('B卷_按结果选页_学习者.html', blueprint['followupPageMap'])]:
    parser = Prompts(); parser.feed((pack / name).read_text())
    assert len(parser.values) == len(records)
    prompts.update({q['id']: text for q, text in zip(records, parser.values)})

# Specific methods are deliberately narrower than the twelve teaching groups.
definitions = [
 ('unit-ratio','统一单位化简比',['P01-01']),
 ('ratio-equation','由比值求未知项',['P01-02']),
 ('part-whole-ratio','从部分比求整体比',['P02-01']),
 ('linked-ratio','统一公共项合并连比',['P02-02']),
 ('successive-sharing','连续按比分配',['P02-03']),
 ('percentage-forward','已知基数求变化后的量',['P03-01']),
 ('percentage-inverse','已知变化后的量反求基数',['P03-02']),
 ('comparison-base','选择相对变化的比较基数',['P04-01','P04-02']),
 ('successive-change','逐次相乘计算连续变化',['P05-01','P05-02']),
 ('price-forward','成本到标价再到售价',['P05-03']),
 ('profit-discount','优惠成交价与利润率',['P05-04']),
 ('certain-event','判断必然事件',['P06-01']),
 ('equally-likely','列出等可能结果比较可能性',['P06-02','P06-03']),
 ('survey-mode','选择普查或抽查',['P07-01']),
 ('sample-representation','判断调查样本的代表性',['P07-02']),
 ('chart-choice','按表达目的选择统计图',['P07-03']),
 ('chart-angle','占比转换为圆心角',['P08-01']),
 ('linked-charts','连接双图中的数量与占比',['P08-02']),
 ('chart-estimation','补图与估计总体',['P08-03']),
 ('circumference-change','半径变化与周长变化',['P09-01']),
 ('arc-length','由角度占比求弧长',['P09-02']),
 ('arc-angle','由弧长占比反求角度',['P09-03']),
 ('two-arc-boundary','识别两段弧组成的完整边界',['P10-01']),
 ('mixed-boundary','识别内外弧和直线边界',['P10-02']),
 ('inscribed-circle','识别直径求圆面积',['P11-01']),
 ('circumference-area','周长反求半径再求面积',['P11-02']),
 ('sector-area','角度占比求扇形面积',['P11-03']),
 ('arc-area','由弧长和半径求面积',['P11-04']),
 ('sector-perimeter-area','扇形周长转弧长再求面积',['P11-05']),
 ('annulus-area','外圆减内圆求圆环面积',['P12-01']),
 ('segment-area','扇形减三角形求阴影面积',['P12-02']),
 ('shared-area','用共同部分连接两个整体',['P12-03']),
 ('sector-remainder','按剩余角度和面积反求部分',['P12-04']),
]
mapping = {qid: (mid, title) for mid, title, ids in definitions for qid in ids}
evidence = {q['id']: q['methodEvidence'] for q in blueprint['main']}
blocked = {'P08-03':'待补全独立测试所需的原题四问与两幅图。',
           'P10-02':'待核对并裁入本题完整原图。'}
items = []
for q in bank['items']:
    item = dict(q)
    item['prompt'] = prompts.get(q['id'], q['prompt'])
    item['methodId'], item['methodTitle'] = mapping[q['id']]
    item['methodEvidence'] = evidence.get(q['id'], f"{q['purpose']}；可观察依据：{q['method']}")
    item['blockedReason'] = blocked.get(q['id'])
    item['ready'] = q['id'] not in blocked
    image = pack / (q['id'] + '-原图.png')
    item['diagram'] = 'data:image/png;base64,' + base64.b64encode(image.read_bytes()).decode() if image.exists() else None
    if q['id'] == 'P08-02': item['diagramWide'] = True
    items.append(item)
assert len(items) == len(mapping) == 36
output = {'version':'practice-v1.1', 'sourceBankSha256':hashlib.sha256(source.read_bytes()).hexdigest(),
          'chapters':[{'id':5,'title':'比与比例'},{'id':7,'title':'可能性与统计'},{'id':6,'title':'圆与扇形'}],
          'items':items}
target = root / 'app/assessment-bank.json'
target.write_text(json.dumps(output,ensure_ascii=False,indent=2))
print(json.dumps({'items':len(items),'ready':sum(q['ready'] for q in items),'output':str(target)},ensure_ascii=False))
