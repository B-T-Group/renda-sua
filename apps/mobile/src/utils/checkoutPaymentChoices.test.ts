/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import type { CheckoutPaymentMethod } from '../types/checkout';
import {
  checkoutSubmitLabel,
  resolveMobileMoneyDeliveryChoice,
  visibleMobileMoneyDeliveryTimings,
  type CheckoutTiming,
} from './checkoutPaymentChoices';

function translator(locale: typeof en | typeof fr) {
  return (key: string, fallback: string): unknown => {
    let value: any = locale;
    for (const part of key.split('.')) value = value?.[part];
    return typeof value === 'string' ? value : fallback;
  };
}

const delivery = {
  checkoutMethod: 'MOBILE_MONEY' as const,
  isDiaspora: false,
  payTiming: 'pay_at_delivery' as CheckoutTiming,
  payAtDeliveryAllowed: true,
  payNowEnabled: true,
  payAfterConfirm: false,
};

describe('Mobile Money delivery choices', () => {
  it('shows only pay now in the online card; pay on delivery is a separate unified card', () => {
    const choice = resolveMobileMoneyDeliveryChoice(delivery)!;
    expect(visibleMobileMoneyDeliveryTimings(choice)).toEqual(['pay_now']);
  });

  it.each([
    { overrides: { payNowEnabled: false }, visible: [] },
    {
      overrides: { payAfterConfirm: true, payTiming: 'pay_now' as const },
      visible: ['pay_now'],
    },
  ])('shows only the fixed timing ($visible)', ({ overrides, visible }) => {
    const choice = resolveMobileMoneyDeliveryChoice({
      ...delivery,
      ...overrides,
    })!;
    expect(choice.canChooseTiming).toBe(false);
    expect(visibleMobileMoneyDeliveryTimings(choice)).toEqual(visible);
  });

  it('does not offer a second timing when pay at delivery is not allowed', () => {
    const choice = resolveMobileMoneyDeliveryChoice({
      ...delivery,
      payAtDeliveryAllowed: false,
    })!;
    expect(choice.canChooseTiming).toBe(false);
  });

  it('leaves card and diaspora checkout unchanged', () => {
    expect(
      resolveMobileMoneyDeliveryChoice({
        ...delivery,
        checkoutMethod: 'STRIPE',
      })
    ).toBeUndefined();
    expect(
      resolveMobileMoneyDeliveryChoice({ ...delivery, isDiaspora: true })
    ).toBeUndefined();
    expect(
      resolveMobileMoneyDeliveryChoice({
        ...delivery,
        checkoutMethod: undefined,
      })
    ).toBeUndefined();
  });
});

describe.each([
  {
    lang: 'fr',
    locale: fr,
    momo: 'Payer avec MoMo',
    place: 'Passer la commande',
    stripe: 'Payer maintenant',
  },
  {
    lang: 'en',
    locale: en,
    momo: 'Pay with MoMo',
    place: 'Place order',
    stripe: 'Pay now',
  },
])('checkout submit label ($lang)', ({ locale, momo, place, stripe }) => {
  const t = translator(locale);
  const base = {
    t,
    isStripeRail: false,
    isCash: false,
    payTiming: 'pay_now' as CheckoutTiming,
    payAfterConfirm: false,
  };

  it.each([
    { name: 'Mobile Money now', input: {}, expected: momo },
    {
      name: 'Mobile Money at delivery',
      input: { payTiming: 'pay_at_delivery' as const },
      expected: place,
    },
    {
      name: 'Mobile Money at pickup',
      input: { payTiming: 'pay_at_pickup' as const },
      expected: place,
    },
    {
      name: 'Mobile Money after confirmation',
      input: { payAfterConfirm: true },
      expected: place,
    },
    {
      name: 'cash at delivery',
      input: { isCash: true, payTiming: 'pay_at_delivery' as const },
      expected: place,
    },
    {
      name: 'cash with a previous pay-now selection',
      input: { isCash: true },
      expected: place,
    },
    {
      name: 'cash at pickup',
      input: { isCash: true, payTiming: 'pay_at_pickup' as const },
      expected: place,
    },
    {
      name: 'cash when the item has a deposit',
      input: { isCash: true, depositLabel: 'Deposit' },
      expected: place,
    },
    { name: 'Stripe', input: { isStripeRail: true }, expected: stripe },
    {
      name: 'deferred Mobile Money with a deposit',
      input: { payTiming: 'pay_at_delivery' as const, depositLabel: 'Deposit' },
      expected: 'Deposit',
    },
  ])('$name', ({ input, expected }) => {
    expect(checkoutSubmitLabel({ ...base, ...input })).toBe(expected);
  });
});

