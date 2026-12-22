// Scripted Anthropic-Messages-compatible mock model used to homologate plugins inside a real DeepSeek Harness.
// Point the harness at it with DEEPSEEK_BASE_URL=http://127.0.0.1:4900/anthropic and any DEEPSEEK_API_KEY.
import http from 'node:http';
import fs from 'node:fs';
const PORT = Number(process.env.MOCK_PORT || 4900);
const LOG = process.env.MOCK_LOG || '/tmp/mock-llm.jsonl';
const SCRIPT = process.env.MOCK_SCRIPT || new URL('./script.mjs', import.meta.url).pathname;
let n = 0;
function sse(res, events) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  for (const [type, data] of events) res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  res.end();
}
function reply(res, blocks, model) {
  const ev = [['message_start', { message: { id: 'msg_' + (++n), type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }]];
  blocks.forEach((b, i) => {
    if (b.type === 'text') {
      ev.push(['content_block_start', { index: i, content_block: { type: 'text', text: '' } }]);
      for (const chunk of b.text.match(/[\s\S]{1,40}/g) || ['']) ev.push(['content_block_delta', { index: i, delta: { type: 'text_delta', text: chunk } }]);
    } else {
      ev.push(['content_block_start', { index: i, content_block: { type: 'tool_use', id: 'toolu_' + n + '_' + i, name: b.name, input: {} } }]);
      ev.push(['content_block_delta', { index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } }]);
    }
    ev.push(['content_block_stop', { index: i }]);
  });
  ev.push(['message_delta', { delta: { stop_reason: blocks.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 42 } }]);
  ev.push(['message_stop', {}]);
  sse(res, ev);
}
http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), method: req.method, url: req.url, body: body ? JSON.parse(body) : null }) + '\n');
  if (req.method === 'GET' && req.url.endsWith('/models')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ data: [{ id: 'deepseek-v4-pro', type: 'model' }] }));
  }
  if (req.method === 'POST' && req.url.endsWith('/messages')) {
    const payload = JSON.parse(body);
    const { script } = await import(SCRIPT + '?t=' + Date.now());
    const out = script(payload);
    // a script may answer { delayMs, blocks } to keep the turn running, which shows the agent as "working"
    if (!Array.isArray(out) && out.delayMs) await new Promise((resolve) => setTimeout(resolve, out.delayMs));
    return reply(res, Array.isArray(out) ? out : out.blocks, payload.model);
  }
  res.writeHead(404); res.end('{}');
}).listen(PORT, '127.0.0.1', () => console.log('mock llm on', PORT));
