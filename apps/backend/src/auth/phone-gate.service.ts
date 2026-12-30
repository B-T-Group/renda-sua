import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';

export type PhoneGateTrigger = 'order' | 'listing' | 'delivery';

const GQL_USER_PHONE_STATUS = `
  query PhoneGateUserStatus($id: uuid!) {
    users_by_pk(id: $id) {
      id
      phone_number
      phone_number_verified
    }
  }
`;

@Injectable()
export class PhoneGateService {
  constructor(private readonly hasura: HasuraSystemService) {}

  async assertVerifiedPhone(
    userId: string | undefined | null,
    trigger: PhoneGateTrigger
  ): Promise<void> {
    if (!userId) return;
    const res = await this.hasura.executeQuery<{
      users_by_pk: {
        id: string;
        phone_number: string | null;
        phone_number_verified: boolean | null;
      } | null;
    }>(GQL_USER_PHONE_STATUS, { id: userId });

    const user = res.users_by_pk;
    if (!user) return;

    const hasPhone = Boolean(user.phone_number && user.phone_number.trim());
    const isVerified = user.phone_number_verified === true;
    if (!hasPhone || !isVerified) {
      throw new HttpException(
        {
          success: false,
          code: 'PHONE_VERIFICATION_REQUIRED',
          trigger,
          error:
            'Please add and verify your phone number before continuing.',
        },
        HttpStatus.FORBIDDEN
      );
    }
  }
}
