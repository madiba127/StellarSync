import { describe, expect, it } from 'vitest';
import { BLOCKS, findView, type Ctx } from '../src/shared/blocks';
import { commandFromAct } from '../src/shared/control';
import { renderBlock } from '../src/renderer/render';

const pages = [{ id: 'main', name: 'Main' }, { id: 'fl', name: 'Flight', auto: 'ship' as const }, { id: 'ft', name: 'On foot', auto: 'foot' as const }];
const ctx = (page = 'main'): Ctx => ({ link: { status: 'connected' }, now: 0, events: [], trace: () => '', pages: { page, pages, autoPages: true } });
const model = (view: string, opts: object, c = ctx()) => findView('page_button', view)!.view.render({}, c, opts);

describe('page button', () => {
  it('comes in whole-square sizes', () => {
    const def = BLOCKS.find((b) => b.id === 'page_button')!;
    expect(def.views.map((v) => `${v.w}x${v.h}`)).toEqual(['1x1', '2x1', '2x2', '4x2', '2x4', '4x4']);
  });
  it('opens its page and lights while that page is on screen', () => {
    const m = model('square', { page: 'fl' });
    expect(m.label).toBe('Flight');
    expect(commandFromAct(m.act!)).toEqual({ type: 'page', id: 'fl' });
    expect(m.light).toBe('off');
    expect(model('square', { page: 'fl' }, ctx('fl')).light).toBe('on');
    expect(m.sub).toBe('PAGE 2 OF 3');
    expect(m.icon).toBe('ship');
  });
  it('uses the chosen icon, and says when the page is missing', () => {
    expect(model('wide', { page: 'ft', icon: 'log' }).icon).toBe('log');
    const gone = model('square', { page: 'deleted' });
    expect(gone.idle).toBe(true);
    expect(gone.act).toBeUndefined();
    expect(model('square', {}).label).toBe('Pick a page');
  });
  it('draws every size with one touch zone', () => {
    for (const v of findView('page_button', 'square')!.def.views) {
      const html = renderBlock({ ...v.render({}, ctx('ft'), { page: 'ft' }), label: 'Walk <b>' }, 'tiles', v.w, v.h, { uid: 'u' });
      expect(html.match(/data-act="page:ft"/g)?.length).toBe(1);
      expect(html).toContain('aria-current="page"');
      expect(html).not.toContain('<b>');
      expect(html).toContain('WALK &lt;B&gt;');
    }
  });
});
