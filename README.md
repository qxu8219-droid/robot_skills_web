# Robot Skills Web

机器人技能库与双向回放平台的 Web 前端。v1.0 以 R1 Pro 捡包布为首个场景。当前联调模式接入 Robot Skills 后端 0.4.0，支持本机仿真和隔离回环，关闭真机操作。

## 本地运行

按 `bun.lock` 安装前端依赖。在已安装 Node.js、npm 和 Bun 的环境运行 `bun install --frozen-lockfile`。

- `npm run dev` 启动原有浏览器演示，使用本地合成数据，端口为 3000。
- `npm run dev:api` 启动[本地联调页面](http://127.0.0.1:5173/)，使用 HTTP 和 SSE。默认后端为 `http://127.0.0.1:18000/api/v1`。可用 `VITE_API_BASE` 指定其他本机地址和端口。使用 `?role=observer` 查看只读会话。
- `npm run build` 构建演示版，`npm run build:api` 构建联调版。后端地址在构建时确定。

**联调后端**需要独立的本机服务和 worker。已在相邻的后端仓库安装开发环境时，可在前端根目录另开终端执行以下命令。每次生成独立数据目录，保留目录可复查记录。

```bash
cd ../backend
mkdir -p .tmp
data_dir=$(mktemp -d "$PWD/.tmp/web-XXXXXXXX")
echo "$data_dir"
ROBOT_SKILLS_DATA_DIR="$data_dir" ROBOT_SKILLS_R1_MODE=off \
  .venv/bin/robot-skills serve --port 18000
```

默认可用虚拟双臂、虚拟单臂和 R1 Pro 隔离回环。已备好本机仿真依赖时，可将命令最后一行换成 `bash scripts/with-simulation.sh robot-skills serve --port 18000`。使用自定义端口时，后端的浏览器来源配置应包含实际前端地址。停止服务可在对应终端按 Ctrl+C。

首次使用可在回放工作台选择自动生成合成输入和虚拟双臂，生成并校验计划后手动启动。也可从轨迹数据页导入后端的 `contracts/examples/demo.r1traj`。运行和轨迹可分别用 `?run=运行ID`、`?episode=轨迹ID` 重新打开。

## 开发与验证

- [Git 协作与发布规范](CONTRIBUTING.md) 说明分支、提交、检查和审阅流程。运行 `bash scripts/check.sh` 检查 Git 差异、文档、类型并构建两种模式。
- `npm run test:integration` 使用临时数据目录、随机回环端口与 Chrome，依次验证接口契约、导入、技能、计划、运行和复盘。默认使用相邻后端仓库中的开发环境和 `/usr/bin/google-chrome`，可设置 `ROBOT_SKILLS_BACKEND`、`CHROME_PATH`。不需要启动已有服务。
- [联调记录与复验步骤](docs/v1.0/api-validation.md) 说明已验证范围、GPU 环境要求和现场待验收项。

## v1.0 设计与开发交接

- [前端产品需求与开发计划](docs/v1.0/frontend.md) 包含 8 个页面、3 条关键流程和逐页验收条件。
- [接口草案与联调用例](docs/v1.0/integration.md) 定义资源、运行状态、事件和共同测试场景。调用以版本化后端契约为准。

公开仓库只收录合成数据和允许公开的资源。私有模型、实际实验数据、连接参数与运行产物保留在本地。
