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
import { CreateSurvivorDto } from './dto/CreateSurvivor.dto';
import { SurvivorService } from './survivor.service';

@Controller('survivor')
@ApiTags('SURVIVOR')
export class SurvivorController {
  constructor(private survivorService: SurvivorService) {}

  @Post()
  @UseInterceptors(AuthInterceptor)
  @ApiHeader({ name: 'x-auth-token' })
  @ApiOperation({ summary: 'Create a survivor tournament with its rounds; the creator joins it' })
  create(@Body() dto: CreateSurvivorDto, @Request() req: any) {
    return this.survivorService.create(dto, +req.user.id);
  }

  @Get()
  @UseInterceptors(OptionalAuthInterceptor)
  @ApiOperation({ summary: 'List tournaments (open, running, recently finished)' })
  list(@Request() req: any) {
    return this.survivorService.list(req.user ? +req.user.id : undefined);
  }

  @Get('/mine')
  @UseInterceptors(AuthInterceptor)
  @ApiHeader({ name: 'x-auth-token' })
  @ApiOperation({ summary: 'Tournaments the user is registered in' })
  mine(@Request() req: any) {
    return this.survivorService.list(+req.user.id, true);
  }

  @Post('/:id/join')
  @UseInterceptors(AuthInterceptor)
  @ApiHeader({ name: 'x-auth-token' })
  @ApiOperation({ summary: 'Register to a tournament (until round 1 starts)' })
  join(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.survivorService.join(id, +req.user.id);
  }

  @Get('/:id')
  @UseInterceptors(OptionalAuthInterceptor)
  @ApiOperation({
    summary:
      'Tournament detail: rounds, participants and picks (other players picks hidden until kick-off)',
  })
  detail(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.survivorService.getDetail(id, req.user ? +req.user.id : undefined);
  }
}
