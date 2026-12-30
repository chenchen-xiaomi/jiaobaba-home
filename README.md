# 喵喵1的家 · jiaobaba-home

「八万 Muse 伴侣」的 Web 全栈系统：把七个面板（角色面板 / 声音 / 衣橱 / 相册 / 场景 / 故事空间 / 备份面板）集成为一个真 3D 全息空间。喵喵1全身立牌居中，十块光屏（状态、状态足迹、七个模块、关联记忆）圆周环绕，拖动只水平 360° 旋转，点人物面板一个个飞出 / 收回，1 分钟无操作自动进入空闲态。共享角色数据层，模块间自动联动，一屏零滚动，全分辨率自适应。

零外部依赖：只需要 Node.js ≥ 18，不用 `npm install`（3D 场景用 Three.js CDN，离线时 CSS 光圈兜底）。

**线上体验：https://jiaobaba-home.jiaobaba-home.workers.dev**

## 系统实图

![全息主页：人物居中，十块光屏环绕](docs/images/holographic-home.jpg)

*全息主页：面板悬浮最顶层环绕人物，点正面面板展开操作，拖动空白处水平旋转。*

![空闲态：面板收回](docs/images/idle-mode.jpg)

*空闲态：点人物收回全部面板（或 1 分钟无操作自动进入），只剩人物、光圈与粒子。*

![10 套主题配色](docs/images/themes.jpg)

*10 套主题配色：冰蓝深空、紫罗兰星云、玫瑰金粉、翡翠青、香槟金黑、樱花粉白、海盐蓝白、落日橘紫、薄荷绿、银灰极简，顶部色卡一键切换并保存。*

![衣橱 / 相册 / 场景真实素材](docs/images/gallery.jpg)

*衣橱、相册、场景均为真实图片素材，不用文字字牌代替。*

## 功能一览

- **真 3D 全息空间**（WebGL / Three.js）：地面网格、旋转光圈、粒子星尘，面板与场景同步水平旋转，俯仰锁定。
- **七模块完整集成**：角色面板、声音（Fish Audio 免费模型 `s3-pro-free`，默认少女音）、衣橱 15 套、相册 12 件、场景 4 个、故事空间、备份面板，内容与独立面板一比一。
- **状态与足迹**：状态、状态足迹、关联记忆各为独立环绕光屏。
- **点人物交互**：面板一个个依次飞出 / 逆序收回，带粒子爆发与光圈波纹。
- **空闲态**：今日一句、时钟、心情气泡、回忆照片漂浮、萤火粒子；1 分钟无操作自动进入。
- **10 主题切换**：选择保存，同步作用于 3D 场景，浅色主题文字可读。
- **全栈与持久化**：Node / Vercel / Cloudflare Workers 三端共用核心逻辑，线上 KV 持久化。

## 线上与仓库

