import { request, type Server } from 'node:http';
import { createServer, type AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';

import { registryProxy } from '../scripts/registry-proxy.mjs';

/**
 * The install phase's only way out: a proxy that tunnels to the package registry
 * and refuses the rest. Run here on real sockets, on loopback, with a stand-in
 * registry it is told to allow; the allowlist itself is lib/audit-container.ts's
 * `allowsConnect`, tested there.
 */
const servers: { close: (done: () => void) => unknown }[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map((s) => new Promise<void>((done) => s.close(() => done()))),
  );
});

const listening = <T extends Server | ReturnType<typeof createServer>>(server: T) =>
  new Promise<number>((done) => {
    servers.push(server);
    server.listen(0, '127.0.0.1', () => done((server.address() as AddressInfo).port));
  });

/** A stand-in registry: it answers `pong` to whatever it is sent. */
const registry = () =>
  listening(
    createServer((socket) => {
      socket.on('data', () => socket.end('pong'));
    }),
  );

/** A CONNECT through the proxy: its status, and what came back through the tunnel. */
function connectThrough(proxy: number, authority: string) {
  return new Promise<{ status: number; reply: string }>((done, failed) => {
    const asked = request({
      host: '127.0.0.1',
      port: proxy,
      method: 'CONNECT',
      path: authority,
    });
    asked.on('connect', (response, socket) => {
      if (response.statusCode !== 200) {
        socket.destroy();
        done({ status: response.statusCode!, reply: '' });
        return;
      }
      let reply = '';
      socket.on('data', (chunk) => (reply += String(chunk)));
      socket.on('end', () => done({ status: 200, reply }));
      socket.write('ping');
    });
    asked.on('error', failed);
    asked.end();
  });
}

describe('registryProxy', () => {
  it('tunnels to an allowed registry, both ways', async () => {
    // Arrange
    const port = await registry();
    const allowed = `127.0.0.1:${port}`;
    const proxy = await listening(
      registryProxy({ allows: (a) => a === allowed, log: () => {} }),
    );

    // Act
    const answer = await connectThrough(proxy, allowed);

    // Assert
    expect(answer).toEqual({ status: 200, reply: 'pong' });
  });

  it('refuses a CONNECT anywhere else, and says so', async () => {
    // Arrange
    const port = await registry();
    const refused: string[] = [];
    const proxy = await listening(
      registryProxy({ allows: () => false, log: (line) => refused.push(line) }),
    );

    // Act
    const answer = await connectThrough(proxy, `127.0.0.1:${port}`);

    // Assert
    expect(answer.status).toBe(403);
    expect(refused).toEqual([`refused CONNECT 127.0.0.1:${port}`]);
  });

  it('refuses a plain HTTP request, even to the registry', async () => {
    // Arrange
    const refused: string[] = [];
    const proxy = await listening(registryProxy({ log: (line) => refused.push(line) }));

    // Act
    const status = await new Promise<number>((done, failed) => {
      request(
        { host: '127.0.0.1', port: proxy, path: 'http://registry.npmjs.org/left-pad' },
        (response) => {
          response.resume();
          done(response.statusCode!);
        },
      )
        .on('error', failed)
        .end();
    });

    // Assert
    expect(status).toBe(403);
    expect(refused).toEqual(['refused GET http://registry.npmjs.org/left-pad']);
  });

  it('refuses, by default, any host that is not a listed registry on 443', async () => {
    // Arrange
    const port = await registry();
    const proxy = await listening(registryProxy({ log: () => {} }));

    // Act
    const answer = await connectThrough(proxy, `127.0.0.1:${port}`);

    // Assert
    expect(answer.status).toBe(403);
  });
});
