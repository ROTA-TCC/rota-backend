import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class CreatePlanCheckoutDto {
  @ApiProperty({
    enum: ['PRO'],
    example: 'PRO',
    description: 'Plano pago que será assinado.',
  })
  @IsIn(['PRO'], { message: 'Plano inválido para assinatura' })
  plan!: 'PRO';
}
