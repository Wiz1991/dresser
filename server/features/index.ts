// Every part of the server. The session comes first and is started by app.ts itself: it finds out whose request it is.
import { aiRoutes } from '../ai/ai.routes.ts';
import type { FeatureModule } from '../context.ts';
import { assistantRoutes } from './assistant/assistant.routes.ts';
import { memoryRoutes } from './assistant/memory.routes.ts';
import { voiceRoutes } from './assistant/voice.routes.ts';
import { captureRoutes } from './capture/capture.routes.ts';
import { importRoutes } from './imports/imports.routes.ts';
import { machineRoutes } from './laundry/machine.routes.ts';
import { pictureRoutes } from './pictures/pictures.routes.ts';
import { planningRoutes } from './planning/planning.routes.ts';
import { shareRoutes } from './share/share.routes.ts';
import { shopRoutes } from './shop/shop.routes.ts';
import { styleRoutes } from './style/style.routes.ts';
import { systemRoutes } from './system/system.routes.ts';
import { describeRoutes } from './wardrobe/describe.routes.ts';
import { outfitRoutes } from './wardrobe/outfits.routes.ts';
import { wardrobeRoutes } from './wardrobe/wardrobe.routes.ts';
import { registerNaming } from './wardrobe/wording.ts';

export const MODULES = {
  ai: aiRoutes,
  capture: captureRoutes,
  chat: assistantRoutes,
  core: wardrobeRoutes,
  deals: shopRoutes,
  describe: describeRoutes,
  images: pictureRoutes,
  imports: importRoutes,
  machine: machineRoutes,
  memory: memoryRoutes,
  outfits: outfitRoutes,
  planner: planningRoutes,
  share: shareRoutes,
  style: styleRoutes,
  system: systemRoutes,
  voice: voiceRoutes,
  wording: registerNaming,
} satisfies Record<string, FeatureModule>;
export type ModuleName = keyof typeof MODULES;
