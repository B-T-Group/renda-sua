import { BoostMerchantNotifyService } from './boost-merchant-notify.service';

const BOOST = 'b0000000-0000-4000-8000-000000000001';
const BIZ = 'b0000000-0000-4000-8000-000000000002';
const OWNER = 'owner-1';
const SUPER = 'super-1';

describe('BoostMerchantNotifyService', () => {
  const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn() };
  const notifications = { sendBoostMerchantPush: jest.fn() };
  const deepLinks = {
    custom: jest.fn((app: string, web: string) => ({ app: 'rendasua://' + app, universal: '', path: web })),
  };
  const config = { get: jest.fn() };
  let service: BoostMerchantNotifyService;

  const row = (over: Record<string, unknown> = {}) => ({
    business_boosts_by_pk: {
      id: BOOST,
      business_id: BIZ,
      created_by_user_id: OWNER,
      business: { user_id: OWNER, user: { preferred_language: 'en' } },
      ...over,
    },
  });

  beforeEach(() => {
    jest.clearAllMocks();
    config.get.mockImplementation((key: string) => (key === 'push' ? { enabled: true } : undefined));
    hasura.executeMutation.mockResolvedValue({ insert_user_messages_one: { id: 'msg-1' } });
    notifications.sendBoostMerchantPush.mockResolvedValue(undefined);
    service = new BoostMerchantNotifyService(hasura as never, notifications as never, deepLinks as never, config as never);
  });

  describe('approved', () => {
    it('writes one in-app row and pushes the English approved copy with the boost deep link', async () => {
      hasura.executeQuery.mockResolvedValue(row());
      await service.notifyApproved(BOOST);

      const obj = hasura.executeMutation.mock.calls[0][1].object;
      expect(obj).toMatchObject({
        user_id: OWNER,
        entity_type: 'business',
        entity_id: BIZ,
        message_type: 'SYSTEM',
        notice_idempotency_key: 'boost.approved:' + BOOST,
      });
      expect(obj.message).toContain('Your boost is approved');
      expect(obj.message_payload).toMatchObject({
        boostId: BOOST,
        url: '/business/boosts/' + BOOST,
        path: '/business/boosts/' + BOOST,
        appUrl: 'rendasua://business/boosts/' + BOOST,
        type: 'boost_approved',
        event: 'boost.approved',
        persona: 'business',
        screen: 'BusinessBoostDetail',
      });
      expect(notifications.sendBoostMerchantPush).toHaveBeenCalledWith({
        userId: OWNER,
        title: 'Your boost is approved',
        body: expect.stringContaining('Tap to view your boost.'),
        data: expect.objectContaining({ boostId: BOOST, url: '/business/boosts/' + BOOST }),
      });
    });

    it('uses French copy for a French-speaking owner', async () => {
      hasura.executeQuery.mockResolvedValue(row({ business: { user_id: OWNER, user: { preferred_language: 'fr-CM' } } }));
      await service.notifyApproved(BOOST);
      expect(notifications.sendBoostMerchantPush).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Votre boost est approuvé' })
      );
    });

    it('does not push again when the in-app row already exists (repeat sync / resume)', async () => {
      hasura.executeQuery.mockResolvedValue(row());
      hasura.executeMutation.mockResolvedValue({ insert_user_messages_one: null });
      await service.notifyApproved(BOOST);
      expect(notifications.sendBoostMerchantPush).not.toHaveBeenCalled();
    });

    it('still writes the in-app row when push is disabled', async () => {
      config.get.mockReturnValue({ enabled: false });
      hasura.executeQuery.mockResolvedValue(row());
      await service.notifyApproved(BOOST);
      expect(hasura.executeMutation).toHaveBeenCalledTimes(1);
      expect(notifications.sendBoostMerchantPush).not.toHaveBeenCalled();
    });

    it('never throws when the lookup or the push fails', async () => {
      hasura.executeQuery.mockRejectedValue(new Error('hasura down'));
      await expect(service.notifyApproved(BOOST)).resolves.toBeUndefined();
      hasura.executeQuery.mockResolvedValue(row());
      notifications.sendBoostMerchantPush.mockRejectedValue(new Error('expo down'));
      await expect(service.notifyApproved(BOOST)).resolves.toBeUndefined();
    });

    it('skips a boost whose business has no owner', async () => {
      hasura.executeQuery.mockResolvedValue(row({ business: null }));
      await service.notifyApproved(BOOST);
      expect(hasura.executeMutation).not.toHaveBeenCalled();
    });

    it('skips a missing boost without writing a notice', async () => {
      hasura.executeQuery.mockResolvedValue({ business_boosts_by_pk: null });
      await service.notifyApproved(BOOST);
      expect(hasura.executeMutation).not.toHaveBeenCalled();
      expect(notifications.sendBoostMerchantPush).not.toHaveBeenCalled();
    });
  });

  describe('gifted by a superuser', () => {
    it('notifies the business with the English gift copy and boost deep link', async () => {
      hasura.executeQuery.mockResolvedValue(row({ created_by_user_id: SUPER }));
      await service.notifyGiftedIfCreatedBySuperuser(BOOST);
      const obj = hasura.executeMutation.mock.calls[0][1].object;
      expect(obj.notice_idempotency_key).toBe('boost.gifted:' + BOOST);
      expect(obj.message).toBe(
        'Rendasua gifted you a promotion. Rendasua is promoting your business on social media as a gift. Tap to view your boost.'
      );
      expect(notifications.sendBoostMerchantPush).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: OWNER,
          title: 'Rendasua gifted you a promotion',
          data: expect.objectContaining({ boostId: BOOST, type: 'boost_gifted', url: '/business/boosts/' + BOOST }),
        })
      );
    });

    it('uses natural French gift copy', async () => {
      hasura.executeQuery.mockResolvedValue(
        row({ created_by_user_id: SUPER, business: { user_id: OWNER, user: { preferred_language: 'fr' } } })
      );
      await service.notifyGiftedIfCreatedBySuperuser(BOOST);
      expect(notifications.sendBoostMerchantPush).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Rendasua vous offre une promotion',
          body: 'Rendasua fait la promotion de votre entreprise sur les réseaux sociaux, en cadeau. Touchez pour voir votre boost.',
        })
      );
    });

    it('does nothing when the business created its own boost', async () => {
      hasura.executeQuery.mockResolvedValue(row({ created_by_user_id: OWNER }));
      await service.notifyGiftedIfCreatedBySuperuser(BOOST);
      expect(hasura.executeMutation).not.toHaveBeenCalled();
      expect(notifications.sendBoostMerchantPush).not.toHaveBeenCalled();
    });

    it('does nothing when the creator is unknown', async () => {
      hasura.executeQuery.mockResolvedValue(row({ created_by_user_id: null }));
      await service.notifyGiftedIfCreatedBySuperuser(BOOST);
      expect(hasura.executeMutation).not.toHaveBeenCalled();
    });

    it('sends the gift only once when payment is replayed', async () => {
      hasura.executeQuery.mockResolvedValue(row({ created_by_user_id: SUPER }));
      hasura.executeMutation.mockResolvedValue({ insert_user_messages_one: null });
      await service.notifyGiftedIfCreatedBySuperuser(BOOST);
      expect(notifications.sendBoostMerchantPush).not.toHaveBeenCalled();
    });

    it('never throws when the insert fails', async () => {
      hasura.executeQuery.mockResolvedValue(row({ created_by_user_id: SUPER }));
      hasura.executeMutation.mockRejectedValue(new Error('db error'));
      await expect(service.notifyGiftedIfCreatedBySuperuser(BOOST)).resolves.toBeUndefined();
    });
  });
});
