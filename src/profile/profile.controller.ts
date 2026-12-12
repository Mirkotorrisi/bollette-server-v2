import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Request,
  UseInterceptors,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthInterceptor } from 'src/interceptors/auth.interceptor';
import { StatsService } from 'src/stats/stats.service';

@Controller('profile')
@ApiTags('PROFILE')
export class ProfileController {
  constructor(private statsService: StatsService) {}

  @Get('/me')
  @UseInterceptors(AuthInterceptor)
  @ApiHeader({ name: 'x-auth-token' })
  @ApiOperation({ summary: 'Needs auth, returns own stats and badges' })
  async getMyStats(@Request() req: any) {
    const userId = +req.user?.id;
    const stats = await this.statsService.getUserStats(userId);
    const badges = await this.statsService.getBadges(userId, stats);
    return { stats, badges };
  }

  @Get('/ticket/:ticket_id')
  @ApiOperation({
    summary: 'Public: a single ticket with its bets (share link), no auth needed',
  })
  getPublicTicket(@Param('ticket_id', ParseIntPipe) ticketId: number) {
    return this.statsService.getPublicTicket(ticketId);
  }

  @Get('/:username')
  @ApiOperation({
    summary:
      'Public tipster profile: stats, badges and last settled tickets, no auth needed',
  })
  getPublicProfile(@Param('username') username: string) {
    return this.statsService.getPublicProfile(username);
  }
}
