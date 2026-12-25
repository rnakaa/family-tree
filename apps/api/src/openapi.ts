import { z } from 'zod';

export interface RouteDoc {
  method: 'get' | 'post' | 'patch' | 'put' | 'delete';
  path: string;
  summary: string;
  tags: string[];
  /** ログイン不要のエンドポイント（死活監視のみ）。 */
  public?: boolean;
  params?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
  response?: z.ZodType;
  status?: number;
}

const routes: RouteDoc[] = [];

/** ルートを登録する。OpenAPI仕様書はここからコードで組み立てる（要件 3章）。 */
export function doc(entry: RouteDoc): RouteDoc {
  routes.push(entry);
  return entry;
}

function toSchema(schema: z.ZodType | undefined, io: 'input' | 'output') {
  if (!schema) return undefined;
  try {
    return z.toJSONSchema(schema, { target: 'openapi-3.0', io, unrepresentable: 'any' });
  } catch {
    return { type: 'object' } as const;
  }
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** API の一覧のページ。外のスクリプトは読まない（CSP で止まるうえ、ログイン中の画面で動かしたくない）。 */
export function renderApiIndex(): string {
  const rows = [...routes]
    .sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method))
    .map(
      (r) =>
        `<tr><td>${r.method.toUpperCase()}</td><td><code>${escapeHtml(r.path)}</code></td><td>${escapeHtml(r.summary)}</td></tr>`,
    )
    .join('\n');
  return `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>家系図API</title>
  </head>
  <body>
    <h1>家系図API</h1>
    <p><a href="/api/v1/openapi.json">openapi.json</a></p>
    <table>${rows}</table>
  </body>
</html>`;
}

export function buildOpenApiDocument(baseUrl: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const route of routes) {
    const path = route.path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
    const operation: Record<string, unknown> = {
      summary: route.summary,
      tags: route.tags,
      security: route.public ? [] : [{ sessionCookie: [] }],
      responses: {
        [route.status ?? 200]: {
          description: 'OK',
          content: route.response
            ? { 'application/json': { schema: toSchema(route.response, 'output') } }
            : undefined,
        },
        '401': { description: 'ログインが必要です' },
        '403': { description: '権限がありません' },
        '409': { description: '他の人が先に更新しました' },
        '422': { description: '入力内容に誤りがあります' },
      },
    };
    const parameters: unknown[] = [];
    if (route.params) {
      const schema = toSchema(route.params, 'input') as { properties?: Record<string, unknown> };
      for (const [name, value] of Object.entries(schema.properties ?? {})) {
        parameters.push({ name, in: 'path', required: true, schema: value });
      }
    }
    if (route.query) {
      const schema = toSchema(route.query, 'input') as {
        properties?: Record<string, unknown>;
        required?: string[];
      };
      for (const [name, value] of Object.entries(schema.properties ?? {})) {
        parameters.push({
          name,
          in: 'query',
          required: (schema.required ?? []).includes(name),
          schema: value,
        });
      }
    }
    if (parameters.length > 0) operation.parameters = parameters;
    if (route.body) {
      operation.requestBody = {
        required: true,
        content: { 'application/json': { schema: toSchema(route.body, 'input') } },
      };
    }
    paths[path] = { ...(paths[path] ?? {}), [route.method]: operation };
  }

  return {
    openapi: '3.0.3',
    info: {
      title: '家系図API',
      version: '0.1.0',
      description:
        'セルフホストの家系図Webアプリ。すべてのエンドポイントはログインが必要（死活監視を除く）。',
    },
    servers: [{ url: baseUrl }],
    components: {
      securitySchemes: {
        sessionCookie: { type: 'apiKey', in: 'cookie', name: 'family_tree.session_token' },
      },
    },
    security: [{ sessionCookie: [] }],
    paths,
  };
}
