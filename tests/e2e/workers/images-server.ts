import { createServer } from 'node:http';
import { unlessCutOff } from '../../fakes/unless-cut-off.ts';
import { workOnPicture } from '../../workers/work-on-picture.ts';

export const createImagesServer = () =>
  createServer(
    unlessCutOff(async (request, response) => {
      const chunks: Buffer[] = [];

      for await (const chunk of request) {
        chunks.push(chunk);
      }

      const { steps, output } = JSON.parse(String(request.headers['x-do']));

      await workOnPicture(Buffer.concat(chunks), steps, output).then(
        made => response.end(made),
        error => response.writeHead(415).end(String(error)),
      );
    }),
  );