- GitHub 仓库：[chenchen-xiaomi/jiaobaba-home](https://github.com/chenchen-xiaomi/jiaobaba-home)
- Cloudflare Workers 线上版：https://jiaobaba-home.jiaobaba-home.workers.dev （`*.workers.dev` 在国内基本打不开，绑自定义域名后国内才能稳定访问）
- Muse 内测试版：空间「喵喵1的家」，开发迭代先在这里测试，确认后再同步推送 GitHub 并部署 Cloudflare。

迭代流程：所有迭代走 PR、不直接推 main；分支按问题类型命名 `<类型>/<简短英文描述>`
（feat/ fix/ docs/ refactor/ style/ test/ chore/）。先在 Muse 测试版「喵喵1的家」体验，
用户确认可以了再合并 PR 并部署上线，未确认不得先行合并或部署。

## 启动

```bash
npm start          # 默认 http://localhost:3000
PORT=8080 npm start
npm run dev        # 开发模式（文件改动自动重启）
npm test           # 冒烟测试：起临时服务验证页面、API 与联动
```

首次启动会把 `src/seed.json` 复制为 `data/db.json` 作为本地数据库；之后所有改动持久化到该文件。删掉 `data/db.json` 即可重置为种子数据（喵喵1、衣橱 15 套、相册 12 件、场景 4 个）。

## 结构

```
bawan-companion-web/
├── package.json
├── wrangler.toml         # Cloudflare Workers 部署（主推）：Assets 托管 public/，/api/* 进 Worker
├── vercel.json           # Vercel 部署（备选）：/api/* rewrite 到 serverless 入口
├── api/index.js          # Vercel serverless 入口（复用 src/server.js handler）
├── .env.example          # 环境变量模板（复制为 .env 本地使用，勿提交）
├── src/
│   ├── core.js           # 核心逻辑：REST API + 联动规则 + Fish 代理（运行时无关，三端共用）
│   ├── server.js         # Node 适配层：本地 http + Vercel，文件数据层
│   ├── worker.js         # Cloudflare Workers 入口：内存/KV 数据层 + Assets 静态托管
│   └── seed.json         # 种子数据（已知资料，空白项不编造）
├── public/
│   ├── index.html        # SPA 入口（真 3D 全息空间）
│   ├── app.js            # 十块环绕光屏 + 七个模块视图，共享一份 state
│   ├── style.css         # 全息光屏 + 10 主题样式
│   └── assets/           # 人物立牌、相册 / 衣橱 / 场景真实图片
├── docs/images/          # README 系统实图
├── test/smoke.js         # 冒烟测试
└── data/                 # 本地数据库 db.json（已 gitignore）
```

## 模块联动

- 衣橱点「现在就穿这套」→ 角色面板「此刻的穿着」同步，状态足迹追加一条。
- 场景点「去这个场景」→ 角色位置同步。
- 相册收录新照片/视频 → 自动关联当时的服装与场景。
- 声音选定声线 → 同步到角色面板的声音字段。
- 故事空间开启支线 → 角色状态切到支线设定（地点/氛围）。
- 备份只导出所选范围的角色资料 JSON，绝不包含任何密钥。

开关默认值：主动找你关、自动备份关、NSFW 关、一人称视角开、自动联动开。

## 环境变量

| 变量 | 说明 |
|---|---|
| `PORT` | 服务端口，默认 `3000` |
| `FISH_API_KEY` | Fish Audio API Key。只从环境变量读取，绝不写进代码或仓库；未设置时声音模块显示「待连接」，试听接口返回 503 |
| `DATA_FILE` | 数据文件路径，默认 `./data/db.json` |

Fish Audio 模型固定为免费模型 `s3-pro-free`（请求头 `model: s3-pro-free`），代码中不可配置，避免误用付费模型。不绑卡、不充值、不订阅。

本地配置：

```bash
cp .env.example .env   # 填入 FISH_API_KEY 后用下面的方式启动
set -a; source .env; set +a; npm start
```

## API 概览

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康检查 |
| GET | `/api/state` | 全量状态（七模块共享） |
| PUT | `/api/character/profile` `/status` `/switches` | 角色资料 / 此刻状态 / 开关 |
| POST/DELETE | `/api/character/memories` | 关联记忆增删 |
| GET/POST/PUT | `/api/voice` `/voice/voices` `/voice/current` `/voice/params` | 声线与参数 |
| POST | `/api/voice/tts` | Fish TTS 试听（需 `FISH_API_KEY`） |
| POST | `/api/wardrobe` `/wardrobe/:id/wear` `/wardrobe/:id/favorite` | 衣橱 |
| POST | `/api/album` `/album/:id/favorite` `/album/:id/trash` | 相册 |
| POST | `/api/scenes` `/scenes/:id/go` | 场景 |
| POST/DELETE | `/api/stories` `/stories/:id/open` | 故事空间 |
| PUT/POST | `/api/backup/settings` `/backup/run` | 备份设置与导出 |

## 部署到 Cloudflare Workers（主推，国内访问优先）

仓库已带 `wrangler.toml` 与 `src/worker.js`：`/api/*` 进 Worker 复用 `src/core.js` 同一套路由，静态文件由 Workers Assets 托管 `public/`，无需构建命令。

方式一 CLI：

```bash
npx wrangler login
npx wrangler deploy          # 或 npm run deploy:cf
npx wrangler dev             # 本地模拟 Workers 运行（npm run dev:cf）
```

方式二 Dashboard 连 GitHub：Cloudflare Dashboard → Workers & Pages → Create → Import a repository，选 `chenchen-xiaomi/jiaobaba-home`，Build command 留空，Deploy command 用 `npx wrangler deploy`。之后 push 到 `main` 自动重新部署。

**绑自定义域名（国内能打开的关键）**：默认 `*.workers.dev` 在大陆基本被拦，必须绑自己的域名。域名 DNS 托管到 Cloudflare 后：Dashboard → Workers & Pages → `jiaobaba-home` → Settings → Domains & Routes → Add → Custom domain，填如 `home.example.com`；或在 `wrangler.toml` 取消 `routes` 注释改成自己的域名再 deploy。

**Fish 密钥**：`npx wrangler secret put FISH_API_KEY`（或 Dashboard → Settings → Variables and Secrets 添加 Secret）。不设置也能部署，声音模块显示「待连接」，试听接口返回 503。模型固定免费模型 `s3-pro-free`。

**持久化限制（重要）**：默认数据只存在 Worker 内存（种子兜底），isolate 回收/重新部署后回到 `src/seed.json`，多实例不共享。长期保存请开 KV（代码已支持，绑定名必须是 `BAWAN_KV`）：

```bash
npx wrangler kv namespace create BAWAN_KV
```

把返回的 id 填进 `wrangler.toml` 里注释掉的 `[[kv_namespaces]]` 并取消注释，再 deploy，之后改动自动写回 KV。D1 需另行把数据层改成 SQL，当前未接入，`wrangler.toml` 里只有预留说明。`/api/health` 会返回 `runtime: cloudflare-workers`、`persistence: memory-seed` 或 `kv` 明示当前模式。

## 部署到 Vercel（备选）

仓库已带 `vercel.json` 与 `api/index.js` serverless 入口，静态文件走 `public/`，`/api/*` 经 rewrite 复用 `src/server.js` 的同一套路由，无需构建命令、无需 `npm install`。

1. 打开 [vercel.com/new](https://vercel.com/new)，Import 本仓库（`chenchen-xiaomi/jiaobaba-home`）。
2. Framework Preset 选 **Other**，Root Directory 保持仓库根目录，Build Command 与 Output Directory 留空。
3. 在 Environment Variables 里按需添加 `FISH_API_KEY`（不加也能部署，声音模块显示「待连接」）。
4. Deploy。之后每次 push 到 `main` 自动重新部署。

也可以用 CLI：`npx vercel --prod`（在仓库根目录执行）。

**持久化限制（重要）**：Vercel serverless 文件系统只读，数据层自动落到 `/tmp`，同一实例存活期间改动保留，冷启动、重新部署或实例回收后回到 `src/seed.json` 种子数据；多实例之间不共享。也就是说线上版适合演示与轻量使用，长期数据请用备份面板导出 JSON 保存，或自托管（下方）/接外部数据库后再用。`/api/health` 会返回 `runtime: vercel-serverless`、`persistence: tmp-ephemeral` 明示当前模式。

## 自托管部署

任何能跑 Node ≥ 18 的环境即可：

```bash
git clone <仓库地址>
cd bawan-companion-web
FISH_API_KEY=<你的密钥> PORT=3000 npm start
```

注意：`data/db.json` 是单机文件存储，适合个人使用；多实例部署前需换成共享数据库。生产环境建议放在反向代理（Nginx/Caddy）之后并启用 HTTPS，密钥只通过部署平台的环境变量注入。

## 推送 GitHub

```bash
git remote add origin https://github.com/<你的账号>/bawan-companion-web.git
git push -u origin main
```

`.gitignore` 已覆盖 `.env` 与 `data/*.json`，密钥和个人数据不会进仓库。
