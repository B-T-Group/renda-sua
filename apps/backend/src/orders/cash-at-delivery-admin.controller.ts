import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { AgentCashLedgerService } from './agent-cash-ledger.service';

class RecordCashRemittanceDto {
  agent_id!: string;
  currency!: string;
  amount!: number;
  reference?: string;
  notes?: string;
  idempotency_key?: string;
}

@ApiTags('admin-cash-delivery')
@Controller('admin/cash-delivery')
@UseGuards(AdminAuthGuard)
@ApiBearerAuth()
export class CashAtDeliveryAdminController {
  constructor(
    private readonly ledgerService: AgentCashLedgerService,
    private readonly hasuraUserService: HasuraUserService
  ) {}

  @Get('balances')
  @ApiOperation({ summary: 'List internal agent Cash at Delivery owed balances' })
  async listBalances(
    @Query('currency') currency?: string,
    @Query('onlyNonZero') onlyNonZero?: string
  ) {
    const balances = await this.ledgerService.listAllAgentBalances({
      currency: currency || undefined,
      onlyNonZero: onlyNonZero === 'true',
    });
    return { success: true, balances };
  }

  @Get('agents/:agentId/ledger')
  @ApiOperation({ summary: 'View an agent Cash at Delivery balance and ledger history' })
  async getAgentLedger(
    @Param('agentId') agentId: string,
    @Query('currency') currency?: string,
    @Query('limit') limit?: string
  ) {
    const [balances, entries] = await Promise.all([
      this.ledgerService.getAgentBalances(agentId),
      this.ledgerService.getAgentLedger({
        agentId,
        currency: currency || undefined,
        limit: limit ? Number(limit) : 50,
      }),
    ]);
    return { success: true, balances, entries };
  }

  @Post('remittances')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Record an off-platform cash remittance received from an internal agent (partial allowed)',
  })
  async recordRemittance(@Body() dto: RecordCashRemittanceDto) {
    const admin = await this.hasuraUserService.getUser();
    const result = await this.ledgerService.recordRemittanceReceived({
      agentId: dto.agent_id,
      currency: dto.currency,
      amount: dto.amount,
      reference: dto.reference,
      notes: dto.notes,
      recordedByUserId: admin.id,
      idempotencyKey: dto.idempotency_key,
    });
    return { success: true, ...result };
  }

  @Post('reimbursements')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Record an off-platform refusal reimbursement paid to an internal agent',
  })
  async recordReimbursement(@Body() dto: RecordCashRemittanceDto) {
    const admin = await this.hasuraUserService.getUser();
    const result = await this.ledgerService.recordReimbursementPaid({
      agentId: dto.agent_id,
      currency: dto.currency,
      amount: dto.amount,
      reference: dto.reference,
      notes: dto.notes,
      recordedByUserId: admin.id,
      idempotencyKey: dto.idempotency_key,
    });
    return { success: true, ...result };
  }
}
