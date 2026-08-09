---
name: project-timeline-board
description: 为所属本地项目从可信文档与代码结构建立或增量维护 JSON 单一数据源，并生成极简项目时间线 HTML；适用于该项目的阶段梳理和当前状态看板。
---

# Project Timeline Board

## 触发场景

用户要求建立、更新或验证所属项目的时间线看板时使用。输入通常是该项目的 README、开发计划、交接文档、状态文档、源文件结构和验证脚本结构。

## 规则

- 证据优先级：用户明确事实 > 现有项目文档 > 可读源代码/测试结构 > 文件名推断。
- 只记录能由证据支撑的里程碑；没有可靠日期就省略 `date`，不从文件时间或想象中补日期。
- `outcome` 只能是 `in_progress`、`completed`、`rolled_back`、`pending_confirmation`；`role` 只能是 `history`、`current_version`、`current_goal`。详见 [references/schema.md](references/schema.md)。
- 只有明确正在执行才用 `in_progress`；只有本轮成果已交付给用户、正在等待用户验收时才用 `pending_confirmation`。尚未执行的外部、人工或 provider 验证不属于“待确认”，应进入未承诺需求，或在确实正在执行时成为 `in_progress` 阶段。证据不足时不设置 `current_goal`。
- 不虚构回滚、完成、当前阶段、用户确认、测试结果或生产状态。
- 首次生成看板时从可信项目文档的用户可见自然语言识别 `project.language`，第一版只支持 `zh-CN` 与 `en`；已有有效值优先沿用，用户明确要求的语言优先。只统计项目名称、描述、节点标题/summary 与后续需求等用户可见文本：比较汉字字符数与拉丁词 token 数，满足 `han >= max(2, latinWords)` 才判定 `zh-CN`，无文本或不明确时回退 `en`；不依据编程语言或源码标识符判断。

## 安全边界

默认只读项目证据。不要读取数据库、备份、`.env`、凭据或生产业务数据；不要运行服务、部署、数据库、备份、网络或清理命令。仅在用户明确授权且不违反目标项目边界时扩大读取范围。

- 本 Skill 只允许读取和写入所属项目根目录（包含 `.agents/` 的目录）；不得把父目录、兄弟项目、其他 Codex 任务或全局看板作为证据。
- 不得使用当前会话之外的用户事实、其他任务内容或未在所属项目内读取到的材料作为证据。
- 所有输入 JSON、输出 HTML 和已有看板都必须位于项目根目录内；使用 `realpath` 校验路径，项目内指向外部的符号链接必须拒绝。
- 输入 JSON 与输出 HTML 必须使用不同路径，避免覆盖唯一数据源。
- 生成器从自身位置推导项目根目录，不接受另一个 project root 参数，并自行强制上述边界。
- 看板中的“灵感输入 Demo”是浏览器本地临时层：用户输入只保存在当前 HTML 页面对应 pathname 的 `localStorage` 中，不进入 `project-board.json`，不请求文件权限、不启服务、不联网。
- 灵感与 `laterRequirements` 主数据严格分开显示；灵感只能由用户在页面内添加或删除，不能伪装成 JSON 中已承诺的需求。

写入前确认输出目录。已有看板必须先读取并增量更新；不得无提示覆盖。生成器输出只能写到用户明确提供的路径，不能默认写入 Skill 目录。

## 执行流程

1. 读取已有看板（若存在），再读取可信文档和必要的代码/验证结构。
2. 判断是否能可靠识别当前版本和当前阶段；不能判断时省略 `current_goal`。
3. 在用户指定目录写入 `project-board.json`，校验节点 ID、枚举、引用和唯一角色。
4. 使用显式路径运行：`node <skill>/scripts/generate-project-board.mjs <input.json> <output.html>`。
5. 检查生成结果、状态标签、当前状态三项推导、后续需求和 HTML 转义；不要做网络或像素比较。

语言实现还必须验证 HTML `lang`、全部固定 UI 文案（路径、当前状态、后续需求、版本/阶段/状态、空值、四类状态、详情字段、摘要说明和灵感表单）随 `project.language` 切换；内部 `outcome`、`role` 枚举始终保持英文。

## 项目内门禁与停止条件

项目内看板使用 5–8 个有证据节点，最多一个 `current_version` 和一个 `current_goal`，`laterRequirements` 只放未承诺事项。生成成功且静态校验通过即可交付；若无法可靠判断当前阶段，明确说明并不虚构 `current_goal`。完成一次真实 fixture 生成后停止，不扩展 Git 自动归纳、并行工作流或移动端专项。
