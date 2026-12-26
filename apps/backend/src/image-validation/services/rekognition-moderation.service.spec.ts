import { RekognitionModerationService } from './rekognition-moderation.service';

describe('RekognitionModerationService', () => {
  const sampleImage = {
    buffer: Buffer.from('test'),
    width: 100,
    height: 100,
    format: 'png',
    mimeType: 'image/png',
    clientIndex: 0,
  };

  const createSut = (send: jest.Mock) => {
    const service = new RekognitionModerationService({
      get: jest.fn().mockReturnValue({
        region: 'ca-central-1',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      }),
    } as never);
    (service as any).client = { send };
    return service;
  };

  it('returns safe when Rekognition finds no labels', async () => {
    const send = jest.fn().mockResolvedValue({ ModerationLabels: [] });
    const results = await createSut(send).analyzeBatch([sampleImage]);

    expect(results[0]?.safe).toBe(true);
    expect(send).toHaveBeenCalled();
  });

  it('fails open on AWS errors by default so upload validation can continue', async () => {
    const send = jest.fn().mockRejectedValue(new Error('ThrottlingException'));
    const results = await createSut(send).analyzeBatch([sampleImage]);

    expect(results[0]?.safe).toBe(true);
  });

  it('throws on AWS errors when failClosed is set', async () => {
    const send = jest.fn().mockRejectedValue(new Error('ThrottlingException'));
    await expect(
      createSut(send).analyzeBatch([sampleImage], { failClosed: true })
    ).rejects.toThrow('ThrottlingException');
  });
});
