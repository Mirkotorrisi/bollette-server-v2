import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Request,
  UseInterceptors,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OptionalAuthInterceptor } from 'src/common/optional-auth.interceptor';
import { AuthInterceptor } from 'src/interceptors/auth.interceptor';
import { CreateLeagueDto } from './dto/CreateLeague.dto';
import { LeaguesService } from './leagues.service';

@Controller('leagues')
@ApiTags('LEAGUES')
export class LeaguesController {
  constructor(private leaguesService: LeaguesService) {}

  @Post()
  @UseInterceptors(AuthInterceptor)
  @ApiHeader({ name: 'x-auth-token' })
  @ApiOperation({ summary: 'Create a private league; the creator joins it' })
  create(@Body() dto: CreateLeagueDto, @Request() req: any) {
    return this.leaguesService.create(dto, +req.user.id);
  }

  @Get()
  @UseInterceptors(AuthInterceptor)
  @ApiHeader({ name: 'x-auth-token' })
  @ApiOperation({ summary: 'Leagues the user belongs to, with league balance' })
  mine(@Request() req: any) {
    return this.leaguesService.getMyLeagues(+req.user.id);
  }

  @Get('/code/:code')
  @UseInterceptors(OptionalAuthInterceptor)
  @ApiOperation({ summary: 'Preview a league from its invite code (join page)' })
  preview(@Param('code') code: string, @Request() req: any) {
    return this.leaguesService.previewByCode(
      code,
      req.user ? +req.user.id : undefined,
    );
  }

  @Post('/join/:code')
  @UseInterceptors(AuthInterceptor)
  @ApiHeader({ name: 'x-auth-token' })
  @ApiOperation({ summary: 'Join a league through its invite code' })
  join(@Param('code') code: string, @Request() req: any) {
    return this.leaguesService.join(code, +req.user.id);
  }

  @Get('/:id')
  @UseInterceptors(AuthInterceptor)
  @ApiHeader({ name: 'x-auth-token' })
  @ApiOperation({
    summary:
      'League detail: ranking by balance and ticket feed (other members tickets hidden until kick-off)',
  })
  detail(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.leaguesService.getLeagueDetail(id, +req.user.id);
  }
}
