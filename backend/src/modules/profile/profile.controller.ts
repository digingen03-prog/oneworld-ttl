import {
  Controller,
  Get,
  Patch,
  Post,
  Delete,
  Body,
  Param,
  Req,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiConsumes } from '@nestjs/swagger';
import { FastifyRequest, FastifyReply } from 'fastify';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  UpdatePersonalProfileSchema,
  UpdatePersonalProfileInput,
  ChangePasswordSchema,
  ChangePasswordInput,
  UpdateCompanyProfileSchema,
  UpdateCompanyProfileInput,
} from '../../common/validation';
import { ProfileService } from './profile.service';
import { StorageService } from './storage.service';

@ApiTags('User & Company Profile')
@Controller('profile')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ProfileController {
  constructor(
    private readonly profileService: ProfileService,
    private readonly storageService: StorageService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get authenticated user personal & company profile' })
  async getProfile(@CurrentUser() user: any) {
    return this.profileService.getProfile(user.id);
  }

  @Patch()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update permitted personal profile details' })
  async updatePersonalProfile(
    @CurrentUser() user: any,
    @Body(new ZodValidationPipe(UpdatePersonalProfileSchema)) dto: UpdatePersonalProfileInput,
  ) {
    return this.profileService.updatePersonalProfile(user.id, dto);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change account password securely and revoke refresh sessions' })
  async changePassword(
    @CurrentUser() user: any,
    @Body(new ZodValidationPipe(ChangePasswordSchema)) dto: ChangePasswordInput,
  ) {
    return this.profileService.changePassword(user.id, dto);
  }

  @Get('company')
  @ApiOperation({ summary: 'Get authenticated Travel Agency or Corporate company profile' })
  async getCompanyProfile(@CurrentUser() user: any) {
    return this.profileService.getCompanyProfile(user.id);
  }

  @Patch('company')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update authorized Travel Agency or Corporate company details' })
  async updateCompanyProfile(
    @CurrentUser() user: any,
    @Body(new ZodValidationPipe(UpdateCompanyProfileSchema)) dto: UpdateCompanyProfileInput,
  ) {
    return this.profileService.updateCompanyProfile(user.id, dto);
  }

  @Post('company/logo')
  @HttpCode(HttpStatus.OK)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload or replace company logo (PNG, JPEG, WebP up to 2MB)' })
  async uploadCompanyLogo(@CurrentUser() user: any, @Req() req: FastifyRequest) {
    let multipartFile: any;
    try {
      multipartFile = await (req as any).file();
    } catch (err: any) {
      if (err?.code === 'FST_REQ_FILE_TOO_LARGE') {
        throw new BadRequestException('Company logo file exceeds the 2 MB size limit.');
      }
      throw new BadRequestException('Invalid multipart upload payload.');
    }

    if (!multipartFile) {
      throw new BadRequestException('No logo file was provided.');
    }

    let buffer: Buffer;
    try {
      buffer = await multipartFile.toBuffer();
    } catch (err: any) {
      if (err?.code === 'FST_REQ_FILE_TOO_LARGE' || multipartFile.file?.truncated) {
        throw new BadRequestException('Company logo file exceeds the 2 MB size limit.');
      }
      throw new BadRequestException('Failed to read uploaded logo file.');
    }

    if (multipartFile.file?.truncated) {
      throw new BadRequestException('Company logo file exceeds the 2 MB size limit.');
    }

    return this.profileService.uploadCompanyLogo(
      user.id,
      buffer,
      multipartFile.filename,
      multipartFile.mimetype,
    );
  }

  @Delete('company/logo')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove active company logo from company profile' })
  async removeCompanyLogo(@CurrentUser() user: any) {
    return this.profileService.removeCompanyLogo(user.id);
  }

  @Get('company/logo/:fileId')
  @ApiOperation({ summary: 'Stream authorized company logo image safely' })
  async getCompanyLogoFile(
    @CurrentUser() user: any,
    @Param('fileId') fileId: string,
    @Res() reply: FastifyReply,
  ) {
    const file = await this.storageService.readAuthorizedCompanyLogo(fileId, user);
    return reply
      .header('Content-Type', file.mimeType)
      .header('Cache-Control', 'private, max-age=300')
      .header('X-Content-Type-Options', 'nosniff')
      .send(file.buffer);
  }
}
