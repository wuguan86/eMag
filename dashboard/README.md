# eMAG 运营后台

C4 管理端使用 React、TypeScript、Vite 和 Ant Design。复用 C1 的管理员账号、TOTP 和 Bearer 会话，以及 C2、C3 的账号和会员数据库。

## 本地启动

先按 [后端说明](../admin/README.md) 启动经过迁移的测试服务，并准备已启用 MFA 的测试管理员。在 `dashboard/` 执行以下命令。

```powershell
npm.cmd ci
npm.cmd run dev
```

打开 [本地运营后台](http://127.0.0.1:5175/)。默认代理 `http://127.0.0.1:8000`。后端使用其他本地端口时，在启动 Vite 的终端设置 `$env:DASHBOARD_API_TARGET='http://127.0.0.1:8001'`。浏览器内的管理员令牌仅保存在当前页面内存，刷新页面后需要重新登录，点击「退出登录」会撤销服务端会话。

## 操作验收

使用隔离的测试库、测试管理员和测试卖家执行。

1. 用测试管理员完成 MFA，打开工作台，核对健康检查和会员、额度数据的来源和更新时间。
2. 用带空格的国际手机号查询卖家，再用返回的用户 ID 查询同一账号。在有两个活动设备的卖家上先撤销一台，再停用账号。核对两台设备的旧会话均失效，恢复账号后需要重新登录。
3. 创建套餐并发布。复制已发布的套餐版本 ID，创建兑换活动、保存一次性展示的测试兑换码并关闭弹窗。活动列表只能读到活动摘要。停用前用一枚有效测试码验收兑换，停用后用另一枚码验证拒绝。
4. 进入会员调整页，按卖家 ID 查询，用已发布的版本赠送权益，再核对延期或撤销后的流水。
5. 以有额度权益的测试卖家调用后端额度预占接口，然后用同一请求标识提交 `{"status":"unknown"}` 结算。在运营端按流水选择明确失败或成功，核对预占释放或计入消耗。操作路径和测试账号准备方法见 [后端说明](../admin/README.md#会员与额度)。
6. 在审计页用管理员 ID 和操作类型筛选，展开记录核对目标、原因及变更结果。退出后受保护的页面回到登录界面。

## 构建和部署

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```

将 `dist/` 部署到独立的运营 HTTPS 站点。页面使用散列路由，浏览器刷新时静态站点入口仍为 `index.html`。后端升级使用现有 C3 数据库结构。部署时先升级后端，再上载新的管理端产物。现有直接调用管理写接口的脚本须按 [后端说明](../admin/README.md#运营后台接口) 补充操作原因。

以下为该 HTTPS 站点的 Nginx 路由片段。把静态目录和本机后端监听地址替换为部署值。登录限流区在 `http` 上下文定义，例如 `limit_req_zone $binary_remote_addr zone=dashboard_login:10m rate=10r/m;`。

```nginx
root /srv/emag/dashboard;
index index.html;
access_log off;
client_max_body_size 16k;

location = /health {
    proxy_pass http://127.0.0.1:8001;
}

location = /api/v1/admin/auth/login {
    limit_req zone=dashboard_login burst=3 nodelay;
    limit_req_status 429;
    proxy_pass http://127.0.0.1:8001;
}

location ~ ^/api/v1/admin/(auth/(me|logout)|overview|audit|users/(lookup|[0-9a-f-]+/(status|sessions(/revoke)?))|membership/(plans(/[0-9a-f-]+/publish)?|campaigns(/[0-9a-f-]+/disable)?|grants|users/[0-9a-f-]+|[0-9a-f-]+/change)|quotas/pending(/[0-9a-f-]+/reconcile)?)$ {
    proxy_pass http://127.0.0.1:8001;
}

location / {
    try_files $uri $uri/ =404;
}
```
