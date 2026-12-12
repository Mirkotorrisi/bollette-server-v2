import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  LeaderboardMetric,
  LeaderboardPeriod,
  StatsService,
} from 'src/stats/stats.service';
import { LEADERBOARD_MIN_TICKETS } from 'src/common/bet-mode';
import { RankingService } from './ranking.service';

@Controller('ranking')
@ApiTags('RANKING')
export class RankingController {
  constructor(
    private rankingService: RankingService,
    private statsService: StatsService,
  ) {}
  @Get()
  @ApiOperation({
    summary: 'Returns a list of all the users ordered by account balance',
  })
  getRanking() {
    return this.rankingService.getRanking();
  }

  @Get('/maxwins')
  @ApiOperation({
    summary: 'Returns a list of all the users ordered by bigger win ever had',
  })
  getBestMultiplier() {
    return this.rankingService.getBestMultiplier();
  }

  @Get('/leaderboard')
  @ApiOperation({
    summary:
      'Global leaderboard on settled tickets, sortable by net profit or yield, filtered by period, with a minimum number of settled tickets',
  })
  @ApiQuery({ name: 'metric', enum: ['profit', 'yield'], required: false })
  @ApiQuery({ name: 'period', enum: ['weekly', 'monthly', 'all'], required: false })
  @ApiQuery({ name: 'minTickets', required: false })
  getLeaderboard(
    @Query('metric') metric: LeaderboardMetric = 'profit',
    @Query('period') period: LeaderboardPeriod = 'all',
    @Query('minTickets') minTickets?: string,
  ) {
    const min = Number(minTickets);
    return this.statsService.getLeaderboard({
      metric: metric === 'yield' ? 'yield' : 'profit',
      period: ['weekly', 'monthly'].includes(period) ? period : 'all',
      minTickets: Number.isFinite(min) && min > 0 ? min : LEADERBOARD_MIN_TICKETS,
    });
  }
}
