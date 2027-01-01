# 反向代理部署

PicFast 后端依赖请求头中的 `X-Forwarded-For` / `X-Real-IP` 来获取真实客户端 IP，用于限流、审计日志、注册记录等功能。

## 必须设置的反向代理头

请确保你的反向代理（nginx、Caddy、Traefik、SafeLine/雷池等）至少传递以下请求头：

### nginx

```nginx
location / {
    proxy_pass http://picfast_backend:8080;

    # 以下 4 个 header 为必须
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

### Caddy

```caddy
example.com {
    reverse_proxy picfast_backend:8080 {
        header_up Host {http.request.host}
        header_up X-Real-IP {http.request.remote}
        header_up X-Forwarded-For {http.request.remote}
        header_up X-Forwarded-Proto {http.request.scheme}
    }
}
```

### Traefik

Traefik 默认会将 `X-Forwarded-For`、`X-Real-IP` 等头设为受信头，无需额外配置。
如需显式声明，可以在入口点或路由上启用：

```yaml
entryPoints:
  websecure:
    address: ":443"
    forwardedHeaders:
      trustedIPs:
        - "10.0.0.0/8"
        - "172.16.0.0/12"
```

### SafeLine / 雷池

在站点配置中，确保以下 header 已启用（默认通常已启用 `X-Forwarded-For`）：

- `Host`
- `X-Forwarded-For`
- `X-Forwarded-Proto`

如果雷池内置 nginx 未自动添加 `X-Forwarded-For`，可在「高级配置」中手动添加：

```nginx
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Real-IP $remote_addr;
```

## 可信代理配置

为防止客户端伪造 IP（IP Spoofing），PicFast 支持配置可信代理 CIDR 列表。
仅在 `trusted_proxies` 中的来源 IP 会被信任，从而读取其转发的 `X-Forwarded-For` 头。

在 `config.yaml` 中配置：

```yaml
server:
  trusted_proxies:
    - "10.0.0.0/8"
    - "172.16.0.0/12"
    - "192.168.0.0/16"
