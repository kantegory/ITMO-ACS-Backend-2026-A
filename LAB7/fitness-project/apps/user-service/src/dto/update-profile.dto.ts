import { IsOptional, IsString, IsUrl, Length } from 'class-validator';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @Length(0, 300)
  bio?: string | null;

  @IsOptional()
  @IsUrl()
  avatar_url?: string | null;
}
