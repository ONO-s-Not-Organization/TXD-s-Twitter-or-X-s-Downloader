# TXD 开发与维护

[返回首页](../README.md) · [使用指南](usage.md) · [Windows 工具](../tools/windows/)

TXD 由 **ONO's'Not Organization** 独立维护。普通用户只需安装 [TXD.user.js](../TXD.user.js)。开发时请修改 [src/](../src/)，根目录的脚本由构建工具生成，手动修改会被覆盖。

| 目录或文件 | 职责 |
| --- | --- |
| [src/main.js](../src/main.js) · [src/header.txt](../src/header.txt) | 入口、页面监听、下载任务、元数据与许可 |
| [src/core/](../src/core/) | 配置、浏览器兼容、设置、历史与通用工具 |
| [src/media/](../src/media/) | 推文接口与缓存、媒体解析、下载队列与 GIF 编码 |
| [src/ui/](../src/ui/) | 面板和按钮、样式、图标与中英文文案 |
| [tools/](../tools/) | 构建、发布与检查上游更新 |
| [tests/](../tests/) | 自动化测试 |

## 本地构建

使用 Node.js 20 或更新版本及 npm。在仓库目录运行：

```sh
npm ci --ignore-scripts
npm run build
npm run check
```

构建时将 JS、CSS 和图标打包到单个脚本，浏览器无需加载外部依赖。`npm run check` 会验证构建产物与源码一致，并运行启动、命名、队列、历史和版本测试。构建和检查都不会推送，也不会自行升版。

## 提交改动

1. 修改源文件，在仓库根目录运行 `npm run build` 和 `npm run check`。
2. 涉及界面或下载行为时，在脚本管理器中安装刚生成的 `TXD.user.js`，检查桌面端与移动端的实际表现。
3. 提交源码和对应的构建产物。请在拉取请求中说明要解决的问题、改动后的行为和验证方法。文档改动不需要手动升版。

## 检查上游更新

双击 [一键检查上游更新.cmd](../tools/windows/一键检查上游更新.cmd)，或运行 `npm run upstream`。工具会对比上次检查后的提交，首次检查以已移植的上游版本为基线。发现变化时，详细差异写入本机的 `reports/上游最近更新.diff`。检查不会自动合并或推送。

## 一键发布

仅供本仓库维护者使用。发布工具要求当前分支为 `main`，且 `origin` 指向本项目的 GitHub 仓库。

在 Windows 安装 Git、Node.js 和 npm，双击 [一键推送GitHub.cmd](../tools/windows/一键推送GitHub.cmd)。首次执行会从锁文件安装缺少的构建工具。命令行也可以使用 `npm run release`。首次提交可能需要设置提交身份并登录 GitHub。

发布器先检查远端 main。存在待发布改动时，按本机日期和远端版本生成 `YY.MM.DD`，同日追加 `.2`、`.3` 等。它同步更新源码头、发布脚本和 README，通过构建与测试后再提交推送。无改动不升版；远端领先时停止，推送失败可重新运行。仅提交项目源码、发布文件、构建配置、指定测试与工具、README 和 docs 下的 Markdown 文档，具体范围见 [release.js](../tools/release.js)。
