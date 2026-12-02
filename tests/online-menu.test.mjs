import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';

let source;
before(async () => {
  const result = await build({ entryPoints: ['src/lan/lobby.ts'], bundle: true, write: false,
    format: 'iife', globalName: 'LobbyModule', platform: 'browser',
    define: { 'import.meta.env.VITE_ROADSTER_API_URL': '"https://api.example"' } });
  source = result.outputFiles[0].text;
});

function setup() {
  const nodes = new Map();
  const node = () => ({ hidden: false, textContent: '', children: [], events: {}, attrs: {}, dataset: {},
    style: { setProperty() {} }, setAttribute(key, value) { this.attrs[key] = value; },
    addEventListener(key, callback) { this.events[key] = callback; },
    replaceChildren() { this.children = []; },
    append(...children) { this.children = this.children.filter(child => !children.includes(child)).concat(children); },
    focus() {} });
  const element = id => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); };
  let socket;
  let now = 0;
  class WebSocket {
    static OPEN = 1;
    readyState = 1;
    bufferedAmount = 0;
    events = {};
    constructor() { socket = this; }
    addEventListener(key, callback) { this.events[key] = callback; }
    send() {}
    emit(data, at = now) { now = at; this.events.message({ data: JSON.stringify(data) }); }
  }
  const context = vm.createContext({ URL, WebSocket, navigator: { language: 'en' },
    document: { createElement: node, documentElement: {} }, localStorage: { getItem() { return null; } },
    window: { clearTimeout() {}, setTimeout() {} }, performance: { now: () => now } });
  vm.runInContext(source, context);
  let proposals = 0;
  const lobby = new context.LobbyModule.LanLobby(element, () => {}, () => { proposals++; lobby.open(); });
  lobby.begin('Me');
  socket.emit({ type: 'hello', id: 1 });
  return { lobby, element, socket, proposals: () => proposals };
}

const player = id => ({ id, name: `Driver ${id}`, room: '', phase: 'idle' });

test('online presence shows a menu card without interrupting play; clicking opens the lobby', () => {
  const { element, socket, proposals, lobby } = setup();
  socket.emit({ type: 'presence', players: Array.from({ length: 8 }, (_, i) => player(i + 1)) });
  assert.equal(proposals(), 0);
  assert.equal(lobby.isOpen, false);
  assert.equal(element('lan-presence').hidden, false);
  assert.equal(element('online-players-count').textContent, '7');
  assert.equal(element('online-players-preview').children.length, 5);
  assert.equal(element('online-players-preview').children[4].textContent, '+3');
  element('lan-presence').events.click();
  assert.equal(lobby.isOpen, true);
  assert.equal(element('lan-presence').attrs['aria-expanded'], 'true');
  lobby.leave();
  assert.equal(element('lan-presence').attrs['aria-expanded'], 'false');
});

test('the card disappears when peers leave or the connection closes', () => {
  const { element, socket } = setup();
  socket.emit({ type: 'presence', players: [player(1), player(2)] });
  assert.equal(element('lan-presence').hidden, false);
  socket.emit({ type: 'presence', players: [player(1)] });
  assert.equal(element('lan-presence').hidden, true);
  socket.emit({ type: 'presence', players: [player(2)] });
  socket.events.close();
  assert.equal(element('lan-presence').hidden, true);
});

test('spectating follows the highest-ranked connected opponent still driving', () => {
  const { lobby, socket } = setup();
  const racer = (id, distance, crashed = false, connected = true) => ({
    ...player(id), paint: 'white', connected, drive: { distance, crashed },
  });
  const players = [racer(1, 900, true), racer(2, 200), racer(3, 400),
    racer(4, 800, true), racer(5, 600, false, false), { ...racer(6, 0), drive: null }];
  const room = { type: 'room', phase: 'racing', code: 'TEST', round: 1, host: 1, players };
  socket.emit(room);
  assert.equal(lobby.spectatorTarget().id, 3);
  socket.emit({ type: 'drive', round: 1, id: 2, drive: { distance: 450, crashed: false } });
  assert.equal(lobby.spectatorTarget().id, 2);
  socket.emit({ type: 'drive', round: 1, id: 2, drive: { distance: 470, crashed: true } });
  assert.equal(lobby.spectatorTarget().id, 3);
  socket.emit({ type: 'drive', round: 1, id: 3, drive: { distance: 480, crashed: true } });
  assert.equal(lobby.spectatorTarget(), undefined);
});

const driveAt = (x, angle = 0, crashed = false) => ({
  car: { x, y: 3, angle },
  wheels: [{ x: x - 1, y: 2, angle }, { x: x + 1, y: 2, angle }],
  distance: x, crashed,
});

