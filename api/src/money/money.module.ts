import { Module } from '@nestjs/common';
import { PaymentsService } from '../payments/payments.service';
import { WebhooksController } from '../payments/webhooks.controller';
import { BeneficiariesController } from './beneficiaries.controller';
import { TransfersController } from './transfers.controller';
import { WalletController } from './wallet.controller';

@Module({
  controllers: [BeneficiariesController, TransfersController, WalletController, WebhooksController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class MoneyModule {}
