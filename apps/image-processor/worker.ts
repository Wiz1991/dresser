export { ImageProcessor } from './image-processor.ts';

export default {
  fetch: () => new Response('Not open', { status: 404 }),
};
