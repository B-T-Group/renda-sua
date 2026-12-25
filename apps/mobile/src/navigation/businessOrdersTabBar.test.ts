import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(resolve(__dirname, rel), 'utf8');

/**
 * Business Orders must always show the docked bottom tab bar and never the
 * top-left Home button (removed on 2026-12-25 at Samuel's request).
 * The navigator pulls in every business screen, so this guards the wiring at
 * the source level; list padding is covered by the render suite.
 */
describe('Business Orders keeps the bottom tab bar', () => {
  const nav = read('./BusinessRootNavigator.tsx');
  const ordersTab = nav.slice(
    nav.indexOf('name="BusinessOrders"\n'),
    nav.indexOf("tabIds.includes('requests')")
  );

  it('does not hide the tab bar or render the header Home button on the Orders tab', () => {
    expect(ordersTab).toContain('component={BusinessOrdersListScreen}');
    expect(ordersTab).not.toContain("display: 'none' },\n            tabBarLabel");
    expect(ordersTab).not.toMatch(/tabBarStyle:\s*\{\s*display:\s*'none'/);
    expect(nav).not.toContain('business-orders-home');
    expect(ordersTab).not.toContain('headerLeft');
  });

  it('registers the Orders screen in the tabs for rent focus too, without a tab button', () => {
    expect(nav).not.toContain("{tabIds.includes('orders') ? (");
    expect(ordersTab).toContain("tabBarButton: tabIds.includes('orders') ? undefined : () => null");
  });

  it('hands the legacy stack BusinessOrdersList route off to the Orders tab', () => {
    expect(nav).toContain('component={BusinessOrdersListRedirect}');
    expect(nav).toMatch(/function BusinessOrdersListRedirect[\s\S]*navigateBusinessOrdersTab\(navigation/);
  });

  it('reserves tab bar space at the bottom of the Orders tab list', () => {
    const list = read('../screens/business/BusinessOrdersListScreen.tsx');
    const matches = list.match(
      /route\.name === 'BusinessOrders' \? tabListBottomPadding : 24 \+ insets\.bottom/g
    );
    expect(matches?.length).toBe(2);
  });

  it('leaves Delegate orders navigation untouched', () => {
    const delegate = read('./DelegateRootNavigator.tsx');
    expect(delegate).toContain('useMainTabContentBottomPadding(24)');
    expect(delegate).not.toContain('business-orders-home');
  });
});
