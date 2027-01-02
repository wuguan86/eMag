# GPSR 品名服务

Chrome 扩展调用 FastAPI，FastAPI 通过兼容 OpenAI Chat Completions 的接口提炼商品原标题并翻译短品名。部署配置适用于个人或小团队，每次操作发送的业务数据为品名和原文语言。

## 本地运行

在 `admin` 目录执行以下命令，使用 Python 3.11 或更新版本。

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
```

配置模型供应商的 `LLM_BASE_URL`、`LLM_MODEL` 和 `LLM_API_KEY`。`LLM_MODEL` 用于从原标题提炼短品名；中文短品名的 RO/BG/HU 翻译默认使用百炼 `qwen-mt-flash`，可通过 `LLM_TRANSLATION_MODEL` 覆盖模型名。
`LLM_BASE_URL` 填供应商的接口基础地址，例如 `https://api.example.com/v1`，应用会追加 `/chat/completions`。
品名提炼保持匿名可用。三语翻译需要登录并按一次用户任务扣减权益，插件令牌或官网安全 Cookie 仅用于会话验证，`LLM_API_KEY` 仅保存在服务端。
如果提炼模型默认开启深度思考且接口支持 `enable_thinking`（例如 `qwen3.8-flash`），可在 `.env` 中设置 `LLM_ENABLE_THINKING=false`。该选项仅发送给提炼模型。翻译服务对中文短品名并发请求三种目标语言，单路超时或返回无效内容时接口返回错误，前端可重试。修改配置后重启服务。

本地测试账号流程时可在 `.env` 设置 `SMS_MOCK=true`。发送验证码接口返回 200，验证码只输出在后端终端日志中，不包含在 HTTP 响应里，也不会调用阿里云。完成本地开发后设回 `SMS_MOCK=false`，真实短信流程需要配置阿里云 Dysmsapi 凭据、签名和模板。

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --env-file .env --host 127.0.0.1 --port 8000 --no-access-log
```

在另一个终端检查服务并运行测试。

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
.\.venv\Scripts\python.exe -m pytest -q
```

## 云服务器部署

在云服务器的 `admin` 目录创建并填写 `.env`，将容器端口绑定到本机，由 Nginx 提供 HTTPS 公网入口。公网流量必须经过启用 IP 限流的 Nginx，不要直接暴露 Uvicorn 端口。数据库使用独立的 `emag_toolbox`，不得复用其他项目的数据库或数据库账号。

```sh
chmod 600 .env
docker network create emag-backend
docker network connect emag-backend mysql-server
docker exec -it mysql-server mysql -uroot -p
# 在 MySQL 提示符执行，应用账号只获得新库权限
CREATE DATABASE emag_toolbox CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'emag_app'@'%' IDENTIFIED BY '替换为运行账号强密码';
CREATE USER 'emag_migrator'@'%' IDENTIFIED BY '替换为迁移账号强密码';
GRANT SELECT, INSERT, UPDATE, DELETE ON emag_toolbox.* TO 'emag_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON emag_toolbox.* TO 'emag_migrator'@'%';
CREATE USER 'emag_backup'@'%' IDENTIFIED BY '替换为备份账号强密码';
GRANT SELECT, SHOW VIEW, TRIGGER ON emag_toolbox.* TO 'emag_backup'@'%';
FLUSH PRIVILEGES;
EXIT;

# 生成 ADMIN_MFA_ENCRYPTION_KEY 与至少 32 字节的 AUTH_SECRET 后，将短信专用阿里云 RAM 凭据、签名、模板、数据库连接和密钥写入权限为 600 的 .env。
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
docker compose build
docker compose run --rm app alembic upgrade head
docker compose run --rm -it app python -m app.bootstrap_admin
docker compose up -d
curl -fsS http://127.0.0.1:8001/health
```

Compose 中的外部网络 `emag-backend` 需预先存在，MySQL 容器也要加入该网络。首次部署按上面的顺序构建镜像、执行迁移、初始化管理员，再启动应用。以后更新在新代码上传完成后运行 `docker compose build`、`docker compose run --rm app alembic upgrade head` 和 `docker compose up -d`。迁移在应用启动之前执行。C1 服务绑定本机 8001，原 8000 服务可先保留用于回退。启动后验证 `/health`、匿名品名接口和管理员登录。管理员通过 `/api/v1/admin/auth/login` 提交用户名、密码和 TOTP 动态码，后续管理请求携带短期 Bearer 会话令牌。

