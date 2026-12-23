import streamDeck, { SingletonAction, type KeyAction, type KeyDownEvent, type WillAppearEvent } from '@elgato/streamdeck';
import type { ControlCommand, ControlState } from '../../src/shared/control';
import { AppLink } from './link';

const UUID = 'io.github.madiba127.stellarsync';
const link = new AppLink();

type PageSettings = { page?: string; name?: string };
type Settings = PageSettings;

interface KeyLook { state?: 0 | 1; title?: string }

/** A key that sends one command and mirrors the app's state. */
class Key extends SingletonAction<Settings> {
  override readonly manifestId: string;
  constructor(
    id: string,
    /** the command for a press; desired is the state picked in a multi action, if any */
    private command: (s: ControlState, settings: Settings, desired?: number) => ControlCommand | null,
    private look: (s: ControlState, settings: Settings) => KeyLook,
  ) {
    super();
    this.manifestId = `${UUID}.${id}`;
  }

  override async onWillAppear(ev: WillAppearEvent<Settings>): Promise<void> {
    if (ev.action.isKey()) await this.draw(ev.action, ev.payload.settings);
  }

  override async onDidReceiveSettings(ev: { action: { isKey(): boolean }; payload: { settings: Settings } }): Promise<void> {
    if (ev.action.isKey()) await this.draw(ev.action as KeyAction<Settings>, ev.payload.settings);
  }

  override async onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
    const desired = ev.payload.isInMultiAction ? ev.payload.userDesiredState : undefined;
    const cmd = link.state && this.command(link.state, ev.payload.settings, desired);
    if (!cmd || !link.send(cmd)) await ev.action.showAlert();
  }

  async refresh(): Promise<void> {
    for (const a of this.actions) if (a.isKey()) await this.draw(a, await a.getSettings());
  }

  private async draw(a: KeyAction<Settings>, settings: Settings): Promise<void> {
    if (a.isInMultiAction()) return; // no key of its own to draw on
    const look = link.state ? this.look(link.state, settings) : { state: 0 as const, title: 'Offline' };
    if (look.state !== undefined) await a.setState(look.state);
    await a.setTitle(look.title);
  }
}

/** The page a key points at: by id, or by name if that page was deleted and made again. */
const target = (s: ControlState, k: PageSettings) => s.pages.find((p) => p.id === k.page) ?? s.pages.find((p) => p.name === k.name);
const want = (desired?: number) => (desired === undefined ? undefined : desired === 1);

const goTo = new Key('page',
  (s, k) => { const p = target(s, k); return p ? { type: 'page', id: p.id } : null; },
  (s, k) => { const p = target(s, k); return { state: p && p.id === s.page ? 1 : 0, title: p?.name ?? (k.page ? 'Deleted' : 'Pick page') }; });

const keys = [
  new Key('hud', (_s, _k, d) => ({ type: 'hud', show: want(d) }), (s) => ({ state: s.hudVisible ? 1 : 0 })),
  new Key('auto', (_s, _k, d) => ({ type: 'auto', on: want(d) }), (s) => ({ state: s.autoPages ? 1 : 0 })),
  new Key('next', () => ({ type: 'step', by: 1 }), () => ({})),
  new Key('prev', () => ({ type: 'step', by: -1 }), () => ({})),
  goTo,
];
for (const k of keys) streamDeck.actions.registerAction(k);

const tellPanel = () => streamDeck.ui.sendToPropertyInspector({
  connected: !!link.state,
  pages: (link.state?.pages ?? []).map(({ id, name }) => ({ id, name })),
});
streamDeck.ui.onSendToPlugin(() => void tellPanel());

link.on('change', () => {
  if (streamDeck.ui.action) void tellPanel();
  for (const k of keys) k.refresh().catch((e) => streamDeck.logger.error(e));
});
link.on('problem', (m) => streamDeck.logger.warn(m));

await streamDeck.connect();
link.start();
