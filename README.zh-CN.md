<p align="center">
  <img src="assets/logo.png" alt="agent-dev-board logo" width="120">
</p>

# agent-dev-board

[English](README.md) | 中文

[![CI](https://github.com/faytodaysh/agent-dev-board/actions/workflows/ci.yml/badge.svg)](https://github.com/faytodaysh/agent-dev-board/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/faytodaysh/agent-dev-board)](https://github.com/faytodaysh/agent-dev-board/releases/latest)
[![License: MIT](https://img.shields.io/github/license/faytodaysh/agent-dev-board)](LICENSE)

一个本地优先的 OpenAI Codex Skill：把分散在项目文档、代码结构与测试中的证据，整理成一眼可读的开发时间线与当前状态看板。

无需翻找旧 Codex 任务，也不允许 Skill 跳出项目目录；已完成什么、当前采用什么、下一步是什么，一眼即可确认。

> **按需生成，不在后台运行。** Skill 不会持续监控项目。每次需要查看当前看板时，都要向 Codex 发起生成或更新请求；Skill 会读取请求当时的项目证据，并生成一份最新的本地 HTML 页面。

它用于快速回答三个问题：

- 已经完成了什么？
- 当前采用哪个版本、正在推进什么？
- 开发过程中产生了哪些尚未承诺的新需求？

页面适合快速扫读；摘要、证据与日期按需展开。界面支持中文和英文，并提供仅保存在浏览器 `localStorage` 中的临时灵感输入。

## 开启方式

1. 在 Codex 中打开目标项目并安装 Skill：

```text
将 https://github.com/faytodaysh/agent-dev-board 中的 agent-dev-board Skill 安装到当前项目的 .agents/skills/ 目录。
```

2. 每次需要查看当前状态时，向 Codex 请求生成看板：

```text
使用 $agent-dev-board，根据当前项目的可信文档和代码结构生成项目时间线看板。
```

## Demo

![agent-dev-board Demo](assets/demo.jpg)

- [示例 JSON](examples/project-board.json)
- [示例 HTML](examples/project-board.html)（下载后可直接打开）
- [English Demo](examples/project-board.en.html)

## 特点

- JSON 是唯一数据源，HTML 可重复生成
- 根据发起请求时的项目状态按需生成，不在后台持续监控
- 只记录有项目证据支持的里程碑
- 区分历史、当前版本、当前目标与真实回滚
- 自动识别中文或英文项目内容
- 临时记录需求灵感：可在看板中新增或删除想法，作为临时笔记
- 输入、输出和证据严格限制在所属项目目录内
- 拒绝指向项目外部的符号链接
- 不需要数据库、服务、登录或网络请求
- 内置生成器测试

## 安装

需要 Codex 和 Node.js 18 或更高版本。

把 Skill 文件夹复制到目标项目根目录：

```text
your-project/
└── .agents/
    └── skills/
        └── agent-dev-board/
```

对应的源目录是：

```text
.agents/skills/agent-dev-board/
```

这是项目级 Skill。它从自身位置确定项目根目录，只能在该目录及其子目录中读取证据和生成看板，不会追踪父目录、兄弟项目或其他 Codex 任务。

## 使用

更新看板时，也可以明确指定输出位置：

```text
使用 $agent-dev-board 更新现有看板。JSON 和 HTML 输出到 .project-timeline/，不要读取项目外部内容。
```

Skill 会：

1. 读取已有看板和项目内必要证据。
2. 只保留能够确认的里程碑与状态。
3. 写入 `project-board.json`。
4. 使用自带生成器创建 `project-board.html`。
5. 静态验证生成结果。

它不是后台进程，也不会持续监听或自动刷新文件；每次需要看板反映最新项目状态时，都要重新向 Codex 发起请求。

### 查看生成的看板

生成完成后，Skill 会报告 `project-board.html` 的完整本地路径。在 Codex 中点击该路径即可打开看板，也可以直接询问：

```text
告诉我生成的 HTML 地址，并打开看板。
```

HTML 是可独立打开的本地文件，不需要启动服务、登录账号或连接网络。

## 临时记录需求灵感

打开生成的 HTML 后，可以直接在“灵感”区域输入新想法，按 Enter 或点击添加按钮保存，也可以随时删除。

这些内容只保存在当前浏览器中，并按看板页面隔离。它们不会写入 `project-board.json`，也不会自动成为已承诺的后续需求；适合在查看项目状态时快速记下一闪而过的想法。

## 手动生成 HTML

JSON 已准备好时，可以直接运行：

```bash
node .agents/skills/agent-dev-board/scripts/generate-project-board.mjs \
  .project-timeline/project-board.json \
  .project-timeline/project-board.html
```

输入和输出都必须位于项目根目录内、使用不同路径，且输出目录需要预先存在。

最小 JSON 示例：

```json
{
  "schemaVersion": 1,
  "project": {
    "name": "Example project",
    "description": "Evidence-backed development timeline",
    "language": "en"
  },
  "timeline": [
    {
      "id": "first-release",
      "title": "Complete the first release",
      "outcome": "completed",
      "role": "current_version",
      "evidence": "README.md"
    }
  ],
  "laterRequirements": []
}
```

完整字段与状态约束见 [schema.md](.agents/skills/agent-dev-board/references/schema.md)。

## 安全边界

默认情况下，Skill 不会：

- 读取 `.env`、凭据、数据库、备份或生产数据
- 使用其他项目、其他任务或全局看板作为证据
- 运行网络、服务、部署、数据库或清理命令
- 将浏览器中的临时灵感写回 JSON

只有用户明确授权时才能扩大读取范围，但仍不能越过所属项目根目录。

## 测试

```bash
node --test tests/project-board.test.mjs
node --check .agents/skills/agent-dev-board/scripts/generate-project-board.mjs
```

测试覆盖 JSON 校验、HTML 转义、语言识别、确定性生成、状态展示和项目目录边界。

## 项目结构

```text
.agents/skills/agent-dev-board/
├── SKILL.md
├── agents/openai.yaml
├── references/schema.md
└── scripts/
tests/
tools/
```

## License

[MIT](LICENSE)