将下面的 Nginx 规则并入现有 HTTPS 站点配置，在 `http` 上下文定义限流区。`server_name` 和证书路径必须使用已配置的真实域名。请求体限制为 16 KiB，代理只开放健康检查、品名、管理认证、账号、会员和额度接口，其余路径返回 404。认证接口每个 IP 限 10 次/分钟并允许最多 3 个突发请求，应用还会按手机号、来源和每日预算再次限制短信挑战。

```nginx
limit_req_zone $binary_remote_addr zone=gpsr_api:10m rate=10r/m;
limit_req_zone $binary_remote_addr zone=gpsr_names:10m rate=30r/m;

server {
    listen 443 ssl;
    server_name gpsr.example.com;
    ssl_certificate     /etc/letsencrypt/live/gpsr.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/gpsr.example.com/privkey.pem;
    client_max_body_size 16k;
    access_log off;

    location = /health {
        proxy_pass http://127.0.0.1:8001;
    }

    location ~ ^/api/v1/admin/auth/(login|me|logout)$ {
        limit_req zone=gpsr_api burst=3 nodelay;
        limit_req_status 429;
        proxy_pass http://127.0.0.1:8001;
    }

    location ~ ^/api/v1/auth/(challenge|register|login/password|login/sms|password/reset|me|sessions|sessions/[0-9a-f-]+|logout|account)$ {
        limit_req zone=gpsr_api burst=3 nodelay;
        limit_req_status 429;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_pass http://127.0.0.1:8001;
    }

    location ~ ^/api/v1/(membership/(plans|me|redeem)|quotas/reservations(/[A-Za-z0-9_-]+/settle)?)$ {
        limit_req zone=gpsr_api burst=3 nodelay;
        limit_req_status 429;
        proxy_pass http://127.0.0.1:8001;
    }

    location ~ ^/api/v1/admin/(membership/(plans(/[0-9a-f-]+/publish)?|campaigns(/[0-9a-f-]+/disable)?)|membership/grants|membership/[0-9a-f-]+/change|quotas/reservations/[A-Za-z0-9_-]+/reconcile)$ {
        limit_req zone=gpsr_api burst=3 nodelay;
        limit_req_status 429;
        proxy_pass http://127.0.0.1:8001;
    }

    location ~ ^/api/v1/gpsr/names/(refine|translate)$ {
        limit_req zone=gpsr_names burst=5 nodelay;
        limit_req_status 429;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 25s;
        proxy_pass http://127.0.0.1:8001;
    }

    location / {
        return 404;
    }
}
```

切换前在测试域名或本机通过 `127.0.0.1:8001` 验证品名 API 和管理登录。执行 `nginx -t` 后 reload，确认公网健康检查、品名 API 和 CORS 正常，再停止旧的 `emag-gpsr-admin` 容器。回退时将 Nginx upstream 改回 8000 并 reload，保留新数据库迁移记录供修复，不删除新库。

设置 `CORS_ALLOWED_ORIGINS` 为官网和扩展的完整来源地址，多个来源用逗号分隔，不带路径且不使用 `*`。仓库官网来源为 `https://emag.toutouapp.cn`，插件固定扩展 ID 对应 `chrome-extension://fmmgoccclamilkekkclfbfkladoejdgm`。管理端若使用独立域名，需将该真实 HTTPS 来源加入环境变量后重启。Nginx 变更先运行 `nginx -t`，通过后再 reload。

### 数据库迁移、备份和恢复

迁移由 Alembic 记录在 `alembic_version` 中。首次空库和后续升级使用同一命令，重复执行 `alembic upgrade head` 不会重复建表。执行迁移前先备份专属业务库：

```sh
mysqldump --single-transaction --routines --triggers \
  -h 127.0.0.1 -P 3306 -u emag_backup -p emag_toolbox > emag_toolbox-$(date -u +%Y%m%dT%H%M%SZ).sql
```

