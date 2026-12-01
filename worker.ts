import { handleApiRequest } from './server/apiHandler.ts';
import { setRuntimeEnv, type AllowedRuntimeEnvKey } from './server/runtimeEnv.ts';

interface StaticAssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export type CloudflareWorkerEnv = Partial<Record<AllowedRuntimeEnvKey, string>> & {
  ASSETS?: StaticAssetsBinding;
};

export default {
  async fetch(request: Request, env: CloudflareWorkerEnv): Promise<Response> {
    setRuntimeEnv(env as Record<string, unknown>);

    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApiRequest(request);
      } catch (error: any) {
        return new Response(
          JSON.stringify({
            error: error?.message || 'Erro interno ao processar requisição na API.',
          }),
          {
            status: 500,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
            },
          }
        );
      }
    }

    if (env?.ASSETS) {
      const assetRes = await env.ASSETS.fetch(request);
      const pathname = url.pathname;
      const contentType = assetRes.headers.get('content-type') || '';
      const isNoCachePath =
        pathname === '/' ||
        pathname === '/index.html' ||
        pathname === '/sw.js' ||
        pathname === '/registerSW.js' ||
        pathname === '/manifest.webmanifest' ||
        pathname === '/version.json' ||
        pathname === '/icon.svg' ||
        pathname === '/apple-touch-icon.png' ||
        /^\/pwa-.*\.png$/i.test(pathname) ||
        contentType.includes('text/html');

      if (isNoCachePath) {
        const nextHeaders = new Headers(assetRes.headers);
        nextHeaders.set('Cache-Control', 'no-cache, no-store, must-revalidate');
        nextHeaders.set('Pragma', 'no-cache');
        nextHeaders.set('Expires', '0');
        return new Response(assetRes.body, {
          status: assetRes.status,
          statusText: assetRes.statusText,
          headers: nextHeaders,
        });
      }

      return assetRes;
    }

    return new Response('Static assets binding (ASSETS) não configurado.', { status: 404 });
  },
};
