import {
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { isActivePersona } from '../users/persona.util';
import { AgentCashLedgerService } from './agent-cash-ledger.service';

@ApiTags('agents-cash-ledger')
@Controller('agents/me/cash-ledger')
@ApiBearerAuth()
export class CashAtDeliveryAgentController {
  constructor(
    private readonly hasuraUserService: HasuraUserService,
    private readonly ledgerService: AgentCashLedgerService
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Get current internal agent Cash at Delivery owed balances and ledger entries',
  })
  async getMyCashLedger(
    @Query('currency') currency?: string,
    @Query('limit') limit?: string
  ) {
    const user = await this.hasuraUserService.getUser();
    if (!isActivePersona(user, 'agent') || !user.agent) {
      throw new HttpException(
        'Only agent users can view their cash ledger',
        HttpStatus.FORBIDDEN
      );
    }
    const agentId = user.agent.id;
    const isInternal = user.agent.is_internal === true;
    const [balances, entries] = await Promise.all([
      this.ledgerService.getAgentBalances(agentId),
      this.ledgerService.getAgentLedger({
        agentId,
        currency: currency || undefined,
        limit: limit ? Number(limit) : 50,
      }),
    ]);
    return {
      success: true,
      is_internal: isInternal,
      balances,
      entries,
    };
  }
}
