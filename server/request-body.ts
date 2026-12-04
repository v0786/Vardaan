import { DataError } from './data-error.ts';

export async function readRequestBytes(request: Request, limit: number) {
    const reader = request.body?.getReader();
    if (!reader) return Buffer.alloc(0);
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
        for (;;) {
            const next = await reader.read();
            if (next.done) break;
            length += next.value.byteLength;
            if (length > limit) {
                await reader.cancel().catch(() => undefined);
                throw new DataError(413, 'Request is too large.');
            }
            chunks.push(next.value);
        }
        return Buffer.concat(chunks, length);
    } finally {
        reader.releaseLock();
    }
}
