import { forwardRef, Module } from '@nestjs/common';
import { ServerService } from './server.service';
import { LowdbModule } from '@/lowdb/lowdb.module';
import { UsersModule } from '@/user/user.module';
import { UserService } from '@/user/user.service';
import { GatewayModule } from '@/event/event.module';

@Module({
  providers: [ServerService, UserService],
  exports: [ServerService],
  imports: [LowdbModule, UsersModule, forwardRef(() => GatewayModule)],
})
export class ServerModule {}
