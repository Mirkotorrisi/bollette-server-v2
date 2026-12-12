import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { results, ResultType } from '../types';
import { BetMode, betModes } from 'src/common/bet-mode';

export class SubmitCheckoutDto {
  @IsNotEmpty()
  @IsNumber()
  @Min(2)
  @ApiProperty({
    description: 'Bet import',
    required: true,
    example: 5,
  })
  betImport: number;

  @IsNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => BetDto)
  @IsArray()
  ticket: BetDto[];

  @IsOptional()
  @IsIn(betModes)
  @ApiProperty({
    description: `Bet context: ${betModes.join(', ')} (default GLOBAL)`,
    required: false,
    enum: betModes,
  })
  mode?: BetMode;

  @IsOptional()
  @IsNumber()
  @ApiProperty({
    description: 'League id or survivor tournament id (required unless mode is GLOBAL)',
    required: false,
  })
  context_id?: number;
}

export class BetDto {
  @IsNotEmpty()
  @ApiProperty({
    description: 'Match id',
    required: true,
  })
  matchId: string;

  @IsString()
  @ApiProperty({
    description: 'Match id from the odds api',
    required: true,
  })
  id: string;

  @IsIn(results)
  @ApiProperty({
    description: `Match result sign, can be ${results.join(', ')}`,
    required: true,
    example: 'draw',
  })
  result: ResultType;

  @IsOptional()
  @ApiProperty({
    description: 'Ticket id, can be optional',
  })
  ticket_id: number;

  @IsArray()
  teams: string[];

  @IsString()
  start: string;

  @IsNumber()
  @Min(1)
  odd: number;

  @IsString()
  @IsNotEmpty()
  sport_key: string;

  prevOdd?: number;
}
