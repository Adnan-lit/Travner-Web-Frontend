import { MediaKind, mediaKind } from './post-media';

describe('mediaKind', () => {
  const cases: { file: string; url: string; contentType?: string | null; kind: MediaKind }[] = [
    { file: 'an upload the server calls a photo', url: '/api/media/m1', contentType: 'image/jpeg', kind: 'image' },
    { file: 'an upload the server calls a video', url: '/api/media/m2', contentType: 'video/quicktime', kind: 'video' },
    {
      file: 'a file stored before October 2025, with no content type',
      url: '/api/media/m3',
      contentType: null,
      kind: 'image',
    },
    { file: 'a demo photo shipped with the site', url: '/assets/images/destinations/sylhet.webp', kind: 'image' },
    { file: 'a link to a video file', url: '/api/media/files/0b6c2f1e_ferry.mp4', kind: 'video' },
    { file: 'a video file named in capitals, with a query', url: 'https://cdn.test/ferry.MOV?v=2', kind: 'video' },
  ];

  for (const { file, url, contentType, kind } of cases) {
    it(`treats ${file} as ${kind === 'video' ? 'a video' : 'a photo'}`, () => {
      expect(mediaKind(url, contentType)).toBe(kind);
    });
  }
});
