import jwt from 'jsonwebtoken';
import { AppError } from '../utils/logger';
import { config } from '../config';
import { verifyPassword } from '../utils/validation';

export const configuredAdmin = {
  get username() {
    return config.admin.email.trim().toLowerCase();
  },
  async verify(identifier: string, password: string) {
    return identifier.trim().toLowerCase() === this.username && await verifyPassword(password, config.admin.password);
  },
};

export const adminAuthService = {
  async login(email: string, password: string) {
    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password.length)
      throw new AppError(400, 'INVALID_REQUEST', 'Email and password are required.');
    const emailCheck = email.trim().toLowerCase();

    if (!(await configuredAdmin.verify(emailCheck, password))) {
      throw new AppError(401, 'INVALID_ADMIN_CREDENTIALS', 'Invalid admin credentials.');
    }

    const token = jwt.sign(
      { sub: emailCheck, email: emailCheck, role: 'admin', type: 'access' },
      config.jwt.secret,
      { expiresIn: config.jwt.expiresIn as any }
    );
    return {
      accessToken: token,
      tokenType: 'Bearer' as const,
      expiresIn: config.jwt.expiresIn
    };
  }
};