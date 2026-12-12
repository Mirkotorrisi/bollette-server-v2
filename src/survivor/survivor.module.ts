import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OptionalAuthInterceptor } from 'src/common/optional-auth.interceptor';
import {
  SurvivorParticipant,
  SurvivorRound,
  SurvivorTournament,
} from 'src/entities/survivor.entity';
import { AuthInterceptor } from 'src/interceptors/auth.interceptor';
import { RedisModule } from 'src/redis/redis.module';
import { StatsModule } from 'src/stats/stats.module';
import { SurvivorController } from './survivor.controller';
import { SurvivorService } from './survivor.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([SurvivorTournament, SurvivorRound, SurvivorParticipant]),
    RedisModule,
    StatsModule,
  ],
  controllers: [SurvivorController],
  providers: [SurvivorService, AuthInterceptor, OptionalAuthInterceptor],
  exports: [SurvivorService],
})
export class SurvivorModule {}
