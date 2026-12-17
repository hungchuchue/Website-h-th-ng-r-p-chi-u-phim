import { resolve } from 'node:path';
import swaggerAutogen from 'swagger-autogen';
import './index';
import { swaggerServers } from './swagger-servers';

const userSchema = {
  type: 'object',
  required: ['id', 'email', 'displayName', 'role', 'isActive', 'createdAt', 'updatedAt'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    email: { type: 'string', example: 'admin', description: 'Normalized account identifier' },
    displayName: { type: 'string', nullable: true, example: 'Administrator' },
    role: { type: 'string', enum: ['user', 'editor', 'admin'], example: 'admin' },
    isActive: { type: 'boolean', example: true },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};
const doc = {
  info: {
    title: 'CMS Firebase Management API',
    description: 'Log in with the configured administrator email and password. Use data.accessToken as a Bearer JWT. Local Node serves HTTP; HTTPS requires a TLS proxy.',
    version: '1.0.0',
  },
  servers: swaggerServers(),
  tags: [{ name: 'Authentication', description: 'Administrator login and authenticated account details.' }],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'CMS JWT issued by POST /auth/login for legacy CMS endpoints.' } },
    '@schemas': {
      AdminLoginRequest: {
        type: 'object', required: ['email', 'password'],
        properties: {
          email: { type: 'string', minLength: 1, description: 'Configured administrator username (ADMIN_EMAIL)', example: 'admin' },
          password: { type: 'string', format: 'password', minLength: 1, example: '<admin-password>', writeOnly: true },
        },
      },
      AuthenticatedUser: userSchema,
      AuthSuccessResponse: {
        type: 'object', required: ['code', 'message', 'data'],
        properties: {
          code: { type: 'integer', example: 200 },
          message: { type: 'string', example: 'Login success' },
          data: {
            type: 'object', required: ['accessToken', 'tokenType', 'expiresIn'],
            properties: {
              accessToken: { type: 'string', example: '<access-jwt>' },
              tokenType: { type: 'string', enum: ['Bearer'] },
              expiresIn: { type: 'string', example: '15m' },
            },
          },
        },
      },
      CurrentUserResponse: {
        type: 'object', required: ['success', 'data'],
        properties: {
          success: { type: 'boolean', example: true },
          data: { $ref: '#/components/schemas/AuthenticatedUser' },
        },
      },
      ApiError: {
        type: 'object', required: ['code', 'message', 'data'],
        properties: {
          code: { type: 'integer', example: 401 },
          message: { type: 'string', example: 'Invalid admin credentials.' },
          data: { nullable: true, example: null },
        },
      },
    },
  },
};

void swaggerAutogen({ openapi: '3.0.0' })(
  resolve(__dirname, 'swagger_output.json'),
  [resolve(__dirname, '../routes/index.ts')],
  doc,
).then(result => {
  if (!result || !result.success) process.exitCode = 1;
}).catch(() => {
  console.error('Swagger generation failed');
  process.exitCode = 1;
});
