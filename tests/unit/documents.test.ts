import { describe, expect, it } from 'vitest';
import { bucketForKind, DOCUMENT_BUCKET, documentLabel, PHOTO_BUCKET, photosIn, REQUIRED_KINDS } from '@/lib/onboarding/documents';

describe('onboarding documents and passport photo', () => {
  it('requires passport photo alongside all four CNIC sides', () => {
    expect(REQUIRED_KINDS).toEqual(['photo', 'cnic_front', 'cnic_back', 'guardian_front', 'guardian_back']);
    expect(photosIn([
      { kind: 'photo', status: 'pending' },
      { kind: 'cnic_front', status: 'accepted' },
      { kind: 'cnic_back', status: 'pending' },
      { kind: 'guardian_front', status: 'pending' },
      { kind: 'guardian_back', status: 'rejected' },
      { kind: 'uni_card', status: 'pending' },
    ])).toBe(4);
  });

  it('stores passport photos in a separate bucket from CNICs', () => {
    expect(bucketForKind('photo')).toBe(PHOTO_BUCKET);
    expect(bucketForKind('cnic_front')).toBe(DOCUMENT_BUCKET);
    expect(bucketForKind('guardian_back')).toBe(DOCUMENT_BUCKET);
    expect(PHOTO_BUCKET).not.toBe(DOCUMENT_BUCKET);
    expect(documentLabel('photo', 'Father')).toBe('Passport photo');
  });
});
