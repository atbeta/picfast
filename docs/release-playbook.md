# Release Playbook

本文件描述 PicFast 的镜像发布策略：本地快速开发镜像（dev）与 CI 正式发布镜像（release）分离执行。

## 1) 策略总览

- `dev`：允许本地构建并推送，用于临时验证与联调。
- `release`：必须通过 CI（`release-please` + Docker 发布工作流）执行，用于正式版本。
- `latest`：仅用于正式发布链路，不用于临时开发镜像。

## 2) 本地发布 dev 镜像

推荐标签：

- 不可变标签：`dev-<yyyymmdd-HHMM>-<shortsha>`
- 可变标签（可选）：`dev-main`

示例：

```bash
TAG="dev-$(date +%Y%m%d-%H%M)-$(git rev-parse --short HEAD)"
docker buildx build \
  --platform linux/amd64,linux/arm64 \
  -t xbeta/picfast:${TAG} \
  -t xbeta/picfast:dev-main \
  --push .
echo "${TAG}"
```

## 3) 服务器验证 dev 镜像

将部署环境中的 `PICFAST_IMAGE` 指向新标签后重启：

```bash
docker compose pull
docker compose up -d
docker compose ps
```

## 4) 正式发布 release 镜像

正式发布流程：

1. 合并业务提交到 `main`
2. 由 `release-please` 生成并提交 `chore(main): release x.y.z`
3. 推送 `vX.Y.Z` 标签触发 Docker 发布
4. CI 自动发布 `latest` 与 semver 标签

## 5) 升级现有部署（自托管 docker compose）

多实例部署（例如生产 + demo）要逐台做，先 demo 验证再升生产。每台一次升级的固定步骤：

```bash
cd /path/to/picfast
TS=$(date +%Y%m%d-%H%M)
BK=./backups/picfast-upgrade-$TS
mkdir -p "$BK"
cp .env docker-compose.yml "$BK/"
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip > "$BK/picfast.sql.gz"

# 改 .env 的 PICFAST_IMAGE=xbeta/picfast:<new-tag>
docker compose pull app
docker compose up -d app
```

验证（四步都要看）：

1. `docker compose ps` 中 app 为 `Up (healthy)`
2. `docker logs --tail 20 picfast-app-1` 出现 `migrations applied`（migrations 内嵌在二进制里，启动时自动执行；若设置了 `PICFAST_DATABASE_AUTO_MIGRATE=false`，需先 `docker run --rm <image> migrate`）
3. `docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select max(version) from schema_migrations"'` 等于新版本最高 migration 号
4. 通过实际入口域名请求一次 `/health` 返回 200

> 如果部署环境由外部编排器（Komodo / GitOps 等）管理，镜像 tag 往往不止存在 `.env` 一处（例如编排器的 stack environment）——两处都要改成同一 tag 并保持一致，否则下一次编排器部署会把旧 tag 写回来。

## 6) 回滚

回滚优先使用上一正式版本镜像：

```bash
# 例如回滚到 v0.2.0 对应镜像标签
# 在 .env 中设置 PICFAST_IMAGE=xbeta/picfast:0.2.0 后执行
docker compose pull
docker compose up -d
```

（若由外部编排器管理，同样两处一起改回。）数据库回滚使用升级前备份的 `picfast.sql.gz`。

## 7) 清理建议

- 保留最近 N 个 dev 标签（例如 20 个），定期清理历史开发镜像。
- 正式版本标签与 `latest` 长期保留。
