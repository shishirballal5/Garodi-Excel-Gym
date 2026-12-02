import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEmail, IsIn, IsInt, IsISO8601, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { PageQueryDto } from '../../common/pagination';

const GENDERS = ['FEMALE', 'MALE', 'OTHER', 'UNDISCLOSED'] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class CreateMemberDto {
  @ApiProperty({ example: 'Amit Sharma' })
  @IsString()
  @Length(2, 120)
  fullName!: string;

  @ApiProperty({ example: '98765 43210', description: '10-digit Indian mobile, or +<country code><number>' })
  @IsString()
  @Length(8, 20)
  phone!: string;

  @ApiPropertyOptional({ example: 'amit@example.com' })
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional({ example: '1995-04-12' })
  @IsOptional()
  @Matches(DATE)
  dateOfBirth?: string;

  @ApiPropertyOptional({ enum: GENDERS })
  @IsOptional()
  @IsIn(GENDERS)
  gender?: (typeof GENDERS)[number];

  @ApiPropertyOptional({ description: 'Defaults to today' })
  @IsOptional()
  @Matches(DATE)
  joinedOn?: string;
}

export class UpdateMemberDto {
  @ApiProperty({ description: 'The version you loaded; prevents overwriting a concurrent edit' })
  @IsInt()
  @Min(1)
  version!: number;

  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 120) fullName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(8, 20) phone?: string;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsEmail() @MaxLength(254) email?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @Matches(DATE) dateOfBirth?: string | null;
  @ApiPropertyOptional({ enum: GENDERS, nullable: true }) @IsOptional() @IsIn(GENDERS) gender?: (typeof GENDERS)[number] | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(3, 500) reason?: string;
}

export class MemberListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Name, Member ID or phone' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  search?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'SUSPENDED', 'ARCHIVED'], description: 'Account status (archived are hidden unless requested)' })
  @IsOptional()
  @IsIn(['ACTIVE', 'SUSPENDED', 'ARCHIVED'])
  status?: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';

  @ApiPropertyOptional({ enum: ['ACTIVE', 'EXPIRED', 'NONE'], description: 'Membership state today' })
  @IsOptional()
  @IsIn(['ACTIVE', 'EXPIRED', 'NONE'])
  membership?: 'ACTIVE' | 'EXPIRED' | 'NONE';

  @ApiPropertyOptional({ description: 'Only members whose membership ends within N days' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  expiringWithinDays?: number;

  @ApiPropertyOptional({ enum: ['name', '-name', 'joined', '-joined', 'code', '-code', 'expiry'], default: '-joined' })
  @IsOptional()
  @IsIn(['name', '-name', 'joined', '-joined', 'code', '-code', 'expiry'])
  sort?: string;
}

export class NoteDto {
  @ApiProperty()
  @IsString()
  @Length(1, 2000)
  body!: string;
}

export class QuoteQueryDto {
  @ApiProperty({ example: '3' })
  @Matches(/^\d{1,20}$/)
  planId!: string;
}

export class ImportMembershipDto {
  @ApiProperty() @Matches(/^\d{1,20}$/) planId!: string;
  @ApiProperty({ example: '2026-09-01' }) @Matches(DATE) startDate!: string;
  @ApiProperty({ example: '2500.00', description: 'What the member actually paid at the time' })
  @Matches(/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/)
  pricePaid!: string;
  @ApiProperty({ example: 'register-2026-p14', description: 'Unique key for this import (re-sending it is a no-op)' })
  @Matches(/^[A-Za-z0-9._:-]{3,50}$/)
  importKey!: string;
  @ApiProperty({ example: 'Paid in cash before the system went live (register page 14)' })
  @IsString()
  @Length(3, 500)
  reason!: string;
}

export class CorrectEndDateDto {
  @ApiProperty({ example: '2027-01-15' }) @IsISO8601({ strict: true }) @Matches(DATE) endDate!: string;
  @ApiProperty() @IsString() @Length(3, 500) reason!: string;
}

export class FreezeRequestDto {
  @ApiProperty({ example: '2026-11-01' }) @Matches(DATE) startDate!: string;
  @ApiProperty({ example: '2026-11-14' }) @Matches(DATE) endDate!: string;
  @ApiProperty({ example: 'Travelling for work' }) @IsString() @Length(3, 500) reason!: string;
}

export class DecisionDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 500) note?: string;
}

export class RejectDto {
  @ApiProperty() @IsString() @Length(3, 500) note!: string;
}

export class PlanChangeRequestDto {
  @ApiProperty({ example: '1' }) @Matches(/^\d{1,20}$/) toPlanId!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 500) reason?: string;
}

export class PlanChangeModifyDto {
  @ApiProperty() @Matches(/^\d{1,20}$/) toPlanId!: string;
  @ApiProperty() @IsString() @Length(3, 500) reason!: string;
}
