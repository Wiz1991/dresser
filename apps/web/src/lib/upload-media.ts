import { api } from './api.ts';

export async function uploadMedia(kind: string, file: Blob, name = `${kind}.jpg`) {
  const form = new FormData();
  form.append('kind', kind);
  form.append('file', file, name);
  const { data } = await api<{ data: { id: string } }>('POST', '/api/media', form);
  return data.id;
}
