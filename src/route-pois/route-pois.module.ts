import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { HttpModule } from '@nestjs/axios';
import { RoutePoisController } from './route-pois.controller';
import { RoutePoisService } from './route-pois.service';
import { OverpassPoiService } from './services/overpass-poi.service';
import { NominatimPlaceService } from './services/nominatim-place.service';
import { PoiPhotoService } from './services/poi-photo.service';

@Module({
  imports: [HttpModule, AuthModule],
  controllers: [RoutePoisController],
  providers: [
    RoutePoisService,
    OverpassPoiService,
    NominatimPlaceService,
    PoiPhotoService,
  ],
  exports: [RoutePoisService],
})
export class RoutePoisModule {}
