// Minimal obs-websocket v5 client shared by the panel and the overlay.
class OBS {
  constructor() { this.n = 0; this.wait = new Map(); this.on = {}; this.ready = false; }
  async start() {
    let cfg;
    try { cfg = await (await fetch('/config.json')).json(); }
    catch { this.on.status?.('Pixel Burst server is not running'); return setTimeout(() => this.start(), 2000); }
    const ws = this.ws = new WebSocket(cfg.url);
    ws.onmessage = async e => {
      const { op, d } = JSON.parse(e.data);
      if (op === 0) {
        const id = { rpcVersion: 1, eventSubscriptions: 1 | 4 | 8 | 128 };
        if (d.authentication) {
          const h = async s => btoa(String.fromCharCode(...new Uint8Array(
            await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))));
          id.authentication = await h(await h(cfg.password + d.authentication.salt) + d.authentication.challenge);
        }
        ws.send(JSON.stringify({ op: 1, d: id }));
      } else if (op === 2) { this.ready = true; this.on.status?.(''); this.on.ready?.(); }
      else if (op === 5) this.on.event?.(d.eventType, d.eventData || {});
      else if (op === 7 || op === 9) {
        const p = this.wait.get(d.requestId); if (!p) return;
        this.wait.delete(d.requestId);
        if (op === 9) p.ok(d.results);
        else d.requestStatus.result ? p.ok(d.responseData || {}) : p.no(new Error(d.requestStatus.comment || d.requestType + ' failed'));
      }
    };
    ws.onclose = e => {
      this.ready = false;
      for (const p of this.wait.values()) p.no(new Error('OBS disconnected'));
      this.wait.clear();
      this.on.status?.(e.code === 4009 ? 'OBS refused the password. Delete config.json and run server.py again'
        : 'Waiting for OBS. Is it open, with the WebSocket server enabled?');
      setTimeout(() => this.start(), e.code === 4009 ? 10000 : 2000);
    };
  }
  _send(op, d) {
    if (!this.ready || this.ws.readyState !== 1) return Promise.reject(new Error('Not connected to OBS'));
    const requestId = String(++this.n);
    return new Promise((ok, no) => { this.wait.set(requestId, { ok, no }); this.ws.send(JSON.stringify({ op, d: { requestId, ...d } })); });
  }
  req(requestType, requestData = {}) { return this._send(6, { requestType, requestData }); }
  // executionType 1 runs on OBS's own frame clock, so animations stay smooth
  frames(requests) { return this._send(8, { executionType: 1, haltOnFailure: false, requests }); }
  emit(data) { return this.req('BroadcastCustomEvent', { eventData: { app: 'pixelburst', ...data } }); }
}
