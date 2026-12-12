import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Ticket } from 'src/entities/ticket.entity';
import { User } from 'src/entities/user.entity';
import { StatsModule } from 'src/stats/stats.module';
import { RankingController } from './ranking.controller';
import { RankingService } from './ranking.service';

@Module({
  imports: [TypeOrmModule.forFeature([User, Ticket]), StatsModule],
  controllers: [RankingController],
  providers: [RankingService],
})
export class RankingModule {}
