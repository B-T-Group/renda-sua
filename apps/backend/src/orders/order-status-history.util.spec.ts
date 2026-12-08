import {
  CREATE_STATUS_HISTORY_MUTATION,
  insertOrderStatusHistory,
  normalizeChangedByType,
  statusHistoryUserId,
  statusHistoryVariables,
  toClientSafeStatusHistoryRow,
  withClientSafeStatusHistory,
} from './order-status-history.util';

describe('order-status-history.util', () => {
  const validUserId = '11111111-1111-4111-8111-111111111111';

  describe('statusHistoryUserId', () => {
    it('keeps a canonical user UUID', () => {
      expect(statusHistoryUserId(` ${validUserId} `)).toBe(validUserId);
    });

    it('drops the system sentinel and other non-UUIDs', () => {
      expect(statusHistoryUserId('system')).toBeNull();
      expect(statusHistoryUserId('client')).toBeNull();
      expect(statusHistoryUserId('')).toBeNull();
      expect(statusHistoryUserId(null)).toBeNull();
      expect(statusHistoryUserId(undefined)).toBeNull();
    });
  });

  describe('normalizeChangedByType', () => {
    it('keeps the four check-constraint values', () => {
      expect(normalizeChangedByType('client')).toBe('client');
      expect(normalizeChangedByType('business')).toBe('business');
      expect(normalizeChangedByType('agent')).toBe('agent');
      expect(normalizeChangedByType('system')).toBe('system');
    });

    it('maps the client-confirm "user" sentinel to client', () => {
      expect(normalizeChangedByType('user')).toBe('client');
      expect(normalizeChangedByType('USER')).toBe('client');
    });

    it('maps admin and delegate aliases and unknown values to allowed types', () => {
      expect(normalizeChangedByType('admin')).toBe('system');
      expect(normalizeChangedByType('delegate')).toBe('business');
      expect(normalizeChangedByType('')).toBe('system');
      expect(normalizeChangedByType(null)).toBe('system');
    });
  });

  describe('statusHistoryVariables', () => {
    it('sends null instead of "system" for changed_by_user_id', () => {
      expect(
        statusHistoryVariables({
          orderId: validUserId,
          status: 'ready_for_pickup',
          notes: 'Auto-marked ready after prep timer',
          changedByType: 'system',
          changedByUserId: 'system',
        })
      ).toEqual({
        orderId: validUserId,
        status: 'ready_for_pickup',
        notes: 'Auto-marked ready after prep timer',
        changedByType: 'system',
        changedByUserId: null,
      });
    });

    it('does not send "user" as changed_by_type', () => {
      expect(
        statusHistoryVariables({
          orderId: validUserId,
          status: 'awaiting_client_confirmation',
          notes: 'Agent marked delivered',
          changedByType: 'user',
          changedByUserId: validUserId,
        }).changedByType
      ).toBe('client');
    });
  });

  describe('insertOrderStatusHistory', () => {
    it('uses a nullable uuid variable so system rows omit a user id', async () => {
      const executeMutation = jest.fn().mockResolvedValue({ affected_rows: 1 });

      await insertOrderStatusHistory(
        { executeMutation },
        {
          orderId: validUserId,
          status: 'ready_for_pickup',
          notes: 'Auto-marked ready after prep timer',
          changedByType: 'system',
          changedByUserId: 'system',
        }
      );

      expect(CREATE_STATUS_HISTORY_MUTATION).toContain('$changedByUserId: uuid');
      expect(CREATE_STATUS_HISTORY_MUTATION).not.toContain(
        '$changedByUserId: uuid!'
      );
      expect(executeMutation).toHaveBeenCalledWith(
        CREATE_STATUS_HISTORY_MUTATION,
        expect.objectContaining({
          changedByType: 'system',
          changedByUserId: null,
        })
      );
    });
  });

  describe('buyer-safe status history', () => {
    const buyerId = '22222222-2222-4222-8222-222222222222';
    const staffRow = {
      id: 'h1',
      order_id: 'o1',
      status: 'cancelled',
      previous_status: 'confirmed',
      notes: 'QA ready-reminder teardown',
      changed_by_type: 'business',
      changed_by_user_id: validUserId,
      created_at: '2026-12-08T10:00:00Z',
      changed_by_user: {
        id: validUserId,
        first_name: 'Samuel',
        last_name: 'Besong',
        email: 'staff@example.com',
        business: { user: { email: 'staff@example.com' } },
      },
      location_lat: 1.23,
    };

    it('drops staff notes, names, emails, user ids and extra fields', () => {
      const safe = toClientSafeStatusHistoryRow(staffRow, buyerId);
      expect(safe).toEqual({
        id: 'h1',
        order_id: 'o1',
        status: 'cancelled',
        previous_status: 'confirmed',
        notes: null,
        changed_by_type: 'business',
        created_at: '2026-12-08T10:00:00Z',
      });
      const json = JSON.stringify(safe);
      expect(json).not.toContain('Samuel');
      expect(json).not.toContain('staff@example.com');
      expect(json).not.toContain('QA ready-reminder');
    });

    it("keeps the buyer's own note but never their identity", () => {
      const own = {
        ...staffRow,
        changed_by_type: 'client',
        changed_by_user_id: buyerId,
        notes: 'Changed my mind',
      };
      const safe = toClientSafeStatusHistoryRow(own, buyerId);
      expect(safe.notes).toBe('Changed my mind');
      expect(safe).not.toHaveProperty('changed_by_user');
      expect(safe).not.toHaveProperty('changed_by_user_id');
    });

    it('does not keep a note labelled client when another user wrote it', () => {
      const safe = toClientSafeStatusHistoryRow(
        { ...staffRow, changed_by_type: 'client', notes: 'internal' },
        buyerId
      );
      expect(safe.notes).toBeNull();
    });

    it('sanitises every row and leaves orders without history untouched', () => {
      const order = { id: 'o1', order_status_history: [staffRow, staffRow] };
      const safe = withClientSafeStatusHistory(order, buyerId);
      expect(safe.order_status_history).toHaveLength(2);
      expect(JSON.stringify(safe)).not.toContain('Samuel');
      expect(order.order_status_history[0].notes).toBe(
        'QA ready-reminder teardown'
      );
      const bare = { id: 'o2' };
      expect(withClientSafeStatusHistory(bare, buyerId)).toBe(bare);
    });
  });
});
