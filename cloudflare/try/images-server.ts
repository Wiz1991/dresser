import { createServer } from 'node:http';
import { workOnPicture } from './work-on-picture.ts';

createServer(async (request, response) => {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  const { steps, output } = JSON.parse(String(request.headers['x-do']));

  await workOnPicture(Buffer.concat(chunks), steps, output).then(
    made => response.end(made),
    error => response.writeHead(415).end(String(error)),
  );
}).listen(Number(process.env.PORT));
