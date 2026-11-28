import {
  Body,
  Controller,
  Delete,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ProfileService } from '../services/profile.service';
import { AvatarService } from '../services/avatar.service';
import type { UploadedAvatar } from '../services/avatar.service';
import { UpdateProfileDto } from '../dtos/update-profile.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { UserId } from '../../auth/decorators/user-id.decorator';

@ApiTags('Perfil')
@ApiBearerAuth()
@Controller('profile')
@UseGuards(JwtAuthGuard)
export class ProfileController {
  constructor(
    private readonly profileService: ProfileService,
    private readonly avatarService: AvatarService,
  ) {}

  @Patch()
  @ApiOperation({
    summary:
      'Atualiza perfil: nome completo, telefone, @usuário, foto (URL), bio e demais campos',
  })
  async update(@UserId() userId: string, @Body() dto: UpdateProfileDto) {
    return this.profileService.updateProfile(userId, dto);
  }

  @Post('avatar')
  @ApiOperation({
    summary: 'Envia a foto de perfil (multipart/form-data, campo "file")',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  uploadAvatar(
    @UserId() userId: string,
    @UploadedFile() file: UploadedAvatar,
  ) {
    return this.avatarService.upload(userId, file);
  }

  @Delete()
  @ApiOperation({ summary: 'Exclui a conta do usuário autenticado' })
  deleteAccount(@UserId() userId: string) {
    return this.profileService.deleteAccount(userId);
  }
}
