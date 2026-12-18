import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { BEARER_AUTH } from '../app.constants.js';
import { AnySignedInUser, CurrentUser, Public, type AuthUser } from './auth.decorators.js';
import { LoginDto, ProfileResponse, RefreshDto, TokenPairResponse } from './auth.dto.js';
import { AuthService } from './auth.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in with user name and password' })
  @ApiOkResponse({ type: TokenPairResponse })
  @ApiResponse({ status: 401, description: 'Invalid username or password (problem details)' })
  @ApiResponse({ status: 429, description: 'Too many attempts' })
  login(@Body() dto: LoginDto): Promise<TokenPairResponse> {
    return this.auth.login(dto.username, dto.password);
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Exchange a refresh token for a new pair; the old refresh token is spent' })
  @ApiOkResponse({ type: TokenPairResponse })
  @ApiResponse({ status: 401, description: 'Invalid, expired or reused refresh token' })
  refresh(@Body() dto: RefreshDto): Promise<TokenPairResponse> {
    return this.auth.refresh(dto.refreshToken);
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke the refresh token and its whole family' })
  async logout(@Body() dto: RefreshDto): Promise<void> {
    await this.auth.logout(dto.refreshToken);
  }

  @AnySignedInUser()
  @Get('me')
  @ApiBearerAuth(BEARER_AUTH)
  @ApiOperation({ summary: 'The signed-in user and their permission rules' })
  @ApiOkResponse({ type: ProfileResponse })
  me(@CurrentUser() user: AuthUser): Promise<ProfileResponse> {
    return this.auth.profile(user);
  }
}
