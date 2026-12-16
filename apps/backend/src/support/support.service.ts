import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';

export type SupportTicketType = 'dispute' | 'complaint' | 'question';
export type SupportTicketStatus = 'open' | 'in_review' | 'resolved';

export interface CreateTicketDto {
  orderId?: string;
  rentalBookingId?: string;
  type: SupportTicketType;
  subject: string;
  description?: string;
}

export interface SupportTicket {
  id: string;
  order_id: string | null;
  rental_booking_id?: string | null;
  user_id: string;
  type: string;
  status: string;
  subject: string;
  description: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
  order?: { order_number: string } | null;
  rental_booking?: { booking_number: string } | null;
}

@Injectable()
export class SupportService {
  constructor(private readonly hasuraSystemService: HasuraSystemService) {}

  async createTicket(
    userId: string,
    dto: CreateTicketDto
  ): Promise<SupportTicket> {
    await this.assertUserExists(userId);
    const link = await this.resolveTicketLink(userId, dto);
    const mutation = `
      mutation InsertSupportTicket($object: support_tickets_insert_input!) {
        insert_support_tickets_one(object: $object) {
          id
          order_id
          rental_booking_id
          user_id
          type
          status
          subject
          description
          created_at
          updated_at
          resolved_at
          resolved_by
        }
      }
    `;
    const result = await this.hasuraSystemService.executeMutation(mutation, {
      object: {
        order_id: link.orderId,
        rental_booking_id: link.rentalBookingId,
        user_id: userId,
        type: dto.type,
        subject: dto.subject,
        description: dto.description ?? null,
      },
    });
    const ticket = result?.insert_support_tickets_one;
    if (!ticket) {
      throw new HttpException(
        'Failed to create ticket',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
    return ticket as SupportTicket;
  }

  async getMyTickets(userId: string): Promise<SupportTicket[]> {
    const exists = await this.userExists(userId);
    if (!exists) return [];

    const query = `
      query GetSupportTickets($userId: uuid!) {
        support_tickets(
          where: { user_id: { _eq: $userId } }
          order_by: { created_at: desc }
        ) {
          id
          order_id
          rental_booking_id
          user_id
          type
          status
          subject
          description
          created_at
          updated_at
          resolved_at
          resolved_by
          order { order_number }
          rental_booking { booking_number }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      userId,
    });
    return (result?.support_tickets ?? []) as SupportTicket[];
  }

  async getTicketById(
    ticketId: string,
    userId: string
  ): Promise<SupportTicket | null> {
    const tickets = await this.getMyTickets(userId);
    return tickets.find((t) => t.id === ticketId) ?? null;
  }

  async updateTicketStatus(
    ticketId: string,
    status: SupportTicketStatus,
    resolvedByUserId?: string
  ): Promise<SupportTicket> {
    const set: Record<string, unknown> = {
      status,
      updated_at: new Date().toISOString(),
    };
    if (status === 'resolved') {
      set.resolved_at = new Date().toISOString();
      if (resolvedByUserId && (await this.userExists(resolvedByUserId))) {
        set.resolved_by = resolvedByUserId;
      }
    }

    const mutation = `
      mutation UpdateSupportTicket($id: uuid!, $set: support_tickets_set_input!) {
        update_support_tickets_by_pk(pk_columns: { id: $id }, _set: $set) {
          id
          order_id
          rental_booking_id
          user_id
          type
          status
          subject
          description
          created_at
          updated_at
          resolved_at
          resolved_by
        }
      }
    `;
    const result = await this.hasuraSystemService.executeMutation(mutation, {
      id: ticketId,
      set,
    });
    const ticket = result?.update_support_tickets_by_pk;
    if (!ticket) {
      throw new HttpException(
        'Ticket not found or update failed',
        HttpStatus.NOT_FOUND
      );
    }
    return ticket as SupportTicket;
  }

  private async resolveTicketLink(
    userId: string,
    dto: CreateTicketDto
  ): Promise<{ orderId: string | null; rentalBookingId: string | null }> {
    const orderId = dto.orderId?.trim() || null;
    const rentalBookingId = dto.rentalBookingId?.trim() || null;
    if (orderId && rentalBookingId) {
      throw new HttpException(
        'Provide either orderId or rentalBookingId',
        HttpStatus.BAD_REQUEST
      );
    }
    if (!orderId && !rentalBookingId) {
      throw new HttpException(
        'orderId or rentalBookingId is required',
        HttpStatus.BAD_REQUEST
      );
    }
    if (orderId) {
      await this.assertOrderExists(orderId);
      return { orderId, rentalBookingId: null };
    }
    await this.assertRentalBookingAccess(userId, rentalBookingId!);
    return { orderId: null, rentalBookingId };
  }

  private async assertOrderExists(orderId: string): Promise<void> {
    const result = await this.hasuraSystemService.executeQuery<{
      orders_by_pk: { id: string } | null;
    }>(`query OrderExists($id: uuid!) { orders_by_pk(id: $id) { id } }`, {
      id: orderId,
    });
    if (!result.orders_by_pk) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
  }

  private async assertRentalBookingAccess(
    userId: string,
    bookingId: string
  ): Promise<void> {
    const result = await this.hasuraSystemService.executeQuery<{
      rental_bookings_by_pk: {
        id: string;
        client?: { user_id: string } | null;
        business?: { user_id: string } | null;
      } | null;
    }>(
      `query RentalBookingAccess($id: uuid!) {
        rental_bookings_by_pk(id: $id) {
          id
          client { user_id }
          business { user_id }
        }
      }`,
      { id: bookingId }
    );
    const row = result.rental_bookings_by_pk;
    if (!row) {
      throw new HttpException('Rental booking not found', HttpStatus.NOT_FOUND);
    }
    const allowed =
      row.client?.user_id === userId || row.business?.user_id === userId;
    if (!allowed) {
      throw new HttpException('Forbidden', HttpStatus.FORBIDDEN);
    }
  }

  private async assertUserExists(userId: string): Promise<void> {
    if (!(await this.userExists(userId))) {
      throw new HttpException('User not found', HttpStatus.NOT_FOUND);
    }
  }

  private async userExists(userId: string): Promise<boolean> {
    const result = await this.hasuraSystemService.executeQuery<{
      users_by_pk: { id: string } | null;
    }>(`query UserExists($id: uuid!) { users_by_pk(id: $id) { id } }`, {
      id: userId,
    });
    return !!result.users_by_pk;
  }
}
