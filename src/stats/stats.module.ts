import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Ticket } from 'src/entities/ticket.entity';
import { UserBadge } from 'src/entities/user-badge.entity';
import { User } from 'src/entities/user.entity';
import { StatsService } from './stats.service';

@Module({
  imports: [TypeOrmModule.forFeature([Ticket, User, UserBadge])],
  providers: [StatsService],
  exports: [StatsService],
})
export class StatsModule {}