恢复到隔离的空库时先创建目标库，再导入备份并确认关键表和记录数。MySQL DDL 可能隐式提交，失败迁移不能假定自动回滚。停止应用写入，保留失败输出及数据库备份，检查 `alembic_version` 和受影响表；优先修复迁移后重新运行升级。若部分 DDL 已落库且无法安全前滚，恢复备份到隔离库验证后再切换，禁止直接删除版本记录或在生产库盲目重跑手工 SQL。

数据库管理员、迁移账号、应用账号和备份账号分离。将现有 `mysql-server` 和新服务加入独立的 Docker 用户网络，容器之间通过 `mysql-server:3306` 通信，MySQL 不需要新增公网端口。运行服务只使用 `DATABASE_URL` 中的 DML 账号，Alembic 只使用 `MIGRATION_DATABASE_URL` 中的迁移账号。备份账号仅用于备份。

管理员 MFA 密钥用于加密数据库中的 TOTP 秘钥，必须持久备份并与数据库备份分开保存。`AUTH_SECRET` 用于短信验证码哈希和来源标识，轮换会使未消费验证码失效。阿里云短信访问密钥应使用仅有 Dysmsapi 发送权限的 RAM 子账号。短信接口配置单条 60 秒间隔、单来源每小时 10 次和全局每日 100 条预算，发送异常也消耗冷却和额度。丢失 MFA 密钥会令现有管理员无法登录，需要通过受控恢复流程重新初始化 MFA。

## 30 天应用日志

更新本次代码并重启服务后，品名服务按 UTC 日期将操作类型、成功状态或错误状态码及耗时写入 `logs/gpsr-YYYY-MM-DD.log`。默认保留当天及此前 29 个自然日，启动、请求写入以及每日 UTC 零点都会清理过期文件。应用日志字段仅包含固定操作描述、状态和耗时。

日志目录默认位于 `admin/logs`，可通过 `SERVICE_LOG_DIRECTORY` 设置。Docker 镜像已为非 root 应用用户准备 `/app/logs`。需要容器重建后延续日志时，可为该目录挂载命名卷。

~~~sh
docker compose up -d
~~~

自有服务的清理范围为该目录下的 `gpsr-YYYY-MM-DD.log`。原有容器输出日志、Nginx 错误日志、云平台日志及模型平台的数据保存需要分别核实与配置。上方示例关闭了 Nginx 访问日志，Uvicorn 启动命令也关闭访问日志。将日志策略写入公开政策前应确认已在线部署并生效。

## 构建插件并联调

在 `plugin` 目录执行以下命令。正式部署填 HTTPS 站点根地址，本地联调可用 `http://127.0.0.1:8000`。

```powershell
$env:VITE_GPSR_API_ORIGIN = 'https://gpsr.example.com'
$env:VITE_ACCOUNT_API_ORIGIN = 'https://emag.toutouapp.cn'
npm ci
npm run build
```

在 Chrome 加载或重新加载 `plugin/dist`，打开 eMAG 或 1688 商品页即可使用品名提炼和翻译，无需填写服务令牌。

打开一条 eMAG 或 1688 商品详情，点击「从当前商品导入」，检查原标题完整、短品名保留商品类别和必要规格，再点击「翻译并生成三语品名」，核对中文、RO、BG 和 HU。服务地址变更后重新构建并加载插件。

## 接口