```

或通过环境变量：

```bash
export PICFAST_SERVER_TRUSTED_PROXIES="10.0.0.0/8,172.16.0.0/12"
```

### 工作原理

1. 请求到达时，PicFast 在 RealIP 中间件之前，将握手时的 TCP 来源地址（`r.RemoteAddr`）保存到请求上下文
2. 若该原始地址属于 `trusted_proxies` 中的 CIDR，启用 `RealIP` 中间件从 `X-Forwarded-For` / `X-Real-IP` 头中解析真实客户端 IP
3. 若原始地址**不**在可信代理列表中，忽略所有代理头，防止客户端伪造 IP
4. 后续业务代码通过 `clientip.FromRequest(r)` 统一获取真实客户端 IP（基于上下文中的原始地址判定受信关系）

**注意**：未配置 `trusted_proxies` 时，`RealIP` 中间件不会生效，`X-Forwarded-For` 头将被忽略。

## 镜像变体

- **`latest` / `vX.Y.Z`（完整镜像）**：内置 libvips，支持 WebP 输出、文字水印、以及基于 `pg_dump` 的维护备份/恢复。
- **`slim` / `vX.Y.Z-slim`（精简镜像）**：纯 Go 构建（`CGO_ENABLED=0`，无 libvips），镜像更小、冷启动更快，推荐用于容器 PaaS。不支持 WebP 输出与文字水印，也不含 `pg_dump` 维护备份/恢复；注意即使未开启“去除 EXIF”，重新编码的图片也不会保留 EXIF 元数据，且无法对 WebP 源图做动态缩放/压缩——对 `.webp` 文件请求 `@w_`/`@q_` 变体将返回原图（WebP 缩略图仍可正常生成）。

## 健康检查端点

PicFast 在服务根路径暴露两个探针，适用于负载均衡器与容器平台的健康检查：

- `GET /healthz` — 存活探针，始终返回 200，不访问数据库或磁盘
- `GET /readyz` — 就绪探针，仅做数据库连通性检查，失败返回 503

如果反向代理只转发 `/api` 前缀，请确认这两个路径可达（或单独配置转发规则）。

## 数据库迁移

数据库迁移已嵌入二进制，服务启动时自动执行。容器 PaaS / 多副本部署时如需统一控制迁移时机：

```bash
export PICFAST_DATABASE_AUTO_MIGRATE=false
# 在启动服务前单独执行（同一镜像/二进制）
picfast migrate
```

- 多副本同时启动时，golang-migrate 用 PostgreSQL 会话级咨询锁串行执行迁移：只有一个实例实际应用迁移，其余实例等待后发现无变更即继续启动。
- 迁移失败时服务直接退出（与此前版本行为一致）。若应用账号没有建表/改表权限（部分托管 PG 会分配受限账号），请设置 `PICFAST_DATABASE_AUTO_MIGRATE=false`，并用有 DDL 权限的账号单独执行 `picfast migrate`。
- 因为迁移锁是会话级的，事务模式连接池（见下节）不能可靠地持有它：使用 Supabase `:6543` / Neon `-pooler` 等池化连接串时，请关闭自动迁移，并用直连/会话模式连接串执行迁移，例如 `PICFAST_DATABASE_URL=<直连串> picfast migrate`。

## 托管 Postgres 与连接池

使用事务模式（transaction mode）连接池的托管 Postgres（Supabase 的 `:6543` 端口、Neon 的 `-pooler` 主机、pgbouncer transaction pooling）时，pgx 默认的语句缓存在池化连接上不可靠 —— 在 `database.url` / `PICFAST_DATABASE_URL` 的查询串追加 `default_query_exec_mode=exec` 即可：

```
postgres://user:pass@host:6543/db?sslmode=require&default_query_exec_mode=exec
```

也可以改用直连/会话模式的连接串。后台任务的互斥锁使用事务级咨询锁，两种模式下均能正常工作。

连接池注意事项：

- 保持 `pool_max_conns >= 3`：后台任务运行期间会占用一条连接持有咨询锁，同时需要其它连接执行查询；启动时连接池过小会打印警告。
- 若服务端设置了 `idle_in_transaction_session_timeout`，不要低于约 60 秒：锁在整个任务事务期间保持，过短的超时会让数据库提前释放后台任务的锁。

## 后台任务（webhook 投递与清理）

PicFast 的后台任务包含 webhook 投递（outbox → 各订阅端点）与每小时清理（过期图片、webhook 投递日志、审计日志）。默认在进程内按 `webhook.worker_interval`（webhook）与每小时（清理）自动运行，适用于常驻部署。

设置 `webhook.enabled=false` 会暂停后台分发、投递和相关日志清理。上传、审核、删除仍会写入事件表，长期停用会增加数据库占用。恢复后，待分发事件按处理时图片所有者启用的订阅补发。接收端应按 `idempotency_key` 去重。过期图片清理和文件回收独立运行。

### 数据一致性与积压监控

在管理后台的「系统维护」页手动检查，或在低峰期运行 `picfast maintenance check-consistency --json`。检查只读数据库，不修改计数、不回收文件。每类异常最多返回 10 个示例 ID。历史图片缺少对象关联仅作提醒。退出码 0 表示正常或仅有提醒，3 表示发现异常，1 表示执行失败或已有检查运行，2 表示参数错误。详见[检查项目](maintenance.md#database-consistency-checks)。

维护页每 30 秒刷新积压。启用监控后，独立的 `/metrics` 端口也会在每次抓取时从数据库读取积压，适用于外部调度。两者都不会触发全库一致性检查。多实例共用同一数据库时，按队列取最大值即可，避免重复相加。

| 指标 | 含义 |
| --- | --- |
| `picfast_job_backlog_scrape_success` | 积压查询成功为 1，失败为 0。查询限时 3 秒，失败时省略本次队列指标 |
| `picfast_job_pending` | 待处理总数，包含退避和租约中的任务，排除写入保护期内的回收预留 |
| `picfast_job_due` | 按数据库时间和租约条件已可执行的数量，暂停的队列仍计数 |
| `picfast_job_retrying` | 文件回收和 Webhook 投递中待重试的数量 |
| `picfast_job_oldest_pending_age_seconds` | 最早任务自创建以来的秒数，过期图片从过期时间算起，空队列为 0 |
| `picfast_skin_fallbacks_total` | 非预览请求按原因累计回退次数，原因包括不可用、路由不支持、版本不兼容和入口读取失败 |

队列标签 `queue` 取 `image_cleanup`、`outbox`、`webhook` 或 `expired_images`。建议在连续抓取失败或最早任务持续超过预期调度周期时告警。关闭 Webhook 后要单独评估事件分发和投递队列的积压。皮肤回退可按 `reason` 分组观察增量，部分皮肤未实现的路由正常回退也会计入。

### 过期图片清理

`server.expired_cleanup_batch_size` 是每批读取数量，默认 100。每轮在 45 秒内按过期时间和图片 ID 顺序处理多批。删除前会重新检查有效期，单条失败会保留到下一轮，后续图片仍可继续处理。删除记录、释放配额、写入事件和登记文件回收任务在同一事务内完成。文件删除可由后续回收任务接手。

任务报告给出处理批数 `expired_image_batches`、成功删除数 `expired_images_deleted`、失败数 `expired_images_failed` 和剩余过期数 `expired_images_pending`。失败项仍计入剩余数。内置调度器在有积压时 1 分钟后继续，连续删除失败时等待时间依次加倍，最长 60 分钟。清空后恢复每小时运行。外部调度仍按调用频率执行。

### 图片存储与容量

迁移 `040` 为原图建立 `stored_objects` 表。多张图片可以引用同一份原图，各自保留独立的访问权限、相册和有效期。只有同一存储策略、同一存储目标且摘要和大小相符的已完成对象可以复用。固定命名规则生成的路径如果已被占用，上传会改用同目录下的新文件名。`_picfast/thumbnails/` 保留给缩略图。

单文件上限按上传时的文件大小检查。用户配额按每张图片处理后的字节数累计，同一文件上传两次会占用两份逻辑容量。游客共用独立额度。系统在写入文件前预检，在图片入库时再次校验。删除记录提交后即释放对应额度。

升级前请备份数据库，暂停写入和旧版任务进程。迁移会扫描并更新图片表，大图库应预留维护时间。历史记录按存储策略和路径归组，根目录的空路径与 `.` 视为相同。同一路径的摘要或大小有冲突、缺少存储策略的记录保留原有访问方式，不参与自动复用。可用以下查询列出需要人工核对的记录。

```sql
SELECT id, strategy_id, path, name FROM images WHERE stored_object_id IS NULL;
```

### 图片文件回收

从迁移 `039` 开始，删除图片时，服务会在同一事务里更新计数、写入 `image.deleted` 事件和 `image_cleanup_jobs` 回收任务，提交后立即尝试删除没有引用的原图和缩略图。应用内图片记录随事务提交而消失，存储直链可能在回收成功前仍然有效。此前已经遗留的孤立文件需要另行盘点。

迁移 `040` 后，上传先登记 `writing` 对象和恢复任务，原图写入成功后才在同一事务中发布为 `ready`、关联图片并撤销恢复任务。上传失败时立即尝试清理。若进程中断，未发布的文件在登记 10 分钟后可被回收。最后一条引用删除后，对象进入 `deleting` 状态，停止复用。回收任务每次领取有效期为 1 分钟，执行进程退出后，其他实例可在到期后接手。

内置调度器在启动时和之后每分钟检查到期任务。关闭内置调度时，由下文的外部调度触发。两种模式都独立于 Webhook 开关。每轮最多处理 100 项，时间预算为 45 秒。存储失败后，重试间隔从 1 分钟开始翻倍，最长 60 分钟。进程中断后未完成的任务仍保留在数据库中。

`picfast jobs run` 和 `POST /internal/jobs/run` 的 `cleanup.counts` 提供以下数据。

| 字段 | 含义 |
| --- | --- |
| `image_cleanups_completed` | 本轮重试完成的任务数，包括重新检查后已有引用、无需删除的对象 |
| `image_cleanups_failed` | 本轮重试失败的任务数，失败任务留待后续处理 |
| `image_cleanups_pending` | 尚未完成的回收任务数，包含等待退避的任务，排除未到期的上传恢复任务 |

待处理数量长期不下降时，可按日志中的 `image_id` 排查存储权限和连通性。所有执行任务的实例需要访问相同的存储目录。存在待处理任务的策略暂时无法删除。若变更了目录、端点或存储桶，回收器会保留任务，恢复原存储目标后才能继续回收。迁移回滚前需先暂停写入并清空待处理任务，`040` 和 `039` 的回滚脚本会拒绝丢弃尚未执行的任务。

### 外部调度

在无常驻进程的平台（serverless / 容器实例会在响应后回收）上可关闭内置调度，改为外部定时触发：

```bash
export PICFAST_JOBS_EMBEDDED=false   # 关闭进程内调度
export PICFAST_JOBS_TOKEN=<随机长令牌>   # 启用 POST /internal/jobs/run（Bearer 鉴权；不设置则不注册该端点）
```

两种触发方式等价，按需任选：

- **HTTP**：`POST /internal/jobs/run`，请求头 `Authorization: Bearer $PICFAST_JOBS_TOKEN`，同步执行一轮并返回 JSON 报告（任务失败返回 500）。该端点按来源 IP 限流（每分钟 10 次），正常每分钟触发一次不受影响。
- **CLI**：`picfast jobs run`（同一镜像/二进制），同步执行一轮并把报告打印为 JSON，失败时退出码为 1

外部调度示例：

```yaml
# Google Cloud Scheduler —— HTTP 触发，建议每分钟一次
gcloud scheduler jobs create http picfast-jobs \
  --schedule="* * * * *" \
  --uri="https://<host>/internal/jobs/run" \
  --http-method=POST \
  --headers="Authorization=Bearer $PICFAST_JOBS_TOKEN"
