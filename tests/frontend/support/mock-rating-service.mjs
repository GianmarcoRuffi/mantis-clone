import { createServer } from "node:http";

export async function startMockRatingService() {
  const requests = [];
  const responses = [];
  const server = createServer(async (request, response) => {
    let rawBody = "";
    for await (const chunk of request) rawBody += chunk;

    let body;
    try {
      body = rawBody === "" ? undefined : JSON.parse(rawBody);
    } catch {
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "Invalid JSON" }));
      return;
    }

    requests.push({
      method: request.method,
      path: request.url,
      authorization: request.headers.authorization,
      body,
    });

    const queued = responses.shift();
    if (queued?.disconnect) {
      response.destroy();
      return;
    }
    const status = queued?.status ?? 503;
    const bodyToSend = queued?.body ?? { error: "No mock response queued" };
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(bodyToSend));
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    await new Promise((resolve) => server.close(resolve));
    throw new Error("Rating mock did not bind to a TCP loopback port");
  }

  let closePromise;
  return {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    respondWith(status, body) {
      if (!Number.isInteger(status) || status < 100 || status > 599) {
        throw new RangeError("Mock response status must be an HTTP status code");
      }
      responses.push({ status, body });
    },
    disconnectNextRequest() {
      responses.push({ disconnect: true });
    },
    close() {
      closePromise ??= new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      return closePromise;
    },
  };
}