| 请求                                  | JSON 输入                                  | 成功响应                                     |
| ----------------------------------- | ---------------------------------------- | ---------------------------------------- |
| `GET /health`                       | 空                                        | `{"status":"ok"}`                        |
| `POST /api/v1/gpsr/names/refine`    | `{"name":"商品原标题","sourceLanguage":"zh-CN"}` | `{"name":"短品名"}`                         |
| `POST /api/v1/gpsr/names/translate` | Bearer 或 Cookie、`Idempotency-Key`、品名和原文语言 | 包含 `zh`、`ro`、`bg`、`hu` 的 JSON 对象，按一次用户任务扣额度 |
| `POST /api/v1/admin/auth/login`     | 用户名、密码和 TOTP 动态码                         | 短期 Bearer 会话令牌                           |
| `GET /api/v1/admin/auth/me`         | Bearer 管理员会话                             | 当前管理员 ID 和角色                             |
| `POST /api/v1/admin/auth/logout`    | Bearer 会话                                | 撤销当前会话并写入审计                              |
| `POST /api/v1/auth/challenge`       | 手机号和用途 `register`、`login` 或 `reset`      | 统一的验证码发送结果                               |
| `POST /api/v1/auth/register`        | 手机号、注册验证码和至少 10 位密码                      | 官网安全 Cookie 会话                           |
| `POST /api/v1/auth/login/password`  | 手机号、密码和客户端类型                             | 官网 Cookie 或扩展 Bearer 会话                  |
| `POST /api/v1/auth/login/sms`       | 手机号、短信验证码和客户端类型                          | 官网 Cookie 或扩展 Bearer 会话                  |
| `POST /api/v1/auth/password/reset`  | 手机号、重置验证码和新密码                            | 密码更新并撤销全部设备                              |
| `GET /api/v1/auth/me`               | Cookie 或 Bearer 会话                       | 当前会员账号                                   |
| `GET /api/v1/auth/sessions`         | Cookie 或 Bearer 会话                       | 当前账号有效设备                                 |
| `DELETE /api/v1/auth/sessions/{id}` | Cookie 或 Bearer 会话                       | 撤销指定设备                                   |
| `DELETE /api/v1/auth/sessions`      | Cookie 或 Bearer 会话                       | 撤销全部设备                                   |
| `DELETE /api/v1/auth/account`       | Cookie 或 Bearer 会话                       | 移除账号手机号和密码，保留去标识化审计行                     |

提炼接口匿名访问，最多接收 2000 个 UTF-16 字符，并按来源 IP 每分钟最多 5 次。翻译要求有效服务端会话和 `gpsr_translate` 权益，品名最多 160 个 UTF-16 字符且必须为单行；每用户每分钟最多 10 次、每来源 IP 每分钟最多 30 次。当前单进程服务实例每分钟最多接收 300 次品名请求。反向代理另按来源 IP 限流，应用层还会独立校验。原文语言可选 `zh-CN`、`ro`、`bg`、`hu`、`en`。如果原文语言与某个输出字段相同，该字段直接复用品名。

翻译请求携带 `Idempotency-Key` 和 `X-Client-Version`。未携带版本头的旧插件继续可用，并按 `legacy` 记录。服务日志每次只记录客户端版本，不记录品名、用户 ID 或令牌。版本覆盖情况可从保留 30 个 UTC 自然日的服务日志统计；只有连续 30 天所有翻译调用都带新版本号且没有 `legacy` 或 `invalid` 调用，才可另行移除旧客户端兼容。

品名接口使用稳定错误码：`invalid_input`、`auth_required`、`entitlement_required`、`quota_exhausted`、`rate_limited`、`result_pending_review`、`request_conflict`、`model_timeout`、`model_unavailable` 和 `service_unavailable`。登录失效可重新登录；额度不足、限流、待核实和服务错误会保留本地表单及草稿。

## 会员与额度

套餐版本通过 `POST /api/v1/admin/membership/plans` 创建，再通过 `/api/v1/admin/membership/plans/{id}/publish` 发布。发布版本只读，后续修改须创建新版本。管理员可建兑换活动并一次生成兑换码，管理端响应只在创建时返回明文兑换码，数据库仅保存 SHA-256 摘要。兑换活动按 UTC 时刻判断有效期，停用后不接受新兑换。

`GET /api/v1/membership/me` 同时供官网与插件读取权益、余额、重置时刻和更新时间。接口返回带时区的 UTC 时间戳。额度周期按 UTC 每月 1 日 00:00 重置，对应北京时间每月 1 日 08:00。官网与插件按北京时间显示精确时刻。多个有效会员的相同权益按额度较高者生效，延期按当前最长有效期顺延，会员实例保存开通时的套餐权益快照。

翻译调用在模型请求前事务预占一个 `gpsr_translate` 单位，成功后结算一个单位，确定失败释放额度。模型超时、上游连接中断或请求取消时保留预占并标记待核实，由管理员查询供应商结果后调用 `/api/v1/admin/quotas/reservations/{request_id}/reconcile` 结算。相同 `Idempotency-Key` 返回原任务状态或已缓存译文，不会重复调用模型。额度流水和会员调整均可通过审计记录追溯。

### 运营后台接口

