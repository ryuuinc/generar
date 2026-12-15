# generar

[![Build Status](https://github.com/ryuuinc/generar/actions/workflows/docker.yaml/badge.svg)](https://github.com/ryuuinc/generar/actions)

通过订阅源、自定义节点和配置模板生成代理配置。

## 快速开始

项目使用 Node.js 24，最低要求 `20.19.0`。

```powershell
irm https://get.pnpm.io/ps1 | iex
pnpm install
pnpm start
```

常用命令：

```powershell
pnpm dev
pnpm test
pnpm format
pnpm format:check
pnpm check
```

本地调试可使用 `PRODUCTION=false` 和 `SOCKS_PROXY=socks://127.0.0.1:7890`。

## 环境变量

```bash
NODE_ENV=production
SETTING_NAME=generar.json
SETTING_URL=https://your-gist.example/admin/<gist-id>.json
```

可选配置：`PORT`、`SETTING_CACHE_TTL_MS`、`REQUEST_TIMEOUT_MS`。

可复制 [`.env.example`](./.env.example) 为 `.env`，再将占位符替换为自己的实际地址。

## generar.json

完整示例见 [`generar.example.json`](./generar.example.json)。示例中的 `your-domain.example` 和 `your-gist.example` 均为占位符，请替换为你自己的域名。

```json
{
  "baseUrl": "https://your-domain.example/generar",
  "nodeMode": "custom",
  "nodes": [],
  "servers": [
    {
      "id": "cc-raw",
      "name": "CordCloud",
      "format": "raw",
      "url": "https://...",
      "fileName": "Node.txt"
    },
    {
      "id": "cc-yaml",
      "name": "CordCloud",
      "format": "yaml",
      "url": "https://...",
      "fileName": "Node.yaml"
    }
  ],
  "configs": [
    {
      "id": "quantumultx",
      "name": "Quantumult X",
      "url": "https://your-gist.example/admin/<gist-id>.json",
      "fileName": "QuantumultX.conf",
      "serverId": "cc-yaml"
    }
  ]
}
```

### nodeMode

| 值             | 行为                                 |
| -------------- | ------------------------------------ |
| `subscription` | 只返回订阅节点                       |
| `custom`       | 只返回 `nodes`，不请求 YAML 订阅地址 |
| `merge`        | 合并 `nodes` 和订阅节点              |

`nodeMode` 只影响 `format: "yaml"` 的 server；`format: "raw"` 始终透传上游内容。

### 字段

- `servers[].id`、`configs[].id`：唯一的 URL 安全标识，只允许字母、数字、点、下划线和短横线。
- `servers[].format`：`raw` 或 `yaml`。
- `servers[].url`、`configs[].url`：上游地址。
- `configs[].serverId`：必须引用已存在的 server id。

## 配置模板

在客户端配置模板中使用 `{{SERVER_URL}}`：

```text
server={{SERVER_URL}}, tag=Server, ...
```

请求：

```text
GET /config/quantumultx?cleanNames=true&filter=香港%7C日本
```

会生成：

```text
https://your-domain.example/generar/server/cc-yaml?cleanNames=true&filter=%E9%A6%99%E6%B8%AF%7C%E6%97%A5%E6%9C%AC
```

可用变量：

| 变量               | 说明                               |
| ------------------ | ---------------------------------- |
| `{{SERVER_URL}}`   | 完整 server 地址，并附带当前 query |
| `{{SERVER_PATH}}`  | `/server/<id>`，并附带当前 query   |
| `{{BASE_URL}}`     | `baseUrl`                          |
| `{{SERVER_ID}}`    | server id                          |
| `{{QUERY_STRING}}` | 当前 query string，不包含 `?`      |

## 接口

- `GET /healthz`：健康检查。
- `GET /page`：查看 `nodeMode`、server 和 config 列表。
- `GET /server/:id`：返回 raw 内容或 `proxies` YAML。
- `GET /config/:id`：返回渲染后的配置模板。

节点过滤参数：

- `cleanNames=true`：删除节点名称中的 `[...]` 标签。
- `filter=<regex>`：使用标准正则筛选节点名称，不再自动把 `-` 转成 `|`。

## Docker

```bash
docker build -t generar .
docker run --rm -p 3000:3000 \
  -e NODE_ENV=production \
  -e SETTING_NAME=generar.json \
  -e SETTING_URL=https://your-gist.example/admin/<gist-id>.json \
  generar
```

## 部署

推送到 `master` 或创建 `v*` tag 后，GitHub Actions 会自动构建并推送 `linux/amd64` 和 `linux/arm64` 镜像。

`Actions secrets` 需要配置：

```text
DOCKERHUB_USERNAME=xxxx
DOCKERHUB_IMAGENAME=owner/repository
DOCKERHUB_TOKEN=xxxx
```

`DOCKERHUB_IMAGENAME` 只填写仓库名，不要包含 `:tag`。
