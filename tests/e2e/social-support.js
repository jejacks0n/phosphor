// The SOCIAL server, faked for the end-to-end flows: its API (page.route), the lobby's socket
// (page.routeWebSocket) and a room's (fakeRoom), with every request and message recorded. The preview
// build runs on localhost, so the app talks to http://localhost:8787.
import { generateKeyPairSync, sign } from 'node:crypto';
import { expect, openApp, tab, store, settled } from './support.js';

const API = 'http://localhost:8787';
export const ROOM_ID = 'abcdefghij';

// The server's issue-reports route (POST /issue-reports, a multipart form), which a pre-release build's Report an issue
// posts to: fakeIssueReports(page, { origin, answer }) records each report in the array it returns, as { origin (the
// request's header), fields (the text ones), files ({ drawing, steps }: each { name, type, bytes }) }, and answers
// [status, body] (answer(report); a kept report with its issue open by default). `origin` is the server's: the local one
// the preview build talks to, or the hosted one a page that's somewhere else talks to. Its own route: the API's are
// JSON, under /api.
export async function fakeIssueReports(page, { origin = API, answer = () => [201, { id: 'r_1', issue: 312 }] } = {}) {
  const reports = [];
  await page.route(`${origin}/issue-reports`, async (route) => {
    const request = route.request();
    const headers = request.headers();
    const cors = { 'access-control-allow-origin': headers.origin ?? '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const form = await new Response(request.postDataBuffer(), { headers: { 'content-type': headers['content-type'] } }).formData();
    const report = { origin: headers.origin ?? null, fields: {}, files: {} };
    for (const [name, value] of form) {
      if (typeof value === 'string') report.fields[name] = value;
      else report.files[name] = { name: value.name, type: value.type, bytes: Buffer.from(await value.arrayBuffer()) };
    }
    reports.push(report);
    const [status, body] = await answer(report);
    return route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return reports;
}

// A pass as the server makes one: base64url JSON claims, a dot, base64url Ed25519 signature over the
// first part, by a key made once here (GET /api/pass-key answers its public half, so hosts can check).
const PASS_KEY = generateKeyPairSync('ed25519');
export const passKey = PASS_KEY.publicKey.export({ format: 'jwk' }).x;
export const makePass = (claims) => {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${body}.${sign(null, Buffer.from(body), PASS_KEY.privateKey).toString('base64url')}`;
};
const claimsOf = (pass) => JSON.parse(Buffer.from(pass.split('.')[0], 'base64url'));

// /api/me's body for a signed-in member.
export const member = (fields = {}) => ({
  id: 'u_1', username: 'ansi-fan', name: 'ansi-fan', email: 'fan@example.com', emailVerified: true, needsOnboarding: false,
  providers: ['credential'], twoFactorEnabled: false, usernameChangeableAt: null, ...fields,
});

const totpURI = (n) => `otpauth://totp/Phosphor:ansi-fan?secret=JBSWY3DPEHPK3PX${'PQRSTUVW'[n]}&issuer=Phosphor`;
const codes = (word) => Array.from({ length: 10 }, (_, i) => `${word}-code${i}`);

// fakeServer(page, { me, rooms, people, blocked, twoFactor, silencedUntil, room, 'POST /api/...': (body) => [status, reply] }).
// `me` null is signed out (a guest's pass). With `twoFactor`, an email or username sign-in answers the
// challenge, and only verify-totp ('123456') or verify-backup-code ('abcde-fghij') signs in, as a member with
// two-factor on (a sign-in is the default member, or with `signsInAs` fields as given: another person than the host); server.trustDevice is what the last good one was sent. Signed in, verify-totp ('123456') confirms two-factor
// instead, and enable, disable and generate-backup-codes answer 10 codes, and enable a secret (`JBSWY3DPEHPK3PXP`, then `...PXQ` and so on: a new one each time). The lobby's state lists `people` and you (from the hello's pass, as
// the real server does). A member's pass carries
// server.silencedUntil (epoch ms) while it's set. Routes answer [status, body]; server.route(key, answer) changes one
// later. server.requests has every API call ({ method, path, body }); server.lobby.received every
// message the app sent on the lobby socket (a report-room too: nothing answers it); server.lobby.send(msg) pushes one, drop() closes it (both
// throw until the app has connected: the SOCIAL tab shown, and again after a drop). With
// server.lobby.refusing set, a hello is answered refused. POST /api/rooms makes room ROOM_ID; given a
// fakeRoom as `room`, the page's room sockets go to it, and the room is the one the POST describes.
export async function fakeServer(page, { me = null, rooms = [], people = [], blocked = [], twoFactor = false, silencedUntil = null, room, signsInAs = {}, ...overrides } = {}) {
  let socket = null;
  const connected = () => {
    if (!socket) throw new Error('The lobby is not connected: show the SOCIAL tab and wait for its hello first');
    return socket;
  };
  const server = {
    me, rooms, people, blocked, silencedUntil, trustDevice: null, requests: [],
    lobby: {
      received: [],
      refusing: false,
      send: (msg) => connected().send(JSON.stringify(msg)),
      drop: () => {
        connected().close();
        socket = null;
      },
    },
    route: (key, answer) => { routes[key] = answer; },
    sent: (method, path) => server.requests.filter((r) => r.method === method && r.path === path),
  };
  let enabled = 0;   // how many secrets enable has made
  const signIn = () => {
    if (twoFactor) return [200, { twoFactorRedirect: true, twoFactorMethods: ['totp'] }];
    server.me = member(signsInAs);
    return [200, { redirect: false }];
  };
  const verifyCode = (right, wrong) => ({ code, trustDevice }) => {
    if (code !== right) return [401, { code: wrong }];
    if (server.me) {   // signed in already: this confirms setting two-factor up
      server.me = { ...server.me, twoFactorEnabled: true };
      return [200, { token: 't' }];
    }
    server.me = member({ ...signsInAs, twoFactorEnabled: true });
    server.trustDevice = trustDevice;
    return [200, { token: 't' }];
  };
  const routes = {
    'GET /api/me': () => (server.me ? [200, server.me] : [401, { code: 'SIGNED_OUT' }]),
    'GET /api/pass-key': () => [200, { key: passKey }],
    'GET /api/providers': () => [200, { providers: ['discord', 'github'] }],
    'POST /api/rooms': (body, path, request) => {
      room?.made(body);
      return [200, { id: ROOM_ID, link: `${request.headers().origin}/?room=${ROOM_ID}` }];
    },
    'POST /api/pass': (body) => {
      const exp = Math.floor(Date.now() / 1000) + 3600;
      const claims = server.me
        ? { sub: server.me.id, name: server.me.username, guest: false, verified: server.me.emailVerified, key: body.key, exp, ...(server.silencedUntil ? { silencedUntil: server.silencedUntil } : {}) }
        : { sub: 'g_1', name: 'quiet-amber-fox', guest: true, verified: false, key: body.key, exp };
      return [200, { pass: makePass(claims), claims }];
    },
    'GET /api/auth/list-accounts': () => [200, (server.me?.providers ?? []).map((providerId, i) => ({ id: `a_${i}`, providerId }))],
    'GET /api/blocks': () => [200, { blocked: server.blocked }],
    'POST /api/blocks': ({ username }) => {
      server.blocked = [{ id: 'u_' + username, username, since: Date.now() }, ...server.blocked];
      return [200, {}];
    },
    'DELETE /api/blocks/:username': (body, path) => {
      const name = decodeURIComponent(path.split('/').pop());
      server.blocked = server.blocked.filter((b) => b.username !== name);
      return [200, { ok: true }];
    },
    'PATCH /api/me/username': ({ username }) => {
      server.me = { ...server.me, username, name: username };
      return [200, server.me];
    },
    // Linking sends you to the provider; unlinking takes the account's id from list-accounts (a_<index>).
    'POST /api/auth/link-social': ({ provider }) => [200, { url: `https://${provider}.example/link`, redirect: true }],
    'POST /api/auth/unlink-account': ({ accountId }) => {
      const gone = server.me.providers[Number(accountId.slice(2))];
      server.me = { ...server.me, providers: server.me.providers.filter((p) => p !== gone) };
      return [200, { status: true }];
    },
    'POST /api/auth/delete-user': () => { server.me = null; return [200, { success: true }]; },
    // Signing in or up makes you the member (or, with two-factor, asks for the code); Discord and GitHub send you off to the provider.
    'POST /api/auth/sign-in/email': signIn,
    'POST /api/auth/sign-in/username': signIn,
    'POST /api/auth/two-factor/verify-totp': verifyCode('123456', 'INVALID_CODE'),
    'POST /api/auth/two-factor/verify-backup-code': verifyCode('abcde-fghij', 'INVALID_BACKUP_CODE'),
    // Turning it on: enable answers the secret and 10 codes, and '123456' confirms it; disable clears it.
    'POST /api/auth/two-factor/enable': () => [200, { totpURI: totpURI(enabled++), backupCodes: codes('first') }],
    'POST /api/auth/two-factor/disable': () => {
      server.me = { ...server.me, twoFactorEnabled: false };
      return [200, { status: true }];
    },
    'POST /api/auth/two-factor/generate-backup-codes': () => [200, { backupCodes: codes('fresh') }],
    'POST /api/auth/sign-up/email': ({ username, email }) => {
      server.me = member({ username, name: username, email, emailVerified: false });
      return [200, { token: null }];
    },
    'POST /api/auth/sign-in/social': ({ provider }) => [200, { url: `https://${provider}.example/authorize`, redirect: true }],
    'POST /api/auth/sign-out': () => { server.me = null; return [200, { success: true }]; },
    'POST /api/auth/request-password-reset': () => [200, { status: true }],
    'POST /api/auth/change-email': () => [200, { status: true }],
    'POST /api/auth/change-password': () => [200, { status: true }],
    'POST /api/auth/reset-password': () => { server.me = null; return [200, { status: true }]; },
    'POST /api/me/onboarding': ({ username }) => {
      server.me = { ...server.me, username, name: username, needsOnboarding: false };
      return [200, server.me];
    },
    ...overrides,
  };

  await page.route(`${API}/api/**`, async (route) => {
    const request = route.request();
    const cors = {
      'access-control-allow-origin': request.headers().origin ?? '*',
      'access-control-allow-credentials': 'true',
      'access-control-allow-methods': 'GET, POST, PATCH, DELETE',
      'access-control-allow-headers': 'content-type, x-turnstile-token',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const { pathname } = new URL(request.url());
    const body = request.postData() ? request.postDataJSON() : undefined;
    server.requests.push({ method: request.method(), path: pathname, body });
    const key = `${request.method()} ${pathname}`;
    const answer = routes[key] ?? routes[key.replace(/\/[^/]+$/, '/:username')];   // DELETE /api/blocks/<name>
    const [status, reply] = answer ? await answer(body, pathname, request) : [404, { code: 'NOT_FOUND' }];
    return route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(reply) });
  });

  await page.routeWebSocket(`${API.replace(/^http/, 'ws')}/api/lobby`, (ws) => {
    socket = ws;
    ws.onMessage((message) => {
      if (message === 'ping') return ws.send('pong');   // the server's automatic answer
      const msg = JSON.parse(message);
      server.lobby.received.push(msg);
      if (msg.type !== 'hello') return;
      if (server.lobby.refusing) return ws.send(JSON.stringify({ type: 'refused', code: 'bad-pass' }));
      const { sub, name, guest } = claimsOf(msg.pass);
      const you = sub ? [{ sub, name, guest }] : [];
      ws.send(JSON.stringify({ type: 'state', rooms: server.rooms, people: [...you, ...server.people] }));
    });
  });

  await room?.attach(page);
  return server;
}

// A Room (as the server's API describes it), one for every page attached to it, so a host's page and its watchers'
// meet in it: fakeRoom({ password, allowGuests, max, full }). The host's `host` is answered `hosting`
// (and makes it the host's room; an earlier host socket is closed), a `join` `joined`, or its refusal:
// wrong-password for a private room (one with a password), signed-in-only for a guest when allowGuests
// is false, full at max watchers or with `full`. A join by an account already inside takes the older
// peer's place: that one hears replaced, and the host peer-gone. Signals are relayed between the host
// and its watchers; the host hears of each watcher (peer, peer-gone). Settings change the room as the
// Room's checks allow, at most once a second per host socket: a sooner one is answered `settings-now`.
// A host's remove takes the watcher out and sends it removed (the host hears no peer-gone). A report (of a
// person, or report-room of the room) is taken silently, as the server takes it: it's in room.received, and
// nothing answers it.
// End sends ended to everyone. Sockets are closed where the server closes them: after refused (1008),
// ended, removed or replaced (1000), and a watcher's once the host hears it's gone. room.received has every message as { from: 'host' |
// <peer> | null, msg }, room.from(who) the messages of one; room.send(who, msg) pushes one, room.info()
// is the room as the host is told it, room.drop(who) closes a socket, and room.silence(sub, until) sends
// silenced to the host and to each socket whose watcher is that account, as the server does on a silence.
// A page closing counts as its sockets closing (a watcher's or the host's). With hostWaitMs, a host socket closing
// with none left in its place ends the room after that long (it stays otherwise): ended goes to everyone, and a
// later host is refused unavailable, unless artists are in the room when the wait ends: then each hears last-change?,
// the most advanced (or the first let in) after pickWaitMs is named, and everyone hears new-host. A host's artists is
// answered artists-now with its tag, without room.unqualified's subs; room.picking (a sub) is who the room names if they're here, room.relist() says it again unasked, and room.dropHost() drops the host's socket. A hand-over to an
// artist in the room names them (nothing happens for anyone else). The one named has
// its socket become the host's: new-host, hosting, artists-now with the old host. The old host's closes on new-host;
// its host again is refused not-host, and its join skips the password, but room.refusing (a reason) holds for it.
const SETTINGS_EVERY_MS = 1000;
const SIGNALS = ['feedback', 'chat', 'heads-down', null];
const FINAL = { refused: 1008, removed: 1000, ended: 1000, replaced: 1000 };   // messages after which the socket is closed

export function fakeRoom({ password = null, allowGuests = true, max = 12, full = false, hostWaitMs = null, pickWaitMs = 300 } = {}) {
  const sockets = new Map();    // 'host' or a peer id -> its socket
  const watchers = new Map();   // peer -> { sub, name, guest, pass }
  let peers = 0, ended = false, settingsAt = null;   // settingsAt: the host socket's last settings taken
  let artists = [];             // the subs the room holds as artists
  const former = new Set();     // who the role has moved on from
  let answers = null;           // peer -> n, while last-change? is out
  const close = (ws, code, reason) => {
    for (const [who, s] of sockets) if (s === ws) sockets.delete(who);
    ws.close({ code, reason });
  };
  const reply = (ws, msg) => {
    ws.send(JSON.stringify(msg));
    if (Object.hasOwn(FINAL, msg.type)) close(ws, FINAL[msg.type], msg.type);
  };
  const send = (to, msg) => {
    const ws = sockets.get(to);
    if (ws) reply(ws, msg);
  };
  const info = () => ({ ...room.setup, password: undefined, count: watchers.size });   // undefined isn't sent
  const gone = (peer) => {
    if (!watchers.delete(peer)) return;
    send('host', { type: 'peer-gone', peer });
    const ws = sockets.get(peer);
    if (ws) close(ws, 1000, 'gone');
  };
  const settings = (msg) => {
    if (settingsAt !== null && Date.now() - settingsAt < SETTINGS_EVERY_MS) return send('host', { type: 'settings-now', room: info() });
    settingsAt = Date.now();
    if (typeof msg.allowGuests === 'boolean') room.setup.allowGuests = msg.allowGuests;
    if (Number.isInteger(msg.max) && msg.max >= 1 && msg.max <= 30) room.setup.max = msg.max;
    if (SIGNALS.includes(msg.signal)) room.setup.signal = msg.signal;
  };

  const listed = () => artists.filter((sub) => !room.unqualified.includes(sub) && sub !== room.setup.hostSub);
  const artistsNow = (tag) => send('host', { type: 'artists-now', subs: listed(), ...(tag === undefined ? {} : { tag }) });

  // The role moves to this peer, whose socket is the host's from here on.
  const name = (peer, planned) => {
    const w = watchers.get(peer), ws = sockets.get(peer), old = room.setup.hostSub;
    const oldSocket = sockets.get('host');
    former.add(old);
    if (!artists.includes(old)) artists.push(old);
    answers = null;
    Object.assign(room.setup, { hostSub: w.sub, hostName: w.name });
    watchers.delete(peer);
    sockets.delete(peer);
    const said = { type: 'new-host', name: w.name, sub: w.sub, planned };
    for (const other of sockets.values()) other.send(JSON.stringify(said));
    ws.send(JSON.stringify(said));
    if (oldSocket) close(oldSocket, 1000, 'new-host');
    sockets.set('host', ws);
    settingsAt = null;
    reply(ws, { type: 'hosting', room: info(), peers: [...watchers].map(([other, { pass }]) => ({ peer: other, pass })) });
    artistsNow();
  };

  const pick = () => {
    if (!answers || sockets.has('host')) return;
    const here = [...watchers].filter(([, w]) => listed().includes(w.sub));
    if (!here.length) return end();
    const best = here.find(([, w]) => w.sub === room.picking)?.[0] ?? here.reduce((most, [peer]) => ((answers.get(peer) ?? -1) > (answers.get(most) ?? -1) ? peer : most), here[0][0]);
    name(best, false);
  };

  // The wait is over: artists are asked, and the rest is pick's. With none, the room ends.
  const waitOver = () => {
    const here = [...watchers].filter(([, w]) => listed().includes(w.sub));
    if (!here.length) return end();
    answers = new Map();
    for (const [peer] of here) send(peer, { type: 'last-change?' });
    setTimeout(pick, pickWaitMs);
  };

  const end = () => {
    ended = true;
    const everyone = ['host', ...watchers.keys()];
    watchers.clear();
    for (const to of everyone) send(to, { type: 'ended' });
  };

  // A message from a socket that is `who` so far: what it is after it.
  const heard = (ws, who, msg) => {
    if (msg.type === 'host' && !who) {
      const claims = claimsOf(msg.pass);
      if (ended || (room.setup.hostSub && claims.sub !== room.setup.hostSub)) return reply(ws, { type: 'refused', reason: ended ? 'unavailable' : former.has(claims.sub) ? 'not-host' : 'bad-pass' });
      answers = null;
      Object.assign(room.setup, { hostSub: claims.sub, hostName: claims.name });
      const older = sockets.get('host');
      if (older) close(older, 1000, 'replaced');
      sockets.set('host', ws);
      settingsAt = null;
      reply(ws, { type: 'hosting', room: info(), peers: [...watchers].map(([peer, w]) => ({ peer, pass: w.pass })) });
      if (artists.length) artistsNow();
      return 'host';
    }
    if (msg.type === 'join' && !who) {
      const claims = claimsOf(msg.pass);
      const older = [...watchers].filter(([, w]) => w.sub === claims.sub).map(([peer]) => peer);
      const reason = ended ? 'unavailable'
        : room.refusing ?? (claims.guest && !room.setup.allowGuests ? 'signed-in-only'
          : room.setup.password !== null && msg.password !== room.setup.password && !former.has(claims.sub) ? 'wrong-password'
            : full || watchers.size - older.length >= room.setup.max ? 'full' : null);
      if (reason) return reply(ws, { type: 'refused', reason });
      for (const peer of older) {
        send(peer, { type: 'replaced' });
        gone(peer);
      }
      const peer = `p_${++peers}`;
      watchers.set(peer, { sub: claims.sub, name: claims.name, guest: claims.guest, pass: msg.pass });
      sockets.set(peer, ws);
      reply(ws, { type: 'joined', peer, hostName: room.setup.hostName, hostSub: room.setup.hostSub, artists: listed() });
      send('host', { type: 'peer', peer, pass: msg.pass });
      if (answers && listed().includes(claims.sub)) reply(ws, { type: 'last-change?' });
      return peer;
    }
    if (msg.type === 'signal-to' && who === 'host') send(msg.to, { type: 'signal-from', from: 'host', data: msg.data });
    else if (msg.type === 'signal-to' && who) send('host', { type: 'signal-from', from: who, data: msg.data });
    else if (msg.type === 'left' && who === 'host') gone(msg.peer);
    else if (msg.type === 'remove' && who === 'host') {   // the watcher is told and kicked; the host isn't told it's gone
      if (watchers.delete(msg.peer)) send(msg.peer, { type: 'removed' });
    }
    else if (msg.type === 'settings' && who === 'host') settings(msg);
    else if (msg.type === 'end' && who === 'host') end();
    else if (msg.type === 'artists' && who === 'host') {
      artists = [...msg.subs];
      artistsNow(msg.tag);
    } else if (msg.type === 'hand-over' && who === 'host') {
      const to = [...watchers].find(([, w]) => w.sub === msg.to && listed().includes(w.sub));
      if (to) name(to[0], true);
    } else if (msg.type === 'last-change' && answers?.has(who) === false) {
      answers.set(who, msg.n);
    }
    return who;
  };

  const room = {
    setup: { id: ROOM_ID, name: 'a room', hostSub: null, hostName: null, public: password === null, password, allowGuests, max, signal: null, liveSince: Date.now() },
    received: [],
    hostWaitMs,
    unqualified: [],
    refusing: null,
    relist: () => artistsNow(),
    dropHost: () => {   // a dropped socket: the page and its channels carry on, and the wait runs
      close(sockets.get('host'), 1011, 'gone');
      setTimeout(() => { if (!sockets.has('host') && !ended) waitOver(); }, room.hostWaitMs);
    },
    from: (who) => room.received.filter((r) => r.from === who).map((r) => r.msg),
    info,
    send: (who, msg) => {
      if (!sockets.has(who)) throw new Error(`No socket for ${who} in the room`);
      send(who, msg);
    },
    // POST /api/rooms: the room as the host described it.
    made: ({ name, public: isPublic, allowGuests, max, signal, password }) => {
      Object.assign(room.setup, { name, public: isPublic, allowGuests, max, signal, password: password ?? null, liveSince: Date.now() });
    },
    silence: (sub, until) => {
      const to = ['host', ...[...watchers].filter(([, w]) => w.sub === sub).map(([peer]) => peer)];
      for (const who of to) send(who, { type: 'silenced', sub, until });
    },
    drop: (who) => {
      const ws = sockets.get(who);
      if (!ws) throw new Error(`No socket for ${who} in the room`);
      close(ws);
      if (who !== 'host') gone(who);
    },
    attach: (page) => page.routeWebSocket(`${API.replace(/^http/, 'ws')}/api/rooms/*/ws`, (ws) => {
      let was = null;
      const whoNow = () => [...sockets].find(([, s]) => s === ws)?.[0] ?? null;   // being named changes it
      ws.onMessage((message) => {
        if (message === 'ping') return ws.send('pong');   // the server's automatic answer
        const msg = JSON.parse(message);
        const who = whoNow();
        const after = heard(ws, who, msg);
        was = after ?? who ?? was;
        room.received.push({ from: was, msg });
      });
      const closed = () => {
        const who = whoNow();
        if (!who) return;
        sockets.delete(who);
        if (who !== 'host') gone(who);
        else if (room.hostWaitMs !== null) setTimeout(() => { if (!sockets.has('host') && !ended) waitOver(); }, room.hostWaitMs);
      };
      ws.onClose((code, reason) => {
        ws.close({ code, reason });   // with a handler, the closing is ours to finish
        closed();
      });
      page.once('close', closed);   // a page closing doesn't say its sockets closed
    }),
  };
  return room;
}

// The flows two pages share: what of SOCIAL shows (the lobby in the side panel, a page in its dialog, the room you
// watch on the ROOM tab, your room's Settings and stats), the host live through Start a room, a watcher's page and
// joining from the lobby's card.
const PLACES = { lobby: 'section.lobby', 'watch-room': 'div.watch-room', 'host-room': 'div.host-room' };
export const shown = (page, name) => page.locator(PLACES[name] ?? `.people-forms[data-page="${name}"]`);
// The lobby or a page in its dialog, whichever shows; the side panel's Social tab; the label of the box that agrees to
// the terms; and the browser's databases by name (phosphor-social once SOCIAL has made its key).
export const social = (page) => page.locator('section.lobby, .people-forms');
export const lobbyTab = (page) => page.locator('.side-panel').getByRole('tab', { name: 'Social' });
export const TERMS = /^I am 13 or older and agree to the Terms\s*, Privacy Policy\s*, and Community Guidelines$/;
export const databases = (page) => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
// The lobby, in the side panel (opened by the tabs' « if it's folded away, when it's in the page but hidden).
export async function openLobby(page) {
  await page.locator('.side-panel').waitFor({ state: 'attached' });
  const open = page.getByRole('button', { name: 'Expand panel' });
  if (await open.isVisible()) await open.click();
  await lobbyTab(page).click();
}
// The host's Settings and stats, from the gear in the chat's header.
export async function openStats(host) {
  await host.getByRole('button', { name: 'Settings and stats' }).click();
}
// A number in the host's Settings and stats, by its label ("Here now"): the locator of its value.
export const tile = (host, label) => host.locator('dl.numbers > div').filter({ hasText: label }).locator('dd');
// The room as the lobby lists it once it's live (as the server would), and its card there.
export const listing = () => [{
  id: ROOM_ID, name: 'neon harbor', host: 'ansi-fan', count: 0, max: 12, allowGuests: true, signal: null,
  liveSince: Date.now(), thumbnail: null, blockedInside: false,
}];
export const card = (page) => shown(page, 'lobby').getByRole('article').filter({ hasText: 'neon harbor' });

// The host live with a room made through Start a room, with `image` open and the form filled as asked;
// the host's fake server comes back.
export async function goLive(host, room, { image = 'images/gradient.png', welcome = '', password = null, allowGuests = true, me = member() } = {}) {
  const server = await fakeServer(host, { me, room });
  await openApp(host, image);
  await openLobby(host);
  await host.getByRole('button', { name: 'Start a room' }).click();
  await host.getByRole('textbox', { name: 'Room name' }).fill('neon harbor');
  await host.getByRole('textbox', { name: 'Welcome message' }).fill(welcome);
  if (password !== null) {
    await host.getByRole('radio', { name: 'Unlisted (link only)' }).check();
    await host.getByRole('textbox', { name: 'Password' }).fill(password);
  }
  if (!allowGuests) await host.getByRole('checkbox', { name: 'Allow guests' }).uncheck();
  await host.getByRole('button', { name: 'Go live' }).click();
  await expect.poll(() => store(host, 'room', (r) => r.status), { intervals: [100] }).toBe('live');
  return server;
}

// The watcher's page, its lobby listing the room (as the server would once it's live), `blocked` the
// people it has blocked.
export async function watcherPage(context, room, { me = null, blocked = [], ...serverOptions } = {}) {
  const watcher = await context.newPage();
  watcher.server = await fakeServer(watcher, { me, room, rooms: listing(), blocked, ...serverOptions });   // to change what it says later
  return watcher;
}

// Joined from the lobby card, with the host's art.
export async function joinFromCard(watcher) {
  await openLobby(watcher);
  await card(watcher).getByRole('button', { name: /^Join/ }).click();
  await expect.poll(() => store(watcher, 'room', (r) => r.status), { timeout: 20_000, intervals: [100] }).toBe('live');
  await expect.poll(() => store(watcher, 'room', (r) => !!r.art), { intervals: [100] }).toBe(true);
}

// Opens a room's link, and says yes to joining it.
export async function followLink(page) {
  await page.goto(`/?room=${ROOM_ID}`);
  await page.getByRole('dialog', { name: 'Join this room?' }).getByRole('button', { name: 'Join', exact: true }).click();
}

// The address and the page, as the flows read them: a tab selected, the address (its path, query and hash), the question a link
// asks, the chat panel (its messages, its box, and its "N here", which opens who is here), and whether you're in no room.
export const selected = (page, label) => expect(tab(page, label)).toHaveAttribute('aria-selected', 'true');
export const addressIs = (page, address) => expect.poll(() => { const url = new URL(page.url()); return url.pathname + url.search + url.hash; }).toBe(address);
export const asked = (page) => page.getByRole('dialog', { name: 'Join this room?' });
export const chat = (page) => page.getByRole('complementary', { name: 'Chat' });
export const messages = (page) => chat(page).getByRole('log').locator('.message');
export const box = (page) => chat(page).getByRole('textbox', { name: 'Message' });
export const here = (page) => chat(page).getByRole('button', { name: /^\d+ here$/ });
// Says `text` the way a person does: into the box, then Enter.
export async function say(page, text) {
  await box(page).fill(text);
  await box(page).press('Enter');
}
export const outOfRoom = (page) => expect.poll(() => store(page, 'room', (r) => r.role)).toBe(null);
export const live = (page) => expect.poll(() => store(page, 'room', (r) => r.status), { timeout: 20_000, intervals: [100] }).toBe('live');
export const joins = (room) => room.received.filter((r) => r.msg.type === 'join').length;

// A host live in `room` (with goLive's options), and a watcher on it from the lobby's card, on ROOM.
export async function watching(host, context, room, options) {
  await goLive(host, room, options);
  const watcher = await watcherPage(context, room);
  await watcher.goto('/');
  await joinFromCard(watcher);
  await addressIs(watcher, `/room?room=${ROOM_ID}`);
  return watcher;
}

// The host live in a room of its own (welcome pinned), and a watcher who has joined from the lobby's card as `me` (a guest
// if none).
export async function inRoom(host, context, { welcome = '', me = null } = {}) {
  const room = fakeRoom();
  const server = await goLive(host, room, { welcome });
  const watcher = await watcherPage(context, room, { me });
  await watcher.goto('/');
  await joinFromCard(watcher);
  return { room, watcher, server };
}

// The host's page goes away and comes back, as a reload does; it waits at who-you-are until release(). Its question on
// leaving is for the test to accept, once per page: a second handler would accept it twice, which throws.
export async function hostAway(host) {
  let release = null;
  const held = new Promise((resolve) => { release = resolve; });
  await host.route(/\/api\/me$/, async (route) => {
    await held;
    await route.fallback().catch(() => {});   // the page may have gone on by now
  });
  await host.reload();
  return release;
}

// The edit layer's cells as one string, in order, so two pages' can be compared.
export const edits = (page) => store(page, 'project', (p) => JSON.stringify([...p.editCells].sort(([a], [b]) => (a < b ? -1 : 1))));

// Drawing together: someone in the room who can be asked (a member, not the host), who is here in the host's
// list and how to pick from their ⋯.
export const ARTIST = member({ id: 'u_2', username: 'tin_owl', name: 'tin_owl', email: 'owl@example.com' });
export const people = (host) => chat(host).getByRole('list', { name: 'Who is here' });
export const rowOf = (host, name = ARTIST.name) => people(host).getByRole('listitem').filter({ hasText: name });
export const invitation = (page) => chat(page).getByRole('status').filter({ hasText: 'invited you to draw' });
export const mayDraw = (page) => expect.poll(() => store(page, 'drawing', (d) => d.mayDraw), { timeout: 20_000, intervals: [100] });
export async function fromMenu(host, action, name = ARTIST.name) {
  if (!await people(host).isVisible()) await here(host).click();
  await rowOf(host, name).getByRole('button', { name: `More for ${name}` }).click();
  await rowOf(host, name).getByRole('button', { name: action }).click();
}

// A member in the room from the lobby's card, asked by the host (Make artist), and not answered yet.
export async function invitedPage(context, host, room, { me = ARTIST, prepare = async () => {} } = {}) {
  const page = await watcherPage(context, room, { me });
  await page.goto('/');
  await prepare(page);
  await joinFromCard(page);
  await fromMenu(host, 'Make artist', me.name);
  await expect(invitation(page)).toBeVisible();
  return page;
}

// That member, having said yes, with the room's art open.
export async function artistPage(context, host, room, options) {
  const page = await invitedPage(context, host, room, options);
  await invitation(page).getByRole('button', { name: 'Accept' }).click();
  await mayDraw(page).toBe(true);
  await settled(page);
  return page;
}