function findNodes(
  root: ts.Node,
  predicate: (node: ts.Node) => boolean
): ts.Node[] {
  const found: ts.Node[] = [];
  const visit = (node: ts.Node) => {
    if (predicate(node)) found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return found;
}

describe.each(['PlaceOrderScreen', 'CartCheckoutScreen'])(
  '%s submission',
  (screenName) => {
    const source = readFileSync(
      new URL('../screens/client/' + screenName + '.tsx', import.meta.url),
      'utf8'
    );
    const tree = ts.createSourceFile(
      screenName + '.tsx',
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX
    );

    const declaration = (name: string): ts.Expression => {
      const nodes = findNodes(
        tree,
        (n) =>
          ts.isVariableDeclaration(n) &&
          ts.isIdentifier(n.name) &&
          n.name.text === name
      ) as ts.VariableDeclaration[];
      if (!nodes[0]?.initializer) throw new Error('Missing ' + name);
      return nodes[0].initializer;
    };
    const submitCall = declaration('onSubmit') as ts.CallExpression;
    const submitFunction = submitCall
      .arguments[0] as ts.ArrowFunction;
    const submitBody = submitFunction.body as ts.Block;

    // Run the screen's real code up to the order-creation request.
    const stop = submitBody.statements.findIndex(
      (statement) =>
        ts.isVariableStatement(statement) &&
        statement.declarationList.declarations.some(
          (d) => ts.isIdentifier(d.name) && d.name.text === 'outcome'
        )
    );
    const requestCode = submitBody.statements
      .slice(0, stop + 1)
      .map((s) => s.getText(tree))
      .join('\n');
    const phoneRequirement = declaration('needsLinkedMoMoPhone');
    const sticky = findNodes(tree, (n) => {
      if (!ts.isIfStatement(n)) return false;
      return (
        n.expression.getText(tree) === 'serviceFee > 0' &&
        n.thenStatement.getText(tree).includes('checkout.serviceFeeHint')
      );
    })[0];
    const stickyMemo = (() => {
      let node: ts.Node | undefined = sticky;
      while (
        node &&
        !(
          ts.isCallExpression(node) &&
          node.expression.getText(tree) === 'useMemo'
        )
      ) {
        node = node.parent;
      }
      return node as ts.CallExpression;
    })();

    const compile = (code: string) =>
      ts.transpileModule(code, {
        compilerOptions: {
          target: ts.ScriptTarget.ES2020,
          module: ts.ModuleKind.ESNext,
        },
      }).outputText;
    const code = compile(
      'const payOnDeliveryOnly = ' +
        declaration('payOnDeliveryOnly').getText(tree) +
        '; ' +
        'const cashAtPickupActive = ' +
        declaration('cashAtPickupActive').getText(tree) +
        ';\n' +
        'const cashAtDeliveryActive = ' +
        declaration('cashAtDeliveryActive').getText(tree) +
        ';\n' +
        'return { cashAtPickupActive, cashAtDeliveryActive, deps: ' +
        submitCall.arguments[1].getText(tree) +
        ', needsPhone: ' +
        phoneRequirement.getText(tree) +
        ', submit: async () => {\n' +
        requestCode +
        '\n return outcome;\n} };'
    );
    const hintCode = compile(
      'const lines = [];' + ' ' + sticky.getText(tree) + ' return { lines };'
    );

    // eslint-disable-next-line no-new-func
    const renderScreen = new Function(
      'scope',
      'with (scope) {\n' + code + '\n}'
    ) as (scope: any) => any;
    // eslint-disable-next-line no-new-func
    const renderHint = new Function(
      'scope',
      'with (scope) {\n' + hintCode + '\n}'
    ) as (scope: any) => any;

    function createHarness(
      options: { phone?: boolean; stripe?: boolean } = {}
    ) {
      const created: any[] = [];
      const phone = options.phone !== false;
      const requirePhone = vi.fn();
      const scope: any = {
        item: { id: 'inventory-1' },
        submitting: false,
        canSubmit: true,
        setSnack: vi.fn(),
        toOrderItemVariantId: () => null,
        variantId: null,
        quantity: 1,
        buildRecipientPayload: () => null,
        someoneElseReceiving: false,
        recipient: null,
        fulfillment: 'delivery',
        fulfillmentConfirmed: true,
        isDiaspora: false,
        isDiasporaEarly: false,
        resolvedIsStripeRail: options.stripe === true,
        preflightConfig: {
          checkout_method: options.stripe ? 'STRIPE' : 'MOBILE_MONEY',
          cash_at_delivery_eligible: !options.stripe,
          cash_at_pickup_eligible: true, momo_pay_now_delivery_enabled: true,
        },
        cashOnlyMarket: false,
        cashAtPickupEligible: true,
        cashAtDeliveryEligible: !options.stripe,
        selectedPaymentMethod: 'online' as CheckoutPaymentMethod,
        eatIn: false,
        eatInAvailable: false,
        fulfillmentNeedsAddress: (f: string) => f === 'delivery',
        fulfillmentNeedsWindow: () => false,
        deliveryAddressId: 'address-1',
        deliveryWindow: null,
        instructions: '',
        ageConfirmed: false,
        payTiming: 'pay_at_delivery' as CheckoutTiming,
        inlinePhone: {
          missing: !phone,
          show: !phone,
          phonePayload: phone ? { phone_number: '+237670000000' } : null,
          requirePhone,
          saved: null,
        },
        linkedMoMo: { selectedPhoneId: null, linkedPhone: null },
        discountCode: { appliedCode: null },
        singleBusiness: true,
        businessGroups: [
          [{ variantId: null, inventoryItemId: 'inventory-1', quantity: 1 }],
        ],
        placeSingleOrder: vi.fn(async ({ payload }) => {
          created.push(payload);
          return { type: 'busy' };
        }),
        placeCartOrders: vi.fn(async ({ payloads }) => {
          created.push(...payloads);
          return { type: 'busy' };
        }),
        meUser: { phone_number: phone ? '+237670000000' : null },
        serviceFee: 100,
        t: translator(fr),
        formatCatalogMoney: (n: number) => String(n),
        currency: 'XAF',
      };
      // Scope includes every dependency named by the extracted callbacks.
      for (const list of [submitCall.arguments[1]]) {
        for (const element of (list as ts.ArrayLiteralExpression).elements) {
          let root: ts.Node = element;
          while (ts.isPropertyAccessExpression(root)) root = root.expression;
          if (ts.isIdentifier(root) && !(root.text in scope))
            scope[root.text] = undefined;
        }
      }

      let cached: any;
      const render = (changes: Record<string, unknown> = {}) => {
        Object.assign(scope, changes);
        const cashDelivery =
          scope.fulfillment === 'delivery' &&
          scope.cashAtDeliveryEligible &&
          scope.selectedPaymentMethod === 'cash_at_delivery';
        const cashPickup =
          scope.fulfillment === 'pickup' &&
          scope.selectedPaymentMethod === 'cash_at_pickup';
        const phoneMissing =
          !phone && !cashDelivery && !cashPickup && !options.stripe;
        scope.inlinePhone = {
          ...scope.inlinePhone,
          missing: phoneMissing,
          show: phoneMissing,
        };
        const next = renderScreen(scope);
        // Reproduce React useCallback: keep the old closure unless a dependency changed.
        if (
          !cached ||
          next.deps.length !== cached.deps.length ||
          next.deps.some(
            (d: unknown, i: number) => !Object.is(d, cached.deps[i])
          )
        ) {
          cached = next;
        }
        return {
          current: next,
          submit: cached.submit as () => Promise<unknown>,
        };
      };
      render();
      return { scope, render, created, requirePhone };
    }

    it.each([
      { timing: 'pay_at_delivery' as const, phone: true },
      { timing: 'pay_now' as const, phone: true },
      { timing: 'pay_at_delivery' as const, phone: false },
    ])(
      'submits cash at delivery after switching from $timing (phone: $phone)',
      async ({ timing, phone }) => {
        const h = createHarness({ phone });
        h.render({ payTiming: timing });
        const selected = h.render({
          selectedPaymentMethod: 'cash_at_delivery',
        });
        expect(selected.current.cashAtDeliveryActive).toBe(true);
        expect(selected.current.needsPhone).toBe(false);
        await selected.submit();
        expect(h.created).toHaveLength(1);
        expect(h.created[0]).toEqual(
          expect.objectContaining({
            fulfillment_method: 'delivery',
            payment_timing: 'pay_at_delivery',
            payment_method: 'cash_at_delivery',
          })
        );
        expect(h.created[0]).not.toHaveProperty('phone_number');
        expect(h.created[0]).not.toHaveProperty('mobile_payment_phone_id');
        expect(h.requirePhone).not.toHaveBeenCalled();
      }
    );

    it('submits cash at pickup without a phone number', async () => {
      const h = createHarness({ phone: false });
      const selected = h.render({
        fulfillment: 'pickup',
        payTiming: 'pay_at_pickup',
        selectedPaymentMethod: 'cash_at_pickup',
      });
      expect(selected.current.needsPhone).toBe(false);
      await selected.submit();
      expect(h.created[0]).toEqual(
        expect.objectContaining({
          payment_method: 'cash_at_pickup',
          payment_timing: 'pay_at_pickup',
        })
      );
      expect(h.created[0]).not.toHaveProperty('phone_number');
      expect(h.created[0]).not.toHaveProperty('mobile_payment_phone_id');
    });

    it.each(['pay_now', 'pay_at_delivery'] as const)(
      'submits Mobile Money %s when switching back from cash',
      async (timing) => {
        const h = createHarness();
        h.render({ selectedPaymentMethod: 'cash_at_delivery' });
        h.render({
          payTiming: timing,
          selectedPaymentMethod: 'cash_at_delivery',
        });
        const selected = h.render({ selectedPaymentMethod: 'online' });
        expect(selected.current.needsPhone).toBe(true);
        await selected.submit();
        expect(h.created[0].payment_timing).toBe(timing);
        expect(h.created[0]).not.toHaveProperty('payment_method');
        expect(h.created[0].phone_number).toBe('+237670000000');
      }
    );

    it('hides the secure-payment subtitle for cash and shows it otherwise', () => {
      const h = createHarness();
      for (const [cashPickup, cashDelivery] of [
        [false, false],
        [true, false],
        [false, true],
      ]) {
        const result = renderHint({
          ...h.scope,
          cashAtPickupActive: cashPickup,
          cashAtDeliveryActive: cashDelivery,
        });
        if (cashPickup || cashDelivery) {
          expect(result.lines[0].hint).toBeUndefined();
        } else {
          expect(result.lines[0].hint).toBe('Pour un paiement sécurisé');
        }
      }
      const dependencies = (
        stickyMemo.arguments[1] as ts.ArrayLiteralExpression
      ).elements.map((e) => e.getText(tree));
      expect(dependencies).toContain('cashAtPickupActive');
      expect(dependencies).toContain('cashAtDeliveryActive');
    });

    it('uses one payment method list without the separate timing toggle', () => {
      expect(source).not.toContain('<SegmentedButtons');
      expect(source).toContain('<CashAtDeliveryOptionCard');
      expect(source).toContain(
        'mobileMoneyChoice={resolveMobileMoneyDeliveryChoice({'
      );
      expect(source).toContain('onSelectMobileMoneyTiming={setPayTiming}');
      expect(source).toContain('label={checkoutSubmitLabel({');
    });
  }
);
