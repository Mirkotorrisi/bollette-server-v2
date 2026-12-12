import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OptionalAuthInterceptor } from 'src/common/optional-auth.interceptor';
import { League, LeagueMember } from 'src/entities/league.entity';
import { AuthInterceptor } from 'src/interceptors/auth.interceptor';
import { RedisModule } from 'src/redis/redis.module';
import { StatsModule } from 'src/stats/stats.module';
import { LeaguesController } from './leagues.controller';
import { LeaguesService } from './leagues.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([League, LeagueMember]),
    RedisModule,
    StatsModule,
  ],
  controllers: [LeaguesController],
  providers: [LeaguesService, AuthInterceptor, OptionalAuthInterceptor],
  exports: [LeaguesService],
})
export class LeaguesModule {}
