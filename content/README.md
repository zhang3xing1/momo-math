# 六册题库复建

在仓库根目录使用 Python 3.11 以上版本，实测 Python 3.13。`verify` 可以直接用于干净检出和解压后的发布包。`check`、`build` 另需只读的本地交付归档。全程不启动教学服务、不读写学习档案。

```sh
python3.13 -B -m unittest discover -s content
python3.13 -B content/bank.py verify
python3.13 -B content/bank.py check
python3.13 -B content/bank.py build
```

`build` 在临时目录重建，成功和异常退出都会清除临时中间产物。若需留存，可指定仓库、归档外尚不存在的目录。以下导出仅含内容文件。将 `--archive` 改为另一台机器上的归档根即可使用异地副本。

```sh
scratch=$(mktemp -d)
python3.13 -B content/bank.py build --archive "$PWD/output" --out "$scratch/bank"
python3.13 -B content/bank.py verify --app "$scratch/bank"
```

## 输入与证据

[历史锁](baseline.lock.json) 固定 `20261204T061515Z-226cd5681a34` 的内容子集。`counts` 每册依次为方法数与题目记录数。树摘要按相对路径分段排序，逐行计算 `文件 SHA-256`、两个空格、斜杠分隔的相对路径和 LF 的 UTF-8 字节流的 SHA-256，忽略 `.DS_Store` 与 `__pycache__`。它与整个应用的发布摘要用途不同。

完整装配至少保留以下输入，按 `output/` 下的相对路径归档。交付包和原书不进 Git。仅凭 Git 可恢复课堂运行所需的题库与图像。

- [构建源](../output/七八年级全册可用/联合/构建源/) 的 1,099 个文件，包括旧工具、内容合同、六年级底本和双端转换模板。原收件记录把底本指向迁移前的根 `app/flow-content.json`。现使用 `构建源/work/app/flow-content.json`，同一 SHA-256 为 `3ef306ef41f2c7d78e47ed1a6be2e123886f1460b7ffb48128a62d57ca491fb3`。不要在六册主线上直接执行旧 `装配.py` 或覆盖式的分册生成脚本。
- [联合输入封签](../output/七八年级全册可用/联合/证据/联合候选/输入.json) 固定包顺序、版本、路径、资源和四个交付索引。读取时只保留包路径中 `output/` 之后的部分。保留 [6b 包与素材](../output/方案实施_2026-12-01/七年级整理/releases/grade7-20261201-b20-r4/packages/) 及 [分册交付](../output/七八年级全册可用/) 下 `7a`、`7b`、`8a`、`8b` 四个目录，涵盖索引锁定的 122 项合同、数据与证据。`check` 逐项复核散列、册别、版本及包内资源，任一失配即停止。
- 历史依据包括[联合交付说明](../output/七八年级全册可用/联合/交付说明.md)、[作图练习下架记录](../output/七八年级全册可用/联合/课堂发布-20261202-作图练习下架/release.json)、[最终回拷清单](../output/verification/课堂状态机发布-20261204/app/release-manifest.json)。这些记录保留作对照，脚本不会从最终包复制结果。

## 从收件到发布

1. `build` 先执行输入检查，再通过固定的 `content_pipeline.py integrate --quarantine` 生成联合候选。六上来自底本，六下、七上、七下、八上、八下按封签整册替换。核对联合候选 App 与 Python 预览两份未下架内容的原始字节摘要。七、八年级仍保留 46、37、43、54 条隔离记录。转换日志中的七下 2,215 条是中间值。
2. 对七下 `17-angle-sum-difference-construction` 保留讲题 `7b-normal-pdf90-q8`，删除两道 `ind-1`、`ind-2` 练习，同时更新具名配组、计数和可用状态。只改变随包内容，已保存的历史卷不经此流程。Python 联合预览仅用于核对历史转换，不随课堂发布。
3. 七、八年级按原顺序每 180 条一片，共 54 片。解码内嵌学生题图，按内容散列核对已有资源后改写引用。六上、六下仍在目录内。`verify` 核验 4,575 个文件，包括 `flow-content.json`、`flow-inventory.json`、两个旧课堂题库、分片以及 `public/{assets,book-pages,sources}` 下的资源。逐册检查题号、下架和讲题，合计 1,372 个方法、9,678 条记录。记录数包含禁用项，不能视为出卷库存。
4. 用 `verify --app` 检查待打包目录与解压后的应用，再按[项目验收说明](../ARCHITECTURE.md)运行完整业务测试和隔离打印验收。此脚本不部署，不改写根 `app/`。新题库需在独立变更中复核分册依据、修订、题源、下架清单与历史卷兼容后，再同步更新变换、锁文件和运行资产。不要为绕过不匹配而重算锁。

## notes-r1 的双版本复核

`build` 先按上述流程复现并核验原版，再由 [editorial.py](editorial.py) 核对 `patches/` 内五个文件的摘要，按册别与稳定 ID 仅补空的题目 `purpose`、`difficultyReason` 或方法 `guide.pitfalls`、`guide.boundary`，更新全局内容版并按 [notes-r1 锁](notes-r1.lock.json) 复验整树。原始交付和回拷包都不改。补丁逐题索引与编写边界见[本轮报告](../docs/notes-r1.md)。新增说明不是原书或实测证据。

