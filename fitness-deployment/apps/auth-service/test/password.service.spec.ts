import { PasswordService } from '../src/services/password.service';

describe('PasswordService', () => {
  it('hashes and verifies password', async () => {
    const service = new PasswordService();
    const hash = await service.hash('password123');
    await expect(service.compare('password123', hash)).resolves.toBe(true);
    await expect(service.compare('wrong', hash)).resolves.toBe(false);
  });
});
