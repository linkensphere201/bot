import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:https';
import { networkInterfaces } from 'node:os';

import { BlockList } from 'node:net';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function equal(a, b) {
  if (!a || !b) return false;
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export class Pairing {
  issue() {
    this.code = String(randomInt(10000000, 100000000));
    this.expiry = Date.now() + 300000;
    this.attempts = 5;
    return this.code;
  }
  exchange(code) {
    if (
      !this.code ||
      Date.now() >= this.expiry ||
      this.attempts-- <= 0 ||
      !equal(String(code), this.code)
    )
      return null;
    this.code = null;
    this.session = randomBytes(32).toString('hex');
    this.until = Date.now() + 86400000;
    return this.session;
  }
  accepts(cookie) {
    return (
      Date.now() < this.until &&
      equal(cookie?.match(/(?:^|; *)__Host-bot=([a-f0-9]{64})(?:;|$)/)?.[1], this.session)
    );
  }
}
export function lan() {
  const all = networkInterfaces();
  const names = process.env.BOT_INTERFACE
    ? [process.env.BOT_INTERFACE]
    : ['WLAN', 'Wi-Fi', '以太网', 'Ethernet'];
  return names
    .flatMap((name) => all[name] ?? [])
    .find(
      (i) =>
        i.family === 'IPv4' &&
        !i.internal &&
        /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address) &&
        i.cidr,
    );
}
export async function mobileServer(handle) {
  const iface = lan();
  if (!iface) throw Error('未找到可用的局域网地址');
  const host = iface.address + ':8788';
  const subnet = new BlockList();
  subnet.addSubnet(iface.address, Number(iface.cidr.split('/')[1]));
  const { pfx, fingerprint } = JSON.parse(
    execFileSync(
      'pwsh.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-File',
        fileURLToPath(
          new URL(
            import.meta.url.endsWith('/dist/src/mobile.mjs')
              ? '../../scripts/lan-cert.ps1'
              : '../scripts/lan-cert.ps1',
            import.meta.url,
          ),
        ),
        iface.address,
      ],
      { windowsHide: true, encoding: 'utf8', timeout: 15000 },
    ),
  );
  const auth = new Pairing();
  const server = createServer({ pfx: Buffer.from(pfx, 'base64'), minVersion: 'TLSv1.2' }, (req, res) => {
    if (!subnet.check(req.socket.remoteAddress)) {
      res.writeHead(403);
      res.end();
      return;
    }
    handle(req, res, { auth, host });
  });
  await new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(8788, iface.address, ok);
  });
  return { server, auth, url: 'https://' + host, fingerprint };
}