`verify --baseline` 用于旧包，`build --baseline` 可重建旧版。以下对照还会按真实应用逻辑检查新旧题源族、发布诊断、学生字段和显式选择全部方法时的库存。`compare.mjs` 使用架构签收提交的加载器，输入应为 `0b282d3` 的应用目录。

```sh
scratch=$(mktemp -d)
export DATA_DIR="$scratch/data"
git archive -o "$scratch/old.tar" 0b282d3 app
tar -xf "$scratch/old.tar" -C "$scratch"
python3.13 -B content/bank.py verify --app "$scratch/app" --baseline
node content/compare.mjs "$scratch/app"
node content/audit.mjs --details
```

最后一项保留真实退出状态。当前有 1 个讲练不齐的方法和 29 条未写难度说明的记录，返回 1。独立审计不依赖测试夹具。

## 六上增强版第 3 章

默认 `build` 在 notes-r1 通过后，由 [chapter3.py](chapter3.py) 按[第 3 章中间锁](chapter3.lock.json) 校验并追加 [题文](patches/6a-ch3.txt) 和 10 张题图，更新原页定位并核验整树。每行格式为 `PDF 题号[-小问] 方法序号 难度|题文|答案|步骤…`。六上保留原 133 条，追加 142 条，这一步六册合计 9,820 条。`compare.mjs` 单独检查新增记录和方法增量，再比较继承部分的学生视图、题源和库存。

PDF 56–81（印刷 51–76）含第十至十四周和单元练习三，不含跨章卷。158 道大题按原标号拆为 188 个单位。旧版覆盖 23 个，新增 165 个；共用题干保留多问，原先分录的两道残题按小问补齐。原页定位按稳定 ID 去重共 164 条，包括主挂 4-16 的一道。PDF 59、64 的第 3 题恢复选择题，旧解答版仍可讲解但不抵原题。PDF 78 第 17 题印刷字母重复，按书后答案转述移位条件。PDF 69 第 14 题沿用全答假设。

新增第十至十三周作即时检查，第十四周和单元练习作延迟检查。章节库存受同源、先修和已做记录限制，不等于原题数。`node --test app/test/chapter3.test.mjs` 用合成档案检查原页覆盖、图文、同源互排和出卷。

## 六年级两册三版

[six.py](six.py) 在第 3 章中间版本通过后按[当前锁](bank.lock.json) 装配 [111 条原题](patches/six-originals.txt)、[配图](patches/six-figures/)、[99 条自编隔次检查](patches/six-delayed.txt)和 [75 张参考答案页](patches/six-answers/)。最终核验 4,650 个文件，六册共 10,030 条记录。六上 369 条，六下 327 条。`node --test app/test/six.test.mjs` 覆盖题号、原页、答案图、同源排重和两阶段检查。六下使用混合版，单选普通版或增强版时可用题量会变化。

教师在「全书题目盘点」选版本和分节，点击题号旁的定位按钮查看原图。按 PDF 页打开书后答案，分页交界的末题可附下一页供核对。[分节表](patches/six-pages.jsonl) 中 `chapter=0` 为跨章卷，`questions` 从第 1 题顺排，每项依次为 PDF 页、原图题号中心横纵像素、可选续页。`answerStart` 是首张答案 PDF 页码，`answerLastNumbers` 是每页最后一个起始题号，`answerOverflow` 表示末题答案延至下一页。六下普通版 PDF 22 重复 PDF 16，印刷第 17 页缺失，第 1–11 题只保留答案与缺页说明。

| 版本 | 大题编号 | 已核完整 | 旧题通过 | 原图题 | 缺页 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 六上增强 | 618 | 209 | 64 | 345 | 0 |
| 六下普通 | 836 | 39 | 65 | 721 | 11 |
| 六下增强 | 593 | 26 | 20 | 547 | 0 |

共 360 个习题页、98 组、2,047 个大题编号。六上第 1、2 周和第 3 章、六下普通 5.1（1）至（3）、增强第 1 周合计 274 题已录。另有 [149 道旧题](patches/six-accepted.jsonl) 依用户意见按原记录通过，沿用已有审核标记。`relatedIds` 按原题来源页和题号关联，可包含部分小问和改题型。原书多问可以合录或分录，库存条数与题号数分开统计。

教师在「题库视图」按版本、章节、分节、状态筛选，输入题文、方法或 ID 搜索。该视图汇合原书大题与 258 条改编、自编题。[题卡](patches/six-cards.jsonl) 每行记录版本、PDF 页、题号、截取上下边界及搜索用识别文字。边界以高 1600 像素的扫描页为准，跨页按页序拼接。自动切分可能带入相邻题或漏掉共用图，请对照整页。1,613 道原图题供查阅，未逐小问复核和编写解法，不进入自动出卷。原页缺失的 11 题仅列出题号与答案位置。
