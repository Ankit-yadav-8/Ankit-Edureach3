import { EventEmitter } from "events";

const emitter = new EventEmitter();
emitter.setMaxListeners(0);

const clients = new Set();

export function emitAccessChange(payload = {}) {
  const event = {
    type: "access_changed",
    enrollmentId: payload.enrollmentId ? String(payload.enrollmentId) : null,
    plan: payload.plan || null,
    studentId: payload.studentId || null,
    email: payload.email ? String(payload.email).toLowerCase() : null,
    phone10: payload.phone10 ? String(payload.phone10).replace(/\D/g, "").slice(-10) : null,
    userId: payload.userId ? String(payload.userId) : null,
    accessStatus: payload.accessStatus === "revoked" ? "revoked" : "active",
    ts: Date.now(),
  };

  const line = `data: ${JSON.stringify(event)}\n\n`;
  for (const client of clients) {
    try {
      // Only deliver to relevant listeners (admins, mentors assigned to studentId, or matching student)
      if (client.role === "admin") {
        client.res.write(line);
      } else if (client.role === "mentor") {
        if (!event.studentId || !client.studentIds || client.studentIds.has(String(event.studentId).toUpperCase())) {
          client.res.write(line);
        }
      } else if (client.role === "student") {
        const matchUser = event.userId && client.userId && event.userId === client.userId;
        const matchEmail = event.email && client.email && event.email === client.email;
        const matchPhone = event.phone10 && client.phone10 && event.phone10 === client.phone10;
        if (matchUser || matchEmail || matchPhone) {
          client.res.write(line);
        }
      }
    } catch {
      clients.delete(client);
    }
  }
  emitter.emit("change", event);
}

export function subscribeAccessEvents(req, res, meta = {}) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof res.flushHeaders === "function") res.flushHeaders();

  const client = { res, ...meta };
  clients.add(client);

  res.write(`data: ${JSON.stringify({ type: "connected", ts: Date.now() })}\n\n`);

  const keepAlive = setInterval(() => {
    try {
      res.write(": ping\n\n");
    } catch {
      clearInterval(keepAlive);
      clients.delete(client);
    }
  }, 25000);

  req.on("close", () => {
    clearInterval(keepAlive);
    clients.delete(client);
  });
}