管理端使用 C1 的 MFA Bearer 会话，部署和页面验收见 [运营后台说明](../dashboard/README.md)。管理写入请求，包括创建和发布套餐、创建和停用兑换活动、会员调整、额度对账、用户状态与会话管理，均须在 JSON 请求体填写 3 至 500 字的 `reason`。C1 主动退出仍沿用无参数接口并记录固定原因。写入与审计在同一事务提交。

用户按手机号或 ID 通过 `POST /api/v1/admin/users/lookup` 精确查询。例如 `{"by":"phone","value":"+8613800000000"}`。活动设备列表返回设备类型和时间。停用账号和撤销活动会话同时提交，恢复账号后需重新登录。管理查询和操作响应均使用 `Cache-Control: no-store`。

运营端通过 `GET /api/v1/admin/quotas/pending` 查看待核实流水，并使用返回的流水 ID 调用 `POST /api/v1/admin/quotas/pending/{id}/reconcile`。原按请求标识的对账路径仍可用。审计使用 `GET /api/v1/admin/audit`，可按带时区的 `start`、`end`、`actor_id` 和 `action` 筛选，每页 20 条，默认最近 7 天，单次时间范围上限为 90 天。

### 在本地创建 C3 验收数据

让本地服务的 `DATABASE_URL` 和迁移命令的 `MIGRATION_DATABASE_URL` 使用各自账号连接 `emag_toolbox_test`，运行 `./.venv/Scripts/python.exe -m alembic upgrade head` 后启动 Uvicorn。在 MySQL 测试连接中用 `SELECT DATABASE();` 核对数据库名。若测试库还没有管理员，在当前 PowerShell 会话配置 `DATABASE_URL` 和与 Uvicorn 一致的 `ADMIN_MFA_ENCRYPTION_KEY`，再执行 `./.venv/Scripts/python.exe -m app.bootstrap_admin`，将返回的 TOTP 设置链接导入认证器。

