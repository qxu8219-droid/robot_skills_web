# Robot Skills Web 前端 Git 协作规范

本规范适用于前端仓库 `qxu8219-droid/robot_skills_web`。前后端独立提交和发布，通过版本化契约交接。Git 操作不授权部署服务或启动真机。

## 从任务到合并

1. 在前端仓库根目录运行 `git status -sb`、`git remote -v`、`git log -3 --oneline`。核对远端和当前分支，保留已有工作，避免把无关改动带入本次提交。
2. 运行 `git fetch origin`，从最新 `origin/main` 创建短分支，例如 `git switch --no-track -c feat/m1-skill-library origin/main`。按用途使用 `feat/`、`fix/`、`docs/`、`test/`、`chore/` 前缀。同一 PR 的修订沿用原分支，`main` 保持可复验。
3. 一个提交解决一个可验证的问题。按路径暂存，例如 `git add -- README.md CONTRIBUTING.md`。用 `git diff --cached --stat` 和 `git diff --cached` 检查范围、内容及敏感信息，运行下方提交前检查。提交标题用 `类型(范围): 变更摘要`，例如 `fix(p08): 重连后按事件序号去重`。正文说明兼容性和取舍。
4. 运行 `git push -u origin HEAD`，向 `main` 发起 PR。按 [PR 模板](.github/pull_request_template.md) 填写验收步骤、证据、接口影响、风险与回退方法。请独立审阅，尤其关注控制权限、重复发令及运行状态。修订推回原 PR，更新验证记录。
5. 合并前核对主线变化、PR 最新提交及检查结果。默认使用 squash 合并，需保留完整提交历史时使用 merge commit。合并后依次运行 `git fetch origin`、`git switch main`、`git merge --ff-only origin/main`。仅清理已合并且不再使用的分支。禁止强推 `main`、覆盖他人提交或绕过仓库保护。

## 提交前检查

- **所有变更**都运行 `bash scripts/check.sh`。脚本离线执行 `git diff --check` 和 `git diff --cached --check`，并核对工作区内协作文档和 v1.0 文档的行内相对链接。新文件需先按路径暂存，才能纳入 Git 差异检查。
- **页面或交互变更**按[前端开发计划](docs/v1.0/frontend.md)标明涉及的页面（P01–P08）和验收项（F01–F08）。用合成数据复现主流程及相关的加载、空结果、失败重试和服务不可达状态。附启动方式、模拟数据切换方法、浏览器、操作步骤和脱敏截图或录屏。
- **接口或事件变更**按[联调用例](docs/v1.0/integration.md)选取相关的 C01–C13。涉及运行控制时重点验证 C06、C07，确保双击、刷新和重连不会重复启动，观察者不能写入，断线或取消待确认时不会显示已停机。
- 统一检查还会执行 TypeScript 检查和两种模式的构建。修改服务调用、数据映射或相关页面时，按 [README](README.md) 运行 `npm run test:integration`。PR 分开记录模拟接口、后端联调、仿真和现场验证结果，列出未测项及原因。

## 接口、数据与发布

- 固定后端契约包版本。HTTP 以对应版本的 OpenAPI 为准，SSE 以运行事件 JSON Schema 为准。升级时在同一 PR 更新受影响的客户端类型、模拟响应、事件样例和回归用例。破坏性变更与后端约定新版本，并说明迁移方式和兼容范围。
- 模拟环境只用合成数据，不向真实设备发送请求。只提交源码、依赖清单与锁文件、配置模板、文档和可公开的测试资源。凭证、内部地址、本地环境配置、真实轨迹、设备日志、私有模型、依赖目录和构建产物不入库。提交截图或录屏前检查页面、地址栏及控制台。
- 对外发布时用注释标签 `v主.次.补丁` 标记已验收的前端提交，记录兼容的后端契约版本。里程碑分支不自动发布。线上回退用 `git revert` 提交修复 PR，核对回退版本与当前接口、浏览器缓存和本地草稿的兼容性。
