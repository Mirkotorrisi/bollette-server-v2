import { ApiProperty } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { LeagueResetRule, leagueResetRules } from 'src/entities/league.entity';

export class CreateLeagueDto {
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  @ApiProperty({ description: 'League name', example: 'Amici del bar' })
  name: string;

  @IsNumber()
  @Min(10)
  @ApiProperty({
    description: 'Initial budget, the same for every member',
    example: 1000,
  })
  initial_budget: number;

  @IsDateString()
  @ApiProperty({ description: 'ISO date: bets allowed from', example: '2026-01-10T00:00:00Z' })
  starts_at: string;

  @IsDateString()
  @ApiProperty({ description: 'ISO date: bets allowed until', example: '2026-05-30T00:00:00Z' })
  ends_at: string;

  @IsOptional()
  @IsIn(leagueResetRules)
  @ApiProperty({
    description: 'Budget reset rule',
    enum: leagueResetRules,
    required: false,
    default: 'none',
  })
  reset_rule?: LeagueResetRule;
}
