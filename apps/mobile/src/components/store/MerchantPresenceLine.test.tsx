import Module from 'node:module';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'ios', select: (o: any) => o.ios ?? o.default }, StyleSheet: { create: (s: unknown) => s }, View: 'View' }));
vi.mock('react-native-paper', () => ({ Text: 'Text', Switch: 'Switch' }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string, o?: { count?: number }) =>
      (fallback ?? key).replace('{{count}}', String(o?.count)),
  }),
}));
vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({
    colors: { divider: '#ddd', error: { main: '#f00' }, success: { main: '#0a0' }, text: { primary: '#000', secondary: '#555', muted: '#999' } },
    spacing: { sm: 12 },
  }),
}));
const save = vi.hoisted(() => vi.fn());
vi.mock('../../services/businessApi', () => ({ businessApi: { orders: { setPresenceVisible: save } } }));

import { CheckoutDelayNotes, MerchantDelayNote, MerchantPresenceLine } from './MerchantPresenceLine';
import { MerchantPresenceSetting } from '../business/MerchantPresenceSetting';

type Node = { type: unknown; props: Record<string, any>; children: Array<Node | string> | null; findAll: (fn: (n: Node) => boolean) => Node[] };
type Renderer = { root: Node; unmount: () => void };
const tr = Module.createRequire(import.meta.url)('react-test-renderer') as {
  create: (el: React.ReactElement) => Renderer;
  act: (cb: () => void | Promise<void>) => Promise<void>;
};
const textOf = (n: Node): string => (n.children ?? []).map((c) => (typeof c === 'string' ? c : textOf(c))).join('');
async function mount(el: React.ReactElement) {
  let r!: Renderer;
  await tr.act(async () => {
    r = tr.create(el);
  });
  return r;
}
const byId = (r: Renderer, id: string) => r.root.findAll((n) => typeof n.type === 'string' && n.props.testID === id)[0];

describe('MerchantPresenceLine', () => {
  it('uses a green dot only when online', async () => {
    const on = await mount(<MerchantPresenceLine presence={{ state: 'online', last_active: { unit: 'now', value: null } }} />);
    expect(textOf(on.root)).toBe('Seller online');
    expect(byId(on, 'merchant-presence-dot').props.style[1].backgroundColor).toBe('#0a0');
    const off = await mount(<MerchantPresenceLine presence={{ state: 'offline', last_active: { unit: 'days', value: 3 } }} />);
    expect(textOf(off.root)).toBe('Last active 3 days ago');
    expect(byId(off, 'merchant-presence-dot').props.style[1].backgroundColor).toBe('#999');
    await tr.act(async () => {
      on.unmount();
      off.unmount();
    });
  });

  it('hides offline on item pages', async () => {
    const r = await mount(<MerchantPresenceLine surface="item" presence={{ state: 'offline', last_active: { unit: 'hours', value: 2 } }} />);
    expect(textOf(r.root)).toBe('');
    await tr.act(async () => r.unmount());
  });

  it('shows delay notes', async () => {
    const r = await mount(
      <>
        <MerchantDelayNote source={{ may_delay_confirmation: true }} />
        <CheckoutDelayNotes groups={[{ business_name: 'A' }, { business_name: 'B', may_delay_confirmation: true }]} />
      </>
    );
    expect(textOf(r.root)).toContain('B · This store hasn’t been active recently.');
  });
});

describe('MerchantPresenceSetting', () => {
  it('saves and rolls back on failure', async () => {
    const onChange = vi.fn();
    const r = await mount(<MerchantPresenceSetting visible onChange={onChange} />);
    save.mockResolvedValueOnce({ success: true, presence_visible: false });
    await tr.act(async () => byId(r, 'merchant-presence-switch').props.onValueChange(false));
    expect(save).toHaveBeenCalledWith(false);
    expect(onChange).toHaveBeenLastCalledWith(false);
    save.mockRejectedValueOnce(new Error('x'));
    await tr.act(async () => byId(r, 'merchant-presence-switch').props.onValueChange(false));
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(textOf(r.root)).toContain('Couldn’t save this setting.');
  });
});
