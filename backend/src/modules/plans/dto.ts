import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';

const MONEY = /^(0|[1-9]\d{0,9})(\.\d{1,2})?$/;
const RATE = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;

export class CreatePlanDto {
  @ApiProperty({ example: 'STUDENT_MONTHLY', description: 'Stable code, UPPER_SNAKE_CASE' })
  @Matches(/^[A-Z][A-Z0-9_]{1,31}$/)
  code!: string;

  @ApiProperty({ example: 'Student Monthly' })
  @IsString()
  @Length(2, 80)
  name!: string;

  @ApiProperty({ example: 30 })
  @IsInt()
  @Min(1)
  @Max(3660)
  durationDays!: number;

  @ApiProperty({ example: '750.00', description: 'What the member pays (INR). GST-inclusive when taxInclusive is true.' })
  @Matches(MONEY, { message: 'price must be a rupee amount with up to 2 decimals' })
  price!: string;

  @ApiProperty({ example: '18.00', description: 'GST percent' })
  @Matches(RATE, { message: 'taxRate must be a percent between 0 and 100 with up to 2 decimals' })
  taxRate!: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  taxInclusive!: boolean;

  @ApiPropertyOptional({ example: '999723' })
  @IsOptional()
  @Matches(/^\d{4,8}$/)
  sacCode?: string | null;

  @ApiProperty({ example: ['Full gym access'] })
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @Length(1, 80, { each: true })
  features!: string[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPopular?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  displayOrder?: number;
}

export class UpdatePlanDto {
  @ApiProperty({ description: 'The version you are editing (from the plan you loaded). Prevents overwriting someone else’s change.' })
  @IsInt()
  @Min(1)
  version!: number;

  @ApiProperty({ example: 'Price revision for 2027' })
  @IsString()
  @Length(3, 500)
  reason!: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 80) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(3660) durationDays?: number;
  @ApiPropertyOptional() @IsOptional() @Matches(MONEY) price?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(RATE) taxRate?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() taxInclusive?: boolean;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{4,8}$/) sacCode?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @Length(1, 80, { each: true }) features?: string[];
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isPopular?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(1000) displayOrder?: number;
}
