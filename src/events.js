// Real-time communication using Server-Sent Events (SSE): a built-in browser API
// (EventSource), so no extra dependency is needed. Any number of display screens
// and doctor screens can subscribe at the same time.
const clients = new Set();

export const subscribe = (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write("retry: 2000\n\n"); // browser reconnects automatically after 2s
  clients.add(res);
  req.on("close", () => clients.delete(res));
};

export const broadcast = (event, payload = {}) => {
  const message = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) res.write(message);
};

// Heartbeat keeps idle connections from being dropped by proxies.
setInterval(() => {
  for (const res of clients) res.write(": ping\n\n");
}, 25000).unref();
