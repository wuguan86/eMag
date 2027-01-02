# eMAG 卖家工具箱官网

独立的静态站点，使用 Vite、React、TypeScript 和 Lucide。首页、隐私政策、用户协议、用户中心、利润、佣金、FBE、仓储、Genius、GPSR 标签六个工具及 GPSR 指南分别构建到对应的目录页，另生成 `sitemap.xml` 和 `robots.txt`。其中 `privacy.html` 是官网和 Chrome 商店共用的完整公开政策。官网 GPSR 标签服务和账号 API 均使用同源 `/api/v1/` 路径，由 HTTPS 域名反向代理到后端。用户中心 `/account/` 从站点地图排除。其余官网工具为本机静态计算或排版。

官网的利润计算器在构建时直接引用同一仓库的 `plugin/src/utils/profit.ts` 和 `plugin/src/utils/emagMarket.ts`。本地开发和构建请保留相邻的 `plugin/src` 目录。RO 使用 RON，BG 使用 EUR，HU 使用 HUF。采购与头程以人民币输入，每单位当地货币对应人民币的汇率由卖家填写。费率、VAT 和结算口径须对照真实合同和最新资料核对。输入仅用于当前浏览器的本地计算。

官网与插件共用类目表、RO 履约与仓储规则、Genius 档位、GPSR 排版及离线字体。首次安装须同时安装相邻 plugin 的锁定依赖。标签编辑器、字体、类目表按需加载，字体许可见 /licenses/ 下的文本文件。RO 仓储按所选季节、最终库龄估算，BG 和 HU 费用手填。反推售价以 0.01 当地货币为步长分档计算。跨工具带入使用当前标签页的 sessionStorage，读取即清除。企业模板由用户主动保存至 localStorage。官网 GPSR 品名提炼和翻译使用插件同一品名服务。

## 本地开发

```powershell
npm ci --prefix ../plugin
npm ci
npm run dev
```

浏览器打开 Vite 输出的本地地址。Vite 将认证、会员和三语翻译请求代理到 `VITE_ACCOUNT_API_ORIGIN`，将匿名品名提炼请求代理到 `VITE_GPSR_API_ORIGIN`。用 Chrome 在 `http://127.0.0.1:5173/account/` 本地联调时，将 `VITE_ACCOUNT_API_ORIGIN` 设为 `http://127.0.0.1:8000`，并在后端的 `CORS_ALLOWED_ORIGINS` 中加入实际打开的 Vite 来源。Chrome 支持在回环地址使用 Secure Cookie，正式环境使用 HTTPS。安装按钮默认指向插件的 Chrome 应用商店详情页，商店链接和支持邮箱可在 `.env.local` 中设置。

```dotenv
VITE_CHROME_STORE_URL=https://chromewebstore.google.com/detail/fmmgoccclamilkekkclfbfkladoejdgm?utm_source=item-share-cb
VITE_SUPPORT_EMAIL=591004761@qq.com
VITE_GPSR_API_ORIGIN=https://emag.toutouapp.cn
VITE_ACCOUNT_API_ORIGIN=https://emag.toutouapp.cn
```

商店地址须使用 HTTPS。留空或无效时，安装按钮使用默认详情页地址。邮箱默认采用上架资料中的公开支持邮箱。官网内的隐私政策链接统一指向同目录的 `./privacy.html`。发布前应核实云平台、网络接入层和模型服务的实际保存规则。

## 检查与构建

```powershell
npm run test
npm run lint
npm run typecheck
npm run build
```

构建结果位于 `dist/`。官网页面均在构建时把 React 正文写入 HTML。关闭 JavaScript 可以阅读核心说明，开启后 React 接管已有内容，启用计算器和账户交互。Vite 构建插件依据路由清单写入各页标题、摘要和规范地址，并从站点地图排除用户中心。中文页面使用系统字体，不依赖远程字体 CDN。

## Nginx 静态发布

将本项目构建产生的 `dist/` 中全部文件上传到官网目录，例如 `/var/www/emag-site/`。这会让官网政策接管现有的 `/privacy.html` 地址；插件发布包里的同名摘要页不得另外覆盖它。以下配置需要替换域名和 HTTPS 证书路径，证书可由现有 ACME 工具签发。

```nginx
server {
    listen 443 ssl http2;
    server_name example.com www.example.com;
    root /var/www/emag-site;
    index index.html;

    ssl_certificate     /etc/letsencrypt/live/example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/example.com/privkey.pem;

    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;
    add_header X-Frame-Options DENY always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" always;

    location ~ ^/api/v1/gpsr/names/(refine|translate)$ {
        client_max_body_size 32k;
        proxy_read_timeout 25s;
        proxy_pass http://127.0.0.1:8001;
    }

    location ~ ^/api/v1/(auth/(challenge|register|login/password|login/sms|password/reset|me|sessions|sessions/[0-9a-f-]+|logout|account)|membership/(plans|me|redeem))$ {
        client_max_body_size 16k;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_pass http://127.0.0.1:8001;
    }

    location = / {
        expires -1;
        try_files /index.html =404;
    }

    location = /privacy.html {
        expires -1;
        try_files $uri =404;
    }

    location ~ ^/(?:tools/(?:profit-calculator|commission|fbe-calculator|storage-calculator|genius-calculator|gpsr-label)|guides/gpsr)/?$ {
        expires -1;
        try_files $uri $uri/ $uri/index.html =404;
    }

    location ~ ^/(?:tools|guides)/ {
        try_files $uri =404;
    }

    location = /sitemap.xml { expires 1h; try_files $uri =404; }
    location = /robots.txt { expires 1h; try_files $uri =404; }

    location /assets/ {
        expires 1y;
        try_files $uri =404;
    }

    location / { try_files $uri $uri/ =404; }
}

server {
    listen 80;
    server_name example.com www.example.com;
    return 301 https://$host$request_uri;
}
```

验证并重载 Nginx 前运行 `nginx -t`。确认 `/` 和 `/privacy.html` 返回 200，响应包含 HTTPS 安全头，安装按钮指向配置的商店地址。官网域名和插件连接同一 GPSR 品名服务；Nginx 将品名接口转发到本机 FastAPI，接口限流由 GPSR 服务现有的 Nginx 接入规则处理。不要将模型密钥写入官网环境变量或静态文件。

确认六个工具及指南路径带斜杠和不带斜杠时均能打开对应 `index.html`，刷新深层路径返回正确内容；不存在的工具路径必须返回 404。`sitemap.xml` 只包含首页、隐私页与六个公开工具页和 GPSR 指南。

## 发布前核对

- 配置并验证真实 Chrome 应用商店商品链接。
- 核实运营主体、支持邮箱、模型供应商、日志保留策略和第三方平台条款。
- 在 Chrome 应用商店开发者后台填写官网隐私政策的公开 HTTPS 地址。
- 使用真实域名配置 DNS、证书和 Nginx，再验证桌面与手机浏览器访问。
