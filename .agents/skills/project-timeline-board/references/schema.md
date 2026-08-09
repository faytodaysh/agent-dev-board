# Project Timeline Board schema

## 状态与角色

| outcome | 含义 | 使用边界 |
|---|---|---|
| `in_progress` | 开发中 | 有明确正在执行的工作 |
| `pending_confirmation` | 待确认 | 本轮成果已交付给用户，明确等待用户验收；不得用来代替尚未执行的外部或人工验证 |
| `completed` | 已完成 | 有文件、测试、用户确认或其他明确依据 |
| `rolled_back` | 已回滚 | 只有真实回滚证据才使用 |

| role | 含义 |
|---|---|
| `history` | 历史里程碑 |
| `current_version` | 当前采用版本，最多一个 |
| `current_goal` | 当前阶段/目标，最多一个；证据不足时省略 |

状态显示优先级：`rolled_back` → 已回滚；`in_progress` → 开发中；`pending_confirmation` → 待确认；`completed + current_version` → 当前版本；`completed + current_goal` → 当前目标；其他完成节点 → 已完成。

## 字段

- 根节点：`schemaVersion: 1`、`project.name`、`project.description`、`timeline`、`laterRequirements`。
- `project.language` 为可选兼容字段，允许值只能是 `zh-CN` 或 `en`。新建看板应写入它；缺失时首次生成按项目用户可见文档文本确定性识别：统计汉字字符数与拉丁词 token 数，满足 `han >= max(2, latinWords)` 才使用 `zh-CN`，其余（包括无文本或不明确）回退 `en`。已有有效值优先沿用，用户明确指定语言优先于自动识别。不要依据编程语言或源码标识符判断。
- timeline 节点必填：`id`、`title`、`outcome`、`role`；可选：`summary`、`date`、`evidence`、`replaces`、`rolledBackTo`。
- later requirement 必填：`title`、`source`、`status`；`status` 为 `uncommitted`、`planned` 或 `cancelled`。未承诺的想法才进入此处。
- `replaces`、`rolledBackTo`、`source` 必须引用已有节点；不要用它们伪造因果关系。

## 最小示例

```json
{
  "schemaVersion": 1,
  "project": { "name": "Demo", "description": "可信证据时间线" },
  "timeline": [
    {
      "id": "phase-one",
      "title": "第一阶段",
      "outcome": "completed",
      "role": "current_version",
      "evidence": "README.md"
    }
  ],
  "laterRequirements": []
}
```

页面没有 `current_goal` 时显示“当前阶段：未设定”“阶段状态：未开始”。

尚未运行的 provider、外部服务或人工验证，如果没有正在执行的证据，放入 `laterRequirements`；不要因此把 `current_version` 标为 `pending_confirmation`。
