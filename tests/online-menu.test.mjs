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
    replaceChildren() { this.children = []; }, append(child) { this.children.push(child); }, focus() {} });
  const element = id => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); };
  let socket;
  class WebSocket {
    static OPEN = 1;
    readyState = 1;
    bufferedAmount = 0;
    events = {};
    constructor() { socket = this; }
    addEventListener(key, callback) { this.events[key] = callback; }
    send() {}
    emit(data) { this.events.message({ data: JSON.stringify(data) }); }
  }
  const context = vm.createContext({ URL, WebSocket, navigator: { language: 'en' },
    document: { createElement: node, documentElement: {} }, localStorage: { getItem() { return null; } },
    window: { clearTimeout() {}, setTimeout() {} }, performance: { now: () => 0 } });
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
