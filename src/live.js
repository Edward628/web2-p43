// Live updates (D-020): the open streams of each course, in this process's
// memory. An event says only that something changed; each page then reads its
// own view through the normal routes, which decide who sees what.
const CHANGED = 'data: changed\n\n';

// heartbeatMs: how often a quiet stream gets a comment line, so proxies on the
// way do not close it as idle.
export function createHub({ heartbeatMs = 25_000 } = {}) {
  const streams = new Map(); // courseId → Set of responses

  return {
    subscribe(courseId, res) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.write(':\n\n'); // sends the headers now
      if (!streams.has(courseId)) streams.set(courseId, new Set());
      streams.get(courseId).add(res);
      const heartbeat = setInterval(() => res.write(':\n\n'), heartbeatMs);
      heartbeat.unref(); // never what keeps the process alive
      res.on('close', () => {
        clearInterval(heartbeat);
        streams.get(courseId)?.delete(res);
        if (!streams.get(courseId)?.size) streams.delete(courseId);
      });
    },
    publish(courseId) {
      for (const res of streams.get(courseId) ?? []) res.write(CHANGED);
    },
    // On shutdown: an open stream would keep server.close() waiting. The pages
    // reconnect by themselves, to the next instance.
    endAll() {
      for (const set of streams.values()) for (const res of set) res.end();
      streams.clear();
    },
    listeners: (courseId) => streams.get(courseId)?.size ?? 0,
  };
}
