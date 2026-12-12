import { Module } from '@nestjs/common';
import { RedisModule } from 'src/redis/redis.module';
import { AuthInterceptor } from 'src/interceptors/auth.interceptor';
import { StatsModule } from 'src/stats/stats.module';
import { ProfileController } from './profile.controller';

@Module({
  imports: [StatsModule, RedisModule],
  controllers: [ProfileController],
  providers: [AuthInterceptor],
})
export class ProfileModule {}
