import { httpJson } from '@fitness/common';
import { config } from '../config/config';

export interface CreatedUserResponse {
  id: number;
  email: string;
  display_name: string;
}

export class UserServiceClient {
  async createUser(input: { email: string; display_name: string }): Promise<CreatedUserResponse> {
    return httpJson<CreatedUserResponse>(`${config.userServiceUrl}/internal/users`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }
}
