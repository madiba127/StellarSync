// Settings panel of the "Go to page" key. Stream Deck calls connectElgatoStreamDeckSocket when the panel opens.
const select = document.getElementById('page');
const note = document.getElementById('note');
let settings = {};
let pages = [];
let connected = false;

function draw() {
  const options = [new Option('Pick a page…', '')];
  for (const p of pages) options.push(new Option(p.name, p.id));
  const current = pages.find((p) => p.id === settings.page) ?? pages.find((p) => p.name === settings.name);
  // keep the saved choice visible while the app is closed or after the page was deleted
  if (!current && settings.page) options.push(new Option(connected ? `${settings.name} (deleted)` : settings.name, settings.page));
  select.replaceChildren(...options);
  select.value = current?.id ?? settings.page ?? '';
  note.textContent = connected ? 'Add and rename pages in the StellarSync designer.' : 'Start StellarSync to see your pages.';
}

window.connectElgatoStreamDeckSocket = (port, uuid, registerEvent, _info, actionInfo) => {
  const { action, payload } = JSON.parse(actionInfo);
  settings = payload.settings ?? {};
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const send = (m) => ws.send(JSON.stringify(m));
  ws.onopen = () => {
    send({ event: registerEvent, uuid });
    send({ event: 'sendToPlugin', action, context: uuid, payload: { type: 'pages' } });
  };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.event === 'didReceiveSettings') settings = m.payload.settings ?? {};
    else if (m.event === 'sendToPropertyInspector') ({ pages, connected } = m.payload);
    else return;
    draw();
  };
  select.onchange = () => {
    const p = pages.find((x) => x.id === select.value);
    settings = p ? { page: p.id, name: p.name } : {};
    send({ event: 'setSettings', context: uuid, payload: settings });
    draw();
  };
  draw();
};
