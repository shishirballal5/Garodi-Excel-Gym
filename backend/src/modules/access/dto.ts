import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';
import { ReasonDto } from '../identity/dto';
import { ALL_PERMISSION_KEYS, type PermissionKey } from './permissions';

export class CreateRoleDto {
  @ApiProperty({ example: 'FRONT_DESK', description: 'UPPER_SNAKE_CASE, 2–64 chars' })
  @Matches(/^[A-Z][A-Z0-9_]{1,63}$/)
  key!: string;

  @ApiProperty({ example: 'Front desk' })
  @IsString()
  @Length(2, 100)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, 255)
  description?: string;

  @ApiProperty({ enum: ALL_PERMISSION_KEYS, isArray: true })
  @IsArray()
  @ArrayMaxSize(ALL_PERMISSION_KEYS.length)
  @IsIn(ALL_PERMISSION_KEYS, { each: true })
  permissions!: PermissionKey[];
}

export class SetRolePermissionsDto extends ReasonDto {
  @ApiProperty({ enum: ALL_PERMISSION_KEYS, isArray: true })
  @IsArray()
  @ArrayMaxSize(ALL_PERMISSION_KEYS.length)
  @IsIn(ALL_PERMISSION_KEYS, { each: true })
  permissions!: PermissionKey[];
}
