import type { FeatureModule } from '../../context.ts';
import { addGarmentRoutes } from './garments.routes.ts';
import { addLaundryRoutes } from './laundry.routes.ts';
import { addLiveEvents } from './live-events.routes.ts';
import { addPictureRoutes } from './picture-files.routes.ts';
import { addPlanRoutes } from './plans.routes.ts';
import { addSampleRoutes } from './sample.routes.ts';
import { addSettingsRoutes } from './settings.routes.ts';
import { addStateRoutes } from './state.routes.ts';
import { addTripRoutes } from './trips.routes.ts';
import { addWearingRoutes } from './wearing.routes.ts';
import { addZoneRoutes } from './zone.routes.ts';

export const wardrobeRoutes: FeatureModule = context => {
  addStateRoutes(context);
  addLiveEvents(context);
  addPictureRoutes(context);
  addGarmentRoutes(context);
  addWearingRoutes(context);
  addLaundryRoutes(context);
  addPlanRoutes(context);
  addTripRoutes(context);
  addSettingsRoutes(context);
  addSampleRoutes(context);
  addZoneRoutes(context);
};
