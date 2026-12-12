import { IsEmail, IsString, Length } from 'class-validator';

export class RegisterDto {
  @IsEmail()
  email!: string;

  @IsString()
  @Length(6, 150)
  password!: string;

  @IsString()
  @Length(1, 120)
  display_name!: string;
}
