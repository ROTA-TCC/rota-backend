import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { RoutePoisService } from './route-pois.service';
import { PoisAlongRouteDto } from './dtos/pois-along-route.dto';
import { NearbyPoisDto } from './dtos/nearby-pois.dto';
import { SearchPlacesDto } from './dtos/search-places.dto';
import { UserId } from '../auth/decorators/user-id.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@ApiTags('route-pois')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('pois')
export class RoutePoisController {
  constructor(private readonly routePoisService: RoutePoisService) {}

  @Get('nearby')
  @ApiOperation({
    summary: 'Pontos de interesse reais por perto (OpenStreetMap/Rotas IA)',
  })
  @ApiResponse({ status: 200, description: 'POIs carregados com sucesso.' })
  @ApiResponse({ status: 400, description: 'Parâmetros inválidos.' })
  nearby(@Query() dto: NearbyPoisDto) {
    return this.routePoisService.findNearby(dto);
  }

  @Get('search')
  @ApiOperation({
    summary: 'Procurar locais por nome ou endereço (OpenStreetMap)',
  })
  @ApiResponse({ status: 200, description: 'Locais encontrados.' })
  @ApiResponse({ status: 400, description: 'Parâmetros inválidos.' })
  @ApiResponse({ status: 503, description: 'Serviço de busca indisponível.' })
  search(@Query() dto: SearchPlacesDto) {
    return this.routePoisService.searchPlaces(dto);
  }

  @Post('along-route')
  @ApiOperation({
    summary: 'POIs ao longo de uma rota (calculada ou customizada)',
  })
  @ApiResponse({ status: 200, description: 'POIs carregados com sucesso.' })
  @ApiResponse({ status: 400, description: 'Payload inválido.' })
  @ApiResponse({ status: 503, description: 'Serviço indisponível.' })
  async alongRoute(@Body() dto: PoisAlongRouteDto, @UserId() userId?: string) {
    return this.routePoisService.getPoisAlongRoute(dto, userId);
  }
}