```

```yaml
# GitHub Actions —— .github/workflows/jobs.yml
on:
  schedule:
    - cron: "* * * * *"   # GitHub 最短间隔约 5 分钟
jobs:
  run:
    runs-on: ubuntu-latest
    steps:
      - run: curl -fsS -X POST -H "Authorization: Bearer ${{ secrets.PICFAST_JOBS_TOKEN }}" https://<host>/internal/jobs/run
```

```bash
# Fly.io —— 用同一镜像定时执行 CLI
fly machine run <image> --schedule hourly picfast jobs run
```

```bash
# Railway —— cron 服务直接执行
picfast jobs run
```

注意：

- `embedded=false` 时 webhook 投递延迟取决于外部调度频率，建议每分钟触发一次
- 多实例并发触发是安全的：各任务通过 Postgres 咨询锁串行执行，重复触发只会标记为 `skipped`
- 限流器是按实例生效的：多副本部署时每实例独立计数，实际限额约等于配置值 × 实例数

## 站点设置同步

管理后台保存的站点设置会写入数据库；多副本部署时其他实例会在约 10 秒内自动应用最新设置，无需重启。`moderation_mode` 同样在切换后的下一个请求即生效，无需重启。

## 原图代理与缓存

通过 `/i/{key}.{ext}` 代理的原图按流传输。图片变换和缩略图生成仍会读取完整内容。反向代理若开启响应缓冲，客户端收到首字节的时间还会受代理配置影响。

原图请求先检查访问权限、审核状态和有效期。客户端的 `If-None-Match` 命中时，应用会先确认源文件可用，再返回 `304`。本地存储打开文件检查，远程存储查对象元数据。WebDAV 返回 `405` 或 `501` 时会改用 GET 打开后立即关闭。源文件缺失或无法确认可用时返回 `404`。变换请求不复用原图的 ETag。可通过 `picfast_storage_operations_total` 的 `stat` 和 `get` 操作区分元数据检查与内容读取。

私有、待审核、已拒绝、设有过期时间的图片及所有者下载使用私有缓存策略，禁止持久缓存。到期后应用停止提供该图片，缩略图仍有其他可访问引用时可继续使用。WebDAV 显式配置直链和公开地址时，公开、审核通过且无过期时间的普通原图请求会返回 `302`。已发出的存储直链和已有外部缓存受存储服务与 CDN 的策略控制。

## 缩略图存储

缩略图随图片保存在同一存储策略的 `_picfast/thumbnails/` 对象路径下，`/t/{md5}.png` 仍由应用统一提供（缺失时会从原图惰性重建并回写存储）。`storage.thumbnail_dir` 现在只是只读的旧版回退目录，仅用于继续提供升级前生成的磁盘缩略图，服务不会向其中写入新文件。

注意：每次未命中缓存的缩略图请求都会从对象存储读取一次。无过期时间且审核通过的公开图片响应已带 `Cache-Control: public`，大量画廊/列表页流量建议在应用前挂 CDN 或缓存层。

将旧磁盘缩略图迁移到存储策略：

```bash
picfast maintenance repair-thumbnails --apply
```

## 默认存储策略（首次启动）

当数据库中尚无任何存储策略时，可用环境变量指定首个策略的类型与配置：

```bash
export PICFAST_STORAGE_DEFAULT_TYPE=s3
export PICFAST_STORAGE_DEFAULT_CONFIG='{"endpoint":"https://s3.example.com","region":"auto","bucket":"pics","access_key":"AK","secret_key":"SK","url":"https://cdn.example.com"}'
```

Cloudflare R2（S3 兼容）示例：

```bash
export PICFAST_STORAGE_DEFAULT_TYPE=s3
export PICFAST_STORAGE_DEFAULT_CONFIG='{"endpoint":"https://<account>.r2.cloudflarestorage.com","region":"auto","bucket":"pics","access_key":"AK","secret_key":"SK","use_path_style":true}'
```

配置仅在没有现存策略时生效；策略已存在则忽略并**打印 WARN**（提示你去后台添加，或清空 `strategies` 表后重启）。`PICFAST_STORAGE_DEFAULT_CONFIG` 留空时会回退到本地存储并打 WARN，JSON 写错则拒绝启动。也可以在 `config.yaml` 中以 YAML map 形式书写 `storage.default_config`。

> 历史提示：0.26 及更早版本里，迁移 `008_seed_default` 会在建库时插入一条 `Default Local` 本地策略，导致上面这两个变量**永远被忽略**（日志里是 "storage settings ignored because strategies already exist"）。该迁移已修正：新建数据库的首启会按环境变量创建策略，**已存在的数据库不受影响**，请按下面任一方式处理：
>
> 1. **推荐：管理后台「存储策略」**新增 S3/R2 策略并设为分组默认。旧策略保留、历史图片继续引用它，互不影响。
> 2. 库还没上传过图片、想继续用环境变量这条路：`delete from strategies;` 后重启。**注意副作用**：`group_strategies` 会级联删除，而 `images.strategy_id` 是 `ON DELETE SET NULL` —— **有历史图片的库不要这么做**，否则这些图片会失去存储策略引用。
> 3. 或者把现有那一行**就地改成**目标策略（保留分组映射与图片引用，适合没有历史图片的库）：
>
>    ```sql
>    update strategies set name = 'Default Storage', strategy_type = 's3',
>      configs = '{"endpoint":"...","region":"auto","bucket":"...","access_key":"...","secret_key":"...","link_mode":"proxy"}'::jsonb
>    where id = 1;
>    ```

> ⚠️ 容器 PaaS（无持久卷）上默认的 `local` 存储位于临时磁盘，实例重建后上传文件即丢失 — 部署到此类平台时务必配置持久后端。

## Serverless / 容器 PaaS 部署

Fly.io、Railway、Render、Koyeb、Zeabur 等平台的部署方式（slim 镜像、端口与探针、发布钩子、外部定时触发、免费额度与验收清单）已迁移到官网：

- 中文：<https://picfast.dev/zh/docs/serverless>
- English: <https://picfast.dev/docs/serverless>


## 版本升级与回滚兼容性注意事项（皮肤体系版及以后）

- **已安装皮肤的持久化目录**：通过后台上传或快速安装的皮肤保存在 `server.skins_dir`（默认 `data/skins`，容器内 `/app/data/skins`）。自本版本起的 Compose 与 Dockerfile 已将其纳入挂载与环境变量；从更早版本 Compose 升级时，请确认 `docker-compose.yml` 已包含 `./data/skins:/app/data/skins` 挂载，否则升级重建容器会丢失通过界面上传安装的皮肤。
- **升级镜像后精选主题不会自动覆盖更新**：`default` 默认皮肤随镜像内置，更新镜像后自动生效；通过主题站或 zip 安装进 `skins_dir` 的主题与第三方皮肤同生命周期，镜像更新后请在后台「外观与皮肤 → 主题站」点击「更新到 v…」手动更新。本地存储/容器非数据卷路径上的旧配置不受皮肤路由影响。
- **老 URL 与外链兼容**：`/i/{key}.{ext}` 与 `/t/{md5}.png` 原图/缩略图直链完全不变；旧 `/console/*` 书签由服务端 302 跳转到新路径（保留 query 参数），OAuth 回调地址不变。图片链接无破坏。
- **回退到旧版本的注意事项**：
  - 回退前停止写入并备份数据库和皮肤目录。如果目标版本是 v0.30.2，请在执行任何降级之前用新版服务排空文件回收队列。升级过独立皮肤的站点应先确认安装包支持旧版 Kit，尤其是 Pop 1.3.6 需要先更新至 1.3.7。旧版服务无法解析带有内联 `settings` 的清单。
  - 回到迁移 `040` 对应的旧服务时，使用包含本次修复的迁移文件，通过迁移工具依次回退 `043`、`042`、`041`，并确认版本为 40、`dirty=false` 后再启动旧服务。只执行 SQL 文件不会同步迁移版本。多出的列会导致旧版 `GetSiteSettings` 扫描失败。
  - `043` 删除首页内容，`042` 删除结构化导航、页脚及版权配置，`041` 删除品牌 Logo 字段和 `theme_config` 中新增的皮肤设置、字体、圆角、内容宽度、密度和动效选项。站名、favicon、旧版页脚、当前皮肤 ID、明暗模式、强调色、环境色开关及自定义 CSS 保留。再次升级只会创建默认值，恢复个性化内容需要使用备份。
  - 回到 v0.30.2 时确认[图片文件回收](#图片文件回收)队列为空，再继续回退 `040`、`039` 到版本 38。
  - 数据库迁移 `038`（`strategies.upload_settings`）向后安全：旧版 sqlc 使用显式列清单，会忽略多出的列，**无需执行 down 迁移即可直接运行旧二进制**；如需彻底清理再执行 `038` down（只会丢失策略级命名/缩略图覆盖项，组级配置不受影响）。
  - `theme_config` 字段白名单差异：`0.28.0` 只接受 `custom_css` 键。若新版本写入过 `skin` / `mode` / `accent_color` / `ambient_color`，回退后旧版**保存**站点主题设置会报 `400 theme_config contains unknown field`（前台读取不受影响）。回退前在 PostgreSQL 执行一次清理即可（保留自定义 CSS）：
    ```sql
    UPDATE site_settings SET theme_config = jsonb_build_object('custom_css', COALESCE(theme_config->>'custom_css', '')) WHERE id = 1;
    ```
  - 账号会话：新版本的改密/冻结吊销 refresh token 与清除 cookie 逻辑属于安全加固；已签发的 access token 最长存活到 `jwt.access_ttl`（默认 15 分钟）自然过期。
