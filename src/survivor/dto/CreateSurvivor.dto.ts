import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class SurvivorRoundDto {
  @IsDateString()
  @ApiProperty({
    description:
      'ISO date: deadline to place the pick; events must start after this',
    example: '2026-01-10T12:00:00Z',
  })
  starts_at: string;

  @IsDateString()
  @ApiProperty({
    description: 'ISO date: events must start before this',
    example: '2026-01-11T23:59:00Z',
  })
  ends_at: string;
}

export class CreateSurvivorDto {
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  @ApiProperty({ example: 'Survivor del weekend' })
  name: string;

  @IsOptional()
  @IsNumber()
  @Min(1.01)
  @ApiProperty({
    description: 'Minimum total odd for each pick',
    example: 1.5,
    required: false,
  })
  min_odd?: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SurvivorRoundDto)
  @ApiProperty({ type: [SurvivorRoundDto] })
  rounds: SurvivorRoundDto[];
}
