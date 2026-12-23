import { IsNumber, IsOptional, IsString, Length } from 'class-validator';

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @Length(1, 120)
  display_name?: string;

  @IsOptional()
  @IsNumber()
  height_cm?: number | null;

  @IsOptional()
  @IsNumber()
  weight_kg?: number | null;

  @IsOptional()
  @IsString()
  @Length(0, 300)
  fitness_goal?: string | null;
}
