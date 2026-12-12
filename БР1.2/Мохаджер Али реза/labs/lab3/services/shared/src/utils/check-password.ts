import bcrypt from 'bcrypt';

export default function checkPassword(
    hashedPassword: string,
    plainPassword: string,
): boolean {
    return bcrypt.compareSync(plainPassword, hashedPassword);
}
