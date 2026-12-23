export type SocketStatus = "connecting" | "open" | "lost" | "denied";
export interface ServerEvent { type: string; data: any }

/** WebSocket that reconnects with backoff, detects dead links by ping/pong, and
 *  reports every (re)connect so the owner can resync state. */
export class LiveSocket {
  private ws: WebSocket | null = null;
  private attempt = 0;
  private stopped = false;
  private retry?: number;
  private beat?: number;
  private lastSeen = 0;

  constructor(
    private path: string,
    private on: { event: (e: ServerEvent) => void; status: (s: SocketStatus) => void; ready: (again: boolean) => void },
    private hello?: unknown,
  ) {}

  private wasReady = false;

  start() {
    window.addEventListener("online", this.now);
    this.connect();
    return this;
  }

  stop() {
    this.stopped = true;
    window.removeEventListener("online", this.now);
    clearTimeout(this.retry);
    clearInterval(this.beat);
    this.ws?.close();
  }

  private now = () => {
    if (this.ws?.readyState === WebSocket.OPEN || this.stopped) return;
    this.attempt = 0;
    clearTimeout(this.retry);
    this.connect();
  };

  private connect() {
    this.on.status(this.wasReady ? "lost" : "connecting");
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${this.path}`);
    this.ws = ws;
    ws.onopen = () => {
      this.lastSeen = Date.now();
      if (this.hello) ws.send(JSON.stringify(this.hello));
      clearInterval(this.beat);
      this.beat = window.setInterval(() => {
        if (Date.now() - this.lastSeen > 60_000) ws.close();
        else if (ws.readyState === WebSocket.OPEN) ws.send('{"type":"ping"}');
      }, 25_000);
    };
    ws.onmessage = (m) => {
      if (ws !== this.ws) return;
      this.lastSeen = Date.now();
      const e = JSON.parse(m.data) as ServerEvent;
      if (e.type === "ready") {
        this.attempt = 0;
        this.on.status("open");
        this.on.ready(this.wasReady);
        this.wasReady = true;
      } else if (e.type !== "pong") this.on.event(e);
    };
    ws.onclose = (c) => {
      if (ws !== this.ws) return;
      clearInterval(this.beat);
      if (this.stopped) return;
      if (c.code === 4401 || c.code === 4404) {
        this.on.status("denied");
        return;
      }
      this.on.status("lost");
      const wait = Math.min(1000 * 2 ** this.attempt++, 15_000) * (0.7 + Math.random() * 0.6);
      this.retry = window.setTimeout(() => this.connect(), wait);
    };
  }
}
