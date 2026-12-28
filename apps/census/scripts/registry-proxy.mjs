#!/usr/bin/env node
// The audit container's registry proxy: the install phase's only way out
// (lib/audit-container.ts). It runs census's own code and nothing audited, in a
// container of its own on the default bridge, joined to the internal network the
// install sits on. It opens an HTTPS tunnel (`CONNECT host:443`) to a listed
// registry and to nothing else; every other request, plain HTTP included, is
// answered 403 and logged. It resolves each name itself, so an install cannot
// pick the address a listed name reaches.
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PROXY_PORT, REGISTRY_HOSTS, allowsConnect } from '../lib/audit-container.ts';

const REFUSED = 'HTTP/1.1 403 Forbidden\r\n\r\n';

const say = (line) => process.stderr.write(`registry-proxy: ${line}\n`);

/** Join the client to the registry: the tunnel, both ways, torn down with either end. */
function tunnel(socket, head, authority) {
  const at = authority.lastIndexOf(':');
  const upstream = connect(
    Number(authority.slice(at + 1)),
    authority.slice(0, at),
    () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    },
  );
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
}

/**
 * The proxy, tunnelling where `allows` says: a listed registry on 443 unless a
 * test says otherwise. `log` hears each refusal.
 *
 * @param {{ allows?: (authority: string | undefined) => boolean, log?: (line: string) => unknown }} [options]
 */
export function registryProxy({
  allows = (authority) => allowsConnect(authority),
  log = say,
} = {}) {
  const server = createServer((request, response) => {
    log(`refused ${request.method} ${request.url}`);
    response.writeHead(403).end();
  });
  server.on('connect', (request, socket, head) => {
    if (!allows(request.url)) {
      log(`refused CONNECT ${request.url}`);
      socket.end(REFUSED);
      return;
    }
    tunnel(socket, head, request.url);
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  registryProxy().listen(PROXY_PORT, '0.0.0.0', () =>
    say(`listening on ${PROXY_PORT}: ${REGISTRY_HOSTS.join(', ')}, port 443`),
  );
