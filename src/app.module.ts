import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Bet } from 'src/entities/bet.entity';
import { BetsModule } from './bets/bets.module';
import { ChampionshipModule } from './championship/championship.module';
import { Ticket } from './entities/ticket.entity';
import { User } from './entities/user.entity';
import { League, LeagueMember } from './entities/league.entity';
import {
  SurvivorParticipant,
  SurvivorRound,
  SurvivorTournament,
} from './entities/survivor.entity';
import { UserBadge } from './entities/user-badge.entity';
import { LeaguesModule } from './leagues/leagues.module';
import { ProfileModule } from './profile/profile.module';
import { StatsModule } from './stats/stats.module';
import { SurvivorModule } from './survivor/survivor.module';
import { WalletModule } from './wallet/wallet.module';
import { PokerModule } from './poker/poker.module';
import { RankingModule } from './ranking/ranking.module';
import { RedisModule } from './redis/redis.module';
import { SlotModule } from './slot/slot.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    UsersModule,
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    ConfigModule.forRoot(),
    TypeOrmModule.forRoot({
      type: 'mysql',
      url: process.env.DATABASE_URL,
      password: process.env.MYSQL_PASSWORD,
      // mysql2 >= 3.x rifiuta per default il recupero della chiave RSA (caching_sha2_password) senza TLS;
      // manteniamo il comportamento precedente. Meglio ancora: abilitare TLS sulla connessione al DB.
      extra: { allowPublicKeyRetrieval: true },
      entities: [
        User,
        Ticket,
        Bet,
        League,
        LeagueMember,
        SurvivorTournament,
        SurvivorRound,
        SurvivorParticipant,
        UserBadge,
      ],
    }),
    RedisModule,
    BetsModule,
    ChampionshipModule,
    RankingModule,
    SlotModule,
    PokerModule,
    WalletModule,
    StatsModule,
    ProfileModule,
    LeaguesModule,
    SurvivorModule,
  ],
})
export class AppModule {}
