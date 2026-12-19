# Momo 数学题库管理中心 · 六至八年级

默认查看六册真实题库，含全部题目角色、原始状态和拓展方法。**家庭、课堂、出卷是三份独立的选题意向，保存在同一个本地管理草稿中。** 保存、批量修改和撤销只改变草稿；没有发布接口，不改原题、正式准入规则、学生进度、家庭预览、课堂或线上服务。

## 启动与隔离试用

在仓库根目录运行，需 Node.js 20+，无需安装依赖。日常入口是 [http://127.0.0.1:8786/](http://127.0.0.1:8786/)，默认配置等同于：

```sh
PORT=8786 BANK_ADMIN_FILE="$HOME/.momo-math/bank-admin/six-books.json" node app/bank-admin/server.mjs
```

使用终端打印的本机地址，不要直接打开 HTML 或转发到公网。用 Ctrl+C 停止自己启动的服务。原题库更新后需重启。不要将草稿路径指向题库、发布文件或旧版的 draft.json，也不要让多个服务写同一文件。若端口已占用，请保留已有服务。

要试验保存、批量和撤销，请单独开一个终端运行以下命令。端口 0 让系统随机分配空闲端口，草稿也与日常入口隔离。重启复查时，在同一终端只重复最后一行。

```sh
trial=$(mktemp -d) || exit 1
PORT=0 BANK_ADMIN_FILE="$trial/check.json" node app/bank-admin/server.mjs
```

## 统计口径

| 库存 | 六上 6a | 六下 6b | 七上 7a | 七下 7b | 八上 8a | 八下 8b | 合计 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 题目 | 369 | 327 | 2243 | 2213 | 2320 | 2558 | 10030 |

共 26 章、1372 个方法。方法按 `term + id` 区分，跨册同名不合并；题号全册唯一，冲突报错。库存含练习（practice）7616、教学（teach）1767、诊断（diagnostic）16、测试（test）490、延迟（delayed）141。库存量、练习题量都不能直接当作可练数量。

七上回归口径：取 7a 第 10 章标为 defaultInRoute 的 12 个方法，在七上**全册**按主方法 methodId 筛选 practice，含 21 道跨章题。methodChapter 是主方法所在章，chapter 是题目来源章；不要再限制来源章，也不要按关联方法 methodIds 或前置方法 requiredMethods 重复计数。

| 七上基线 | 练习题 | 候选 candidate | 内容准入 eligible | 原始双标记 phase |
| --- | ---: | ---: | ---: | ---: |
| 12 个方法合计 | 267 | 216 | 115 | 27 |
| 其中 10-07 | 48 | 43 | 9 | 2 |

- 原始字段缺失（null）表示未填，与明确禁用（false）分开。phase 只表示 enabled 和 currentPhaseEnabled 均为 true，不能代替内容和渠道准入。
- 查看判定原因及 `allowed.family`、`allowed.classroom`、`allowed.paper`。家庭限练习，课堂可含教学与练习，出卷可含练习、测试、延迟和复习用诊断题。角色只是条件之一，必须通过对应渠道准入。学生是否已学到相关内容仍需另行判断。
- 本独立工具的新草稿仅对同时满足 practice、eligible、phase 和相应 allowed 的题默认开启家庭或课堂。出卷、待复核默认关闭，备注为空。草稿开关不改变上表数字。
- 在 Momo 原应用的教师档案里，符合 `role === 'practice' && eligible && allowed.family` 的题默认开启家庭练习，无需 `phase`。手动关闭的题保持关闭。学习地图还会逐题检查所需方法及先修是否都已讲。课堂和出卷的规则不变。参见[本机验收说明](../../docs/learning-local.md)。

## 接口与性能

启动时构建索引。首次加载通过 `GET /api/catalog` 获取六册目录和全量轻量索引，含完整可搜索题面、来源、方法、状态及 hasDiagram。本机实测 10030 题的索引响应约 11.1 MiB，不含草稿。浏览器本地筛选，每页显示 40 题；列表不取答案、步骤或题图。`GET /api/question?id=编码后的题号` 按需读取单题详情，含 answer、steps、diagram（data URL 或 null）。不要整体序列化带惰性题图的内部题库对象。

GET /api/state 返回草稿版本 revision、按题号索引的 items 和最近操作在前的 history。同源 POST /api/state 使用 application/json，正文最多 1 MiB。修改提交 revision、ids、patch、非空 reason，patch 仅含要修改的 family、classroom、paper、review、note。撤销提交 revision、undo: true 和非空 reason。成功返回完整新草稿，失败返回错误消息。遇到 HTTP 409 请先读提示；若为并发版本冲突，刷新后重新核对再操作。

## 备份与恢复

停用正在写入这份草稿的进程后再复制。首次实际修改前可能还没有文件。下面以六册默认路径为例，使用专用新目录存备份，恢复时只启用另一个工作副本。将备份目录路径和对应题库版本一起记录。

```sh
base="$HOME/.momo-math/bank-admin"
backup=$(mktemp -d "$base/backup.XXXXXX") || exit 1
cp "$base/six-books.json" "$backup/saved.json" && cmp "$base/six-books.json" "$backup/saved.json"
```

恢复时先保留故障文件，并将 backup 设为要恢复的备份目录：

```sh
restore=$(mktemp -d "$base/restore.XXXXXX") || exit 1
cp "$backup/saved.json" "$restore/work.json" && PORT=0 BANK_ADMIN_FILE="$restore/work.json" node app/bank-admin/server.mjs
```

核对版本、备注和历史，再决定是否继续使用这个路径。若提示题库版本、范围、历史不匹配，保留文件并找回匹配版本，或用新路径另建草稿；不要手改校验值。出现 .lock 时先核对是否仍在写入，不要强行覆盖或删除。

## 离线迁移旧版七上草稿

旧入口 8784 和旧草稿不参与新版启动。只在需要保留旧记录时，由使用者停写并备份后，显式指定 v1 副本和一个不存在的新目标。不要直接传入工作中的真实草稿。下面的 old-copy.json 应为已核对的独立备份副本。

```sh
base="$HOME/.momo-math/bank-admin"
node app/bank-admin/migrate.mjs --from "$base/old-copy.json" --to "$base/imported.json"
```

工具只读打开副本，拒绝默认旧草稿路径、链接和正在写入的文件。存储模块检查版本、七上 267 题范围及历史，按当前规则重放记录，生成 v2 草稿。工具先在目标目录写入独占的临时文件，重新读取校验后才创建新目标。目标文件系统需支持硬链接；不会覆盖已有文件。仅在迁移成功后，用独立端口打开新文件：

```sh
PORT=0 BANK_ADMIN_FILE="$base/imported.json" node app/bank-admin/server.mjs
```

核对旧范围内的开关、复核标记、备注、版本与历史，确认其他题使用新默认值、出卷默认关闭。失败时保留原件和备份，按提示检查版本、范围和历史；目标已存在请换新文件名。迁移不合并已有六册草稿。若要回退，停止迁移副本服务并回到原来匹配的版本和文件。

## 验收

```sh
node --test app/bank-admin/migrate.test.mjs
node --test app/bank-admin/*.test.mjs
```

1. 在隔离试用入口核对六册、各角色和七上两组基线。切换同名方法、跨章题、拓展方法，区分未填与禁用；打开带图题查看来源、题干、图、答案和步骤。
2. 选一题仅关闭默认开启的家庭，另选准入通过的题开启出卷，核对课堂未连动。批量标记待复核并填写备注和原因。对受限题尝试开启对应渠道，确认拒绝且无部分写入。
3. 刷新并重启同一临时草稿，核对状态和历史；填写原因撤销最近可撤销批次，复核受影响题及原始统计。用两个标签页提交旧版本，确认冲突不会覆盖新记录。
