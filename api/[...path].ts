import { createRuntime } from '../server/runtime.ts';

let runtime: ReturnType<typeof createRuntime> | undefined;

export default {
    async fetch(request: Request): Promise<Response> {
        try {
            runtime ??= createRuntime();
            return await runtime.app(request);
        } catch {
            console.error('Vardaan API runtime configuration failed');
            return Response.json({ error: { message: 'The API is temporarily unavailable.' } }, {
                status: 503,
                headers: { 'Cache-Control': 'no-store' },
            });
        }
    },
};
