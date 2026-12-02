import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AccessService } from '../access/access.service';
import { AuthGuard } from '../access/auth.guard';
import { PermissionsGuard } from '../access/permissions.guard';
import { RolesController } from '../access/roles.controller';
import { SecurityEventsController, StaffUsersController, UserAccountsController } from './admin-users.controller';
import { AuthEventsService } from './auth-events.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';
import { TokenService } from './token.service';
import { UsersService } from './users.service';

/**
 * Identity (who you are: users, credentials, sessions) and access (what you may do: roles, permissions, guards).
 * One Nest module because the guards need token verification and login needs permission lookups;
 * the code stays in separate folders so ownership is clear.
 */
@Module({
  // Secrets and expiry are passed per call by TokenService, so nothing sensitive is baked into the module.
  imports: [JwtModule.register({})],
  controllers: [AuthController, StaffUsersController, UserAccountsController, SecurityEventsController, RolesController],
  providers: [AccessService, AuthGuard, PermissionsGuard, AuthEventsService, AuthService, PasswordService, SessionService, TokenService, UsersService],
  exports: [AccessService, AuthGuard, PermissionsGuard, AuthEventsService, PasswordService, SessionService, UsersService],
})
export class IdentityModule {}
