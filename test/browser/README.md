# 隔离浏览器交互测试

在仓库根目录执行（CI 使用 Node.js 22 和预装 Chrome 的非 root 运行器）：

```sh
npm ci --prefix scripts --ignore-scripts
node test/browser/run.mjs
```

第一步仅准备开发依赖，需要 npm 缓存或网络；已有 `scripts/node_modules` 时可跳过。第二步离线运行，不下载浏览器或依赖。默认使用 macOS 标准安装位置或 PATH 中的 Chrome/Chromium；也可将 `CHROME_BIN` 设为浏览器可执行文件的绝对路径，`DSH_BROWSER_MODULES` 设为包含 React 和 ReactDOM 18 UMD 的 `node_modules` 目录。缺少浏览器或依赖、超时、断言失败均以非零状态退出，不静默跳过。

运行器将 `lib/client.js` 复制到独立临时目录，仅在副本中暴露 `RemoteFilesPanel` 和 `SshGuideEntry`。无头 Chrome 以临时配置打开本地页面，使用真实 React、DOM、File 和 DataTransfer。页面禁止联网，模拟模块加载、标签页动作和 `fetch`，未约定请求会让测试失败。测试不启动 HTTP 服务、不打开远程调试端口，不读取 DSH 凭据或用户文件，结束后清理临时目录。

场景覆盖：

- 点击引导入口替换当前标签页。
- 同时挂载两个面板，每个上传按钮只触发本面板的文件输入框。
- 右侧进入目录再返回，不改变左侧导航。选择文件期间切换目录或服务器，旧选择均显示目标变化提示且不发请求。
- 左侧原选择仍然有效，验证暂存目标、上传内容、关闭与提交顺序及成功反馈。

测试会阻止系统文件对话框并派发 `change` 事件，不覆盖系统选择器、真实 SFTP、DSH 插槽或视觉效果。已连接宿主的端到端冒烟测试见 `test/ui`。
