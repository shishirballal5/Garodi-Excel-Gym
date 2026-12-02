import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { PageQueryDto } from '../../common/pagination';

export class StaffLoginDto {
  @ApiProperty({ example: 'priya' })
  @IsString()
  @Length(1, 64)
  username!: string;

  @ApiProperty({ format: 'password' })
  @IsString()
  @Length(1, 128)
  password!: string;
}

export class MemberLoginDto {
  @ApiProperty({ example: 'GEG001', description: 'Member ID (case-insensitive)' })
  @IsString()
  @Length(1, 64)
  memberId!: string;

  @ApiProperty({ format: 'password', description: 'Password, or 6-digit PIN when PIN login is enabled' })
  @IsString()
  @Length(1, 128)
  password!: string;
}

export class ChangePasswordDto {
  @ApiProperty({ format: 'password' })
  @IsString()
  @Length(1, 128)
  currentPassword!: string;

  @ApiProperty({ format: 'password' })
  @IsString()
  @Length(1, 128)
  newPassword!: string;
}

/** Every sensitive admin action carries a human reason, stored in the audit log. */
export class ReasonDto {
  @ApiProperty({ example: 'Left the gym on 20 Oct' })
  @IsString()
  @Length(3, 500)
  reason!: string;
}

export class CreateStaffDto {
  @ApiProperty({ example: 'priya', description: '3–32 chars: letters, digits, dot, dash, underscore; starts with a letter' })
  @Matches(/^[A-Za-z][A-Za-z0-9._-]{2,31}$/)
  username!: string;

  @ApiProperty({ example: 'Priya Sharma' })
  @IsString()
  @Length(2, 120)
  displayName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiProperty({ example: ['STAFF'], description: 'Role keys. Requires roles.manage when non-empty.' })
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  roles!: string[];
}

export class SetRolesDto extends ReasonDto {
  @ApiProperty({ example: ['STAFF'] })
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  roles!: string[];
}

export class StaffListQueryDto extends PageQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  search?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'SUSPENDED', 'DEACTIVATED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'SUSPENDED', 'DEACTIVATED'])
  status?: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
}

export class SecurityEventsQueryDto extends PageQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  userId?: string;

  @ApiPropertyOptional({ example: 'LOGIN_FAIL' })
  @IsOptional()
  @Matches(/^[A-Z_]{2,40}$/)
  event?: string;
}