test('a winner watches the leading active rival and switches as drivers finish or leave', () => {
  const { lobby, element, socket } = setup();
  const racers = [1000, 900, 850, 800].map((distance, index) => ({
    ...player(index + 1), paint: 'white', connected: true, drive: driveAt(distance),
  }));
  const room = { type: 'room', phase: 'racing', code: 'TEST', round: 1, host: 1, target: 1000,
    winner: 1, players: racers, serverTime: 0, endsAt: 180000 };
  socket.emit(room);
  assert.equal(lobby.finished, true);
  assert.equal(lobby.spectatorTarget().id, 2);
  lobby.updateClock(0, false, lobby.spectatorTarget());
  assert.equal(element('lan-race-notice').textContent, 'You finished first · Watching Driver 2');

  socket.emit({ type: 'drive', round: 1, id: 2, drive: driveAt(1000) }, 100);
  assert.equal(lobby.spectatorTarget().id, 3);
  racers[1].drive = driveAt(1000);
  racers[2].connected = false;
  socket.emit(room, 150);
  assert.equal(lobby.spectatorTarget().id, 4);
  socket.emit({ ...room, phase: 'results' });
  assert.equal(lobby.spectatorTarget(), undefined);
  assert.equal(lobby.isOpen, true);
});

function setupRace() {
  const { lobby, socket } = setup();
  const room = { type: 'room', phase: 'racing', code: 'TEST', round: 1, host: 1,
    players: [1, 2].map(id => ({ ...player(id), paint: 'white', connected: true, drive: null })) };
  socket.emit(room);
  const send = (drive, at) => socket.emit({ type: 'drive', round: 1, id: 2, drive }, at);
  const render = at => lobby.renderRival(lobby.room.players[1], at).drive;
  return { lobby, socket, room, send, render };
}

test('rival body and wheels interpolate together while official standings use the latest packet', () => {
  const { lobby, send, render } = setupRace();
  lobby.seedRivals(driveAt(0));
  send(driveAt(2, 3.1), 50);
  send(driveAt(4, -3.1), 100);
  const visible = render(195);
  assert.equal(visible.car.x, 3);
  assert.equal(visible.wheels[0].x, 2);
  assert.equal(visible.wheels[1].x, 4);
  assert.ok(Math.abs(visible.car.angle - Math.PI) < 1e-8);
  assert.equal(lobby.spectatorTarget().drive.distance, 4);
});

test('rival keeps advancing at render cadence through uneven packet arrivals', () => {
  const { send, render } = setupRace();
  const jitter = [0, 25, 5, 65, 20, 45, 70];
  const packets = [];
  for (let index = 0; index < 24; index++) {
    const sentAt = index * 50;
    const arrivedAt = Math.max(packets.at(-1)?.arrivedAt ?? 0, sentAt + jitter[index % jitter.length]);
    packets.push({ arrivedAt, drive: driveAt(index * 2) });
  }
  let x = 0;
  for (let now = 0; now <= 1200; now += 16) {
    while (packets[0]?.arrivedAt <= now) {
      const { arrivedAt, drive } = packets.shift();
      send(drive, arrivedAt);
    }
    const next = render(now).car.x;
    assert.ok(next >= x - 0.05 && next <= x + 1.6, `at ${now}ms: ${x} -> ${next}`);
    x = next;
  }
  assert.ok(x > 38 && x < 46);
});

test('rival coasts through packet loss, stops, and blends back when a burst arrives', () => {
  const { send, render } = setupRace();
  send(driveAt(0), 0);
  send(driveAt(2), 50);
  send(driveAt(4), 100);
  assert.ok(render(280).car.x > 4);
  const stopped = render(500).car.x;
  assert.ok(stopped > 4 && stopped < 8);
  assert.equal(render(900).car.x, stopped);
  send(driveAt(28), 900);
  send(driveAt(30), 901);
  send(driveAt(32), 902);
  assert.ok(Math.abs(render(902).car.x - stopped) < 0.1);
  const resumed = render(918);
  assert.ok(resumed.car.x > stopped && resumed.car.x < stopped + 1);
  assert.ok(Math.abs(resumed.car.x - resumed.wheels[0].x - 1) < 1e-8);
  assert.ok(Math.abs(render(2900).car.x - 32) < 0.02);
});

test('a rival settles on the crash pose and a new round clears old movement', () => {
  const { lobby, socket, room, send, render } = setupRace();
  send(driveAt(2), 50);
  send(driveAt(4), 100);
  render(255);
  send(driveAt(5, 0, true), 270);
  assert.equal(lobby.spectatorTarget(), undefined);
  const wreck = render(2200);
  assert.ok(Math.abs(wreck.car.x - 5) < 0.01);
  assert.equal(wreck.crashed, true);
  socket.emit({ ...room, round: 2 }, 2300);
  send(driveAt(100), 2350);
  lobby.seedRivals(driveAt(0));
  assert.equal(render(2400).car.x, 0);
});
