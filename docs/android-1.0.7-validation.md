# Kotomino Android 1.0.7 优化与验证记录

日期：2026-12-04（北京时间）。

基线：`main` 提交 `472380877be587a718a6b9bdf2718325adc8c2db`，Android 1.0.6。优化分支：`feat/android-mobile-polish`。

本轮整合了既有离线图解候选 `5568c8dd320f167915ffd7f4346b616d315b7166` 与精确计算候选 `60361d9c6b58196fa83573c7ee8b223d3ca9eaab`，在此基础上修复手机交互，并重新生成实际打包使用的前端资源。

## 用户可见的改动

1. **错误格定位。** 保留原有数值错误信息，增加矩阵名称和零基行列坐标，供工作台高亮、读屏描述及聚焦使用。支持 A、B、b，计算和切换运算两条入口均可定位。修正值后清除过期错误。
2. **继续计算。** 矩阵结果可直接填入 A，使用原始精确分数字符串，不经过浮点转换。填入后清除旧结果，草稿可恢复。超过每格 40 字符的结果在写入前被拒绝。
3. **横屏键盘。** 在矮横屏中将信息、移动按钮与数字键左右排布；极矮屏进一步压缩间距。根据键盘实测高度留出滚动空间，并保持当前格处于固定顶栏与键盘之间。宽矩阵保留行号，自动横滚定位。
4. **历史页。** 切换页面时回到顶部，避免沿用计算步骤的旧滚动位置。安卓返回按“弹窗 → 数字键盘 → 历史回工作台 → 退出”的顺序处理；增加 Activity 销毁状态保护。
5. **手机布局。** 运算切换与示例放在标题卡上方两侧，标题与说明获得完整宽度；增大矩阵格、尺寸选择和顶部操作的触控区域。保留玻璃主题与原有主题构建入口；公开仓库没有附带琴美图片素材。
6. **离线图解。** 公式排版资源失败或超时时，保留文本结果、推导和交互图解；重试排版不丢失图解进度。
7. **精确计算。** 余子式、伴随矩阵与克莱姆法则使用清分母后的 Bareiss 消元，保持精确有理数结果。[独立正确性与性能记录](exact-matrix-performance.md)。

## 自动化验证

| 验证 | 结果 | 范围 |
| --- | --- | --- |
| `npm ci --no-audit --no-fund` | 通过 | 使用原有锁定依赖 |
| `npm run build` | 通过 | 重新生成 workbench 与公式排版 bundle |
| `npm test` | 40/40 通过 | 数学、文本输入、草稿、数值编辑、OCR 分割 |
| `tests/mobile-workbench.browser.mjs` | 10/10 通过 | A/B/b 错误定位、切换运算、结果复用和恢复、返回协议、历史滚动、键盘 |
| `tests/spectrum-offline.browser.mjs` | 4/4 通过 | JS/CSS 失败后重试、加载超时、图解进度、面积与方向 |
| `:app:compileDebugJavaWithJavac` | 通过 | Java 壳及 Android 依赖编译 |
| `:app:assembleDebug` | 通过 | 实际生成 1.0.7 APK，33 项 Gradle 任务 |
| `apksigner verify` | 通过 | APK v2 调试签名 |
| APK assets 字节比对 | 26/26 一致 | 与当前 `dist/` 相同，缺失、额外、差异均为 0 |
| `git diff --check` | 通过 | 补丁格式 |

浏览器测试使用 Chromium 158，通过 Playwright 的触屏视口及本地资源路由执行。所有应用请求限定为随包资源；测试中没有外部资源请求或未捕获页面异常。覆盖 `320×640`、`393×852`、`640×320`、`740×280`、`852×393`。原生返回测试执行从 `MainActivity.java` 提取的实际脚本，验证消费顺序；它不等于运行 Android 系统返回手势。

独立复测在 `640×320` 下确认所有 22 个键盘按钮完整可见、中心可命中；键盘无需内部滚动，当前格在顶栏和键盘之间。历史页从 `scrollY=530` 切换后为 `0`。8×8 末格为空时只标记并定位该格，修正后错误清除。

复现命令：

```sh
npm ci --no-audit --no-fund
npm test
npm run build
# 如需指定本机安装位置，设置 PLAYWRIGHT_MODULE 与 CHROMIUM_PATH。
node --test tests/mobile-workbench.browser.mjs tests/spectrum-offline.browser.mjs
cd android
./gradlew :app:assembleDebug
```

## Android 包

- 应用 ID：`io.github.gangqipengyehub.kotomino`。
- 版本：`1.0.7`，`versionCode 8`。
- `minSdk 26`，`targetSdk 35`，`compileSdk 35`。
- 构建工具：Temurin JDK 21、Gradle 8.11.1、Android SDK 35、Build Tools 35.0.0。
- 产物为调试测试 APK。正式签名、应用商店审核及发布不包含在本轮。
- APK：`kotomino-1.0.7-debug.apk`，4,952,751 字节（约 4.72 MiB）。
- SHA-256：`d78008fd8eb166fdc876cd7cfd01fc63d831eee1d42029e303de5c616d06a3cf`。
- `aapt dump badging` 已确认包名、版本与 SDK；`aapt dump permissions` 确认 Manifest 未声明 `uses-permission`。
- APK 中 26 个应用资源与 `dist/` 逐字节一致；OCR 模型按原有构建规则由 `.gz` 改名为 `.gz.bin`，内容保持一致。
- 调试签名证书 SHA-256：`42d1605d1c3531da6e4714766f7f99ffe0b9e6ec3aefd50fcc8ebfc79f1a3351`。此处仅记录公钥证书指纹，不包含签名私钥。

界面预览来自浏览器触屏视口，使用默认示例数据：[手机工作台](screenshots/mobile-workbench.png)、[横屏数字键盘](screenshots/mobile-landscape-keypad.png)。

现有安装若与测试 APK 的签名不同，Android 会拒绝覆盖安装。不要为了测试而直接卸载含有草稿和历史的旧安装；需要用原有签名重新构建才能作为同包名覆盖更新。本轮没有原有签名文件，也没有验证用户手机上的覆盖安装。

## 仍需真实 Android / ColorOS 验收

- 系统返回键、返回手势及系统输入法的收起顺序。
- 手机状态栏、导航栏、挖孔和横竖屏切换。
- 系统图片选择器、真实截图 OCR、切到后台再恢复。
- 断网启动、在目标 System WebView 上的公式加载及重试。
- 旧安装覆盖升级、数据保留、同机大矩阵性能。

本轮所有构建与测试在本地执行，没有触发 GitHub Actions，也没有发布到应用商店。
