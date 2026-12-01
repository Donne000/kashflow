import { Module } from '@nestjs/common';
import { PaymentsService } from '../payments/payments.service';
import { WebhooksController } from '../payments/webhooks.controller';
import { BeneficiariesController } from './beneficiaries.controller';
import { ExtrasController } from './extras.controller';
import { PaymentRequestsController, PayPageController, WithdrawalsController } from './merchant.controller';
import { TransfersController } from './transfers.controller';
import { WalletController } from './wallet.controller';

@Module({
  controllers: [
    BeneficiariesController,
    TransfersController,
    WalletController,
    WebhooksController,
    PaymentRequestsController,
    PayPageController,
    WithdrawalsController,
    ExtrasController,
  ],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class MoneyModule {}
