# 本地候选、验收与恢复

从仓库根运行。实测 macOS、Node 24.13.1、Python 3.13，需 Git、tar、npm 和数 GiB 临时空间。应用本身要求 Node 20 以上。`release.py` 使用 Python 3.11 以上。只监听本机回环，始终隔离档案。它不上传、不安装、不更新 `output/releases/latest.json`。

```sh
(cd app && npm run check && DATA_DIR="$(mktemp -d)" npm test)
python3.13 -B -m unittest discover -s content
python3.13 -B content/bank.py verify
node docs/compat/check.mjs
python3.13 -B deploy/release.py --baseline
scratch=$(mktemp -d)
python3.13 -B deploy/release.py --out "$scratch/candidate"
```

- 先提交拟验收的改动。打包器在临时树导出 `HEAD:app`，拒绝应用、题库工具、验收工具目录的待提交变动。保留 `app/scripts/package_release.py` 的相对路径，在临时树中调用它。直接在开发目录递归打包会混入本机文件。发布前仍需人工核对 Git 新增文件，不要提交档案、原书、本机配置或密钥。
- 校验 ZIP 内路径、数量、大小、每个文件的 SHA-256、清单总摘要和 ZIP 摘要。从解压目录启动，核对健康接口的版本、六册计数和内容锁。`catalog.sha256` 固定当前候选六册的两种题图响应，`--baseline` 明确选用 `baseline.sha256` 与 `content/baseline.lock.json` 复核 12 月 4 日原版，按解压后正文逐字节核对。题库升级或接口变更需先审查预期差异。
- 默认候选还在解压目录跑语法、串行全测和[新旧版本往返](../docs/compat/README.md)。`--baseline` 仅复核标签源码与目录，已知原测试为 50/73。未指定 `--out` 时，临时 ZIP 随验证目录移除。指定后，脚本只在验收通过后向仓库外新目录写 ZIP 和 `receipt.json`。UTC 构建时间影响文件名和 ZIP 摘要，源码一致性用 `sourceSha256` 比较。
- 单独执行 `node content/audit.mjs --details` 检查教学内容完整性。当前返回 1，仅余一个讲题方法和 29 条未写难度说明的禁用记录，原因见[本轮复验](../docs/notes-r1.md)。本地候选通过不表示内容缺口已消除或允许发布。涉及题库的变更还需按[题库流程](../content/README.md)重新装配并复查编辑证据。

## 本地复原

用 `git archive -o "$scratch/base.tar" v2026.12.04-226cd5681a34 app` 再 `tar -xf "$scratch/base.tar" -C "$scratch"` 可在独立目录恢复 4,657 个基线文件。先创建空的 `$scratch`，避免和其他版本混用。标签是从回拷清单导入的本地提交；原发布清单只保留在外部证据目录。独立源码树启动时应显示 `local`。恢复四册历史实现时，先在仓库外新目录解开 `.recovery/four-books.zip`，将其中的 `app/` 和 `.recovery/four-books-original/` 比对。不要直接覆盖主线。需使用历史脚本时，另行准备所需的同级 `raw/`、`output/` 输入副本。`.recovery/` 和 Git 都在本机，仍需独立介质备份以防磁盘损坏。

## 将来获准部署时的顺序

1. 再确认目标和变更窗口。对照现场健康接口、`current.json`、`previous.json`、实际发布目录与各自清单。版本漂移先核对差异。保留现行版本和可用回滚包，单独封存配置副本，安装器会覆盖 `previous.json`。
2. 暂停写入并确认单进程退出，受保护地备份整个 `data/`、配置和对应程序，校验并在隔离副本上试恢复。浏览器导出缺密钥和幂等请求表。明确验证旧版可读取新版产生的档案，无法确认时暂停切换。
3. 对照收据校验 ZIP 并解到新的 `releases/<版本>/`，逐文件核验。复核该版本的 `scripts/install-windows.ps1` 和 `run-windows.ps1`，明确传入现场根路径、监听地址和端口。安装会变更计划任务与防火墙，须在另行授权的现场操作中执行。只允许一个实例写原数据目录。
4. 检查健康接口、版本、题库、日志和只读旧卷。教学、打印、成绩修订及 Rooms 写入验收用隔离档案。核对完成后再开放课堂。只有成功部署且验收通过，才依据 [AGENTS.md](../AGENTS.md) 和实际清单评估 `output/` 清理。
5. 失败时停止新进程，先保存切换后的档案与日志。按先前封存的目录和配置重新启用已核验的旧程序，核对健康、档案修订、最近试卷和成绩。新版有新增记录时优先保留并验证可兼容的最新数据。若不兼容，维持停写，在副本上逐项对账并取得恢复决策，不用旧备份直接覆盖新记录。
