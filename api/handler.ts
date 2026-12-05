import { createRuntime } from '../server/runtime.ts';

let runtime: ReturnType<typeof createRuntime> | undefined;
export default {
  async fetch(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      const path = url.searchParams.get('__vardaan_route');
      if (path !== null) {
        url.pathname = '/api/v1/' + path;
        url.searchParams.delete('__vardaan_route');
      }
      runtime ??= createRuntime();
      return await runtime.app(new Request(url, request));
    } catch {
      console.error('Vardaan API runtime configuration failed');
      return Response.json({ error: { message: 'The API is temporarily unavailable.' } }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  },
};
