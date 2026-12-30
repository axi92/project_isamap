import { forwardRef, Module } from '@nestjs/common';
import { EventGateway } from './event.gateway';
import { ServerModule } from '@/server/server.module';

@Module({
  imports: [forwardRef(() => ServerModule)],
  providers: [EventGateway],
  exports: [EventGateway],
})
export class GatewayModule {}
