// The CDN deployment routes only card requests here. Other objects stay static.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/v1\/([a-f0-9]{16})\/og\/([a-f0-9]{16})\.jpg$/);
    if (!match) return env.ASSETS.fetch(request);
    const [, version, id] = match;
    const pack = new URL('/v1/' + version + '/cards/' + id.slice(0, 2) + '.bin', url);
    const response = await env.ASSETS.fetch(pack);
    if (response.ok) {
      const buffer = await response.arrayBuffer();
      const view = new DataView(buffer);
      const decoder = new TextDecoder();
      let offset = 0;
      while (offset + 20 <= buffer.byteLength) {
        const key = decoder.decode(new Uint8Array(buffer, offset, 16));
        const size = view.getUint32(offset + 16);
        offset += 20;
        if (offset + size > buffer.byteLength) break;
        if (key === id) {
          return new Response(request.method === 'HEAD' ? null : buffer.slice(offset, offset + size), {
            headers: {
              'Content-Type': 'image/jpeg',
              'Cache-Control': 'public, max-age=31536000, immutable',
              'Access-Control-Allow-Origin': '*',
            },
          });
        }
        offset += size;
      }
    }
    return new Response(null, { status: 404 });
  },
};
