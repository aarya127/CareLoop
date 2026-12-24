import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/storage', () => ({
  storageConfig: {
    bucket: 'test-bucket',
    region: 'us-east-1',
    accessKeyId: 'test',
    secretAccessKey: 'test',
    forcePathStyle: false,
    signedUrlTtl: 900,
  },
}));

import { StorageService } from './storage.service';

describe('StorageService.getPresignedUploadUrl', () => {
  it('does not sign the checksum of an empty body into the upload URL', async () => {
    const url = await new StorageService().getPresignedUploadUrl('key', 'application/pdf', 10);
    const params = [...new URL(url).searchParams.keys()].map((key) => key.toLowerCase());
    expect(params.filter((key) => key.includes('checksum'))).toEqual([]);
    expect(params).toContain('x-amz-signature');
  });
});