1. 打开 [本地 Swagger](http://127.0.0.1:8000/docs)，用 `POST /api/v1/admin/auth/login` 输入测试管理员用户名、密码和 TOTP。点击 **Authorize**，填返回的 `access_token`，输入时省略 `Bearer ` 前缀。
2. 在 `POST /api/v1/admin/membership/plans` 创建套餐，输入 `{"plan_code":"c3-test","name":"C3 测试套餐","entitlements":{"gpsr_translate":{"monthly_limit":1}},"reason":"本地验收套餐"}`，复制响应 `id`。
3. 用 `POST /api/v1/admin/membership/plans/{plan_id}/publish` 发布该 ID，请求体为 `{"reason":"本地验收发布"}`。
4. 在 `POST /api/v1/admin/membership/campaigns` 填下面的 JSON，将 `plan_version_id` 和时间替换为本次的值，让当前 UTC 时间落在活动区间内。PowerShell 可用 `[DateTime]::UtcNow.AddMinutes(-5).ToString('o')` 生成开始时间，用 `[DateTime]::UtcNow.AddDays(1).ToString('o')` 生成结束时间。复制响应 `codes[0]`，在官网测试卖家的「会员权益」中兑换。检查套餐、到期时间、余额和重置时间。明文兑换码只在创建响应中返回。

```json
{
  "name": "C3 本地验收",
  "plan_version_id": "<上一步的套餐版本 ID>",
  "duration_days": 7,
  "total_limit": 1,
  "starts_at": "2027-01-01T00:00:00Z",
  "ends_at": "2027-02-01T00:00:00Z",
  "code_count": 1,
  "reason": "本地验收活动"
}
```

### 在 MySQL 测试库争抢最后一份额度和兑换名额

直接测试本地 Uvicorn 端口，避免代理限流把业务返回的 429 混入结果。用 `POST /api/v1/auth/login/password` 为测试卖家登录，填写 `client_type: "extension"` 取得 Bearer 会话。可使用两个独立会话登录同一卖家，再用两个不同卖家分别登录。

- **额度**。用一个本月尚未使用额度的测试卖家兑换上面的 1 次/月套餐。并发用这个卖家的两个会话向 `POST /api/v1/quotas/reservations` 发送不同的请求 ID。预期一个 200、一个 429，查询会员接口应显示 `reserved=1`、`available=0`。用成功的请求 ID 重发原请求，应返回 `replayed=true`。测试完成后对成功的请求调用 `POST /api/v1/quotas/reservations/{request_id}/settle`，请求体为 `{"status":"failed"}`，释放试验预占。这条测试路径无需调用模型。
- **兑换名额**。为同一套餐新建一个活动，设 `total_limit=1`、`code_count=2`。让两个不同的测试卖家各用一个兑换码并发请求 `POST /api/v1/membership/redeem`，用两个不同的请求 ID。预期一个 200、一个 400（名额已用完），新活动的 `redemption_campaigns.used_count` 和关联的 `redemption_records` 行数均为 1。用成功者的会话和原请求体重发，应返回同一个 `membership_id`，且 `replayed=true`。两个不同的码可以验证活动总名额，避免两个请求仅在单码上竞争。

可将下面代码保存为临时 `check_c3_race.py`，在 `admin` 目录用 `./.venv/Scripts/python.exe ./check_c3_race.py` 运行。分别选 `quota` 和 `redeem`。脚本同步发出请求、检查重放，并在额度测试后释放占用。重跑兑换测试时创建新活动。

```python
from concurrent.futures import ThreadPoolExecutor
from getpass import getpass
from threading import Barrier
from uuid import uuid4

import httpx

base_url = 'http://127.0.0.1:8000'
mode = input('测试项目（quota 或 redeem）: ').strip()
if mode not in {'quota', 'redeem'}:
    raise SystemExit('请输入 quota 或 redeem。')

tokens = [getpass(f'测试会话 {index + 1} 的 Bearer token: ') for index in range(2)]
headers = [{'Authorization': f'Bearer {token}'} for token in tokens]
with httpx.Client(base_url=base_url, timeout=15) as client:
    users = [client.get('/api/v1/auth/me', headers=item).raise_for_status().json()['id']
             for item in headers]
    if (users[0] == users[1]) != (mode == 'quota'):
        raise SystemExit('额度测试需要同一卖家，兑换测试需要两个不同卖家。')
    if mode == 'quota':
        status = client.get('/api/v1/membership/me', headers=headers[0]).raise_for_status().json()
        quota = next((item for item in status['quotas'] if item['entitlement_key'] == 'gpsr_translate'), None)
        if quota is None or quota['available'] != 1:
            raise SystemExit('测试卖家当前需要恰好剩余 1 次翻译额度。')
        reserved_before = quota['reserved']

path = '/api/v1/quotas/reservations' if mode == 'quota' else '/api/v1/membership/redeem'
payloads = [{'request_id': uuid4().hex} for _ in range(2)]
for index, payload in enumerate(payloads):
    if mode == 'quota':
        payload.update(entitlement_key='gpsr_translate', units=1)
    else:
        payload['code'] = getpass(f'活动兑换码 {index + 1}: ')
if mode == 'redeem' and payloads[0]['code'] == payloads[1]['code']:
    raise SystemExit('请输入同一活动下的两个不同兑换码。')

start = Barrier(2)

def submit(index):
    with httpx.Client(base_url=base_url, timeout=15) as client:
        start.wait(timeout=5)
        return client.post(path, headers=headers[index], json=payloads[index])

with ThreadPoolExecutor(max_workers=2) as executor:
    results = list(executor.map(submit, range(2)))

codes = sorted(response.status_code for response in results)
print('并发请求状态码', codes)
assert codes == ([200, 429] if mode == 'quota' else [200, 400]), codes
winner = next(index for index, response in enumerate(results) if response.status_code == 200)
with httpx.Client(base_url=base_url, timeout=15) as client:
    try:
        replay = client.post(path, headers=headers[winner], json=payloads[winner]).raise_for_status().json()
        assert replay['replayed'] is True
        if mode == 'redeem':
            assert replay['membership_id'] == results[winner].json()['membership_id']
        else:
            status = client.get('/api/v1/membership/me', headers=headers[winner]).raise_for_status().json()
            quota = next(item for item in status['quotas'] if item['entitlement_key'] == 'gpsr_translate')
            assert quota['available'] == 0
            assert quota['reserved'] == reserved_before + 1
        print('原请求重放校验通过。')
    finally:
        if mode == 'quota':
            request_id = payloads[winner]['request_id']
            client.post(f'{path}/{request_id}/settle', headers=headers[winner],
                        json={'status': 'failed'}).raise_for_status()
```
