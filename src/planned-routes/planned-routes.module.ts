import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { PlannedRoutesController } from './controllers/planned-routes.controller';
import { PlannedRoutesRepository } from './repositories/planned-routes.repository';
import { PlannedRoutesService } from './services/planned-routes.service';
import { RouteSnapService } from './services/route-snap.service';

@Module({
  imports: [HttpModule],
  controllers: [PlannedRoutesController],
  providers: [PlannedRoutesRepository, PlannedRoutesService, RouteSnapService],
})
export class PlannedRoutesModule {}
