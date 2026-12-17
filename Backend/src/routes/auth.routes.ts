import { NextFunction, Request, Response, Router } from 'express';
import { adminAuthService } from '../services/auth.service';
import { BaseResponse } from '../types/responses';
import { LoginBodyRequest } from '../types/requests';
const router = Router();

router.post('/login', async (req: Request, res: Response<BaseResponse>, next: NextFunction) => {
  /* #swagger.operationId = 'cmsAdminLogin'
     #swagger.tags = ['Authentication']
     #swagger.summary = 'Log in as the configured CMS administrator'
     #swagger.description = 'Enter the configured username in email. The returned data.accessToken is a CMS JWT. For Cinema administration use POST /cinema/auth/login with accountType ADMIN.'
     #swagger.security = []
     #swagger.requestBody = { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/AdminLoginRequest' } } } }
     #swagger.responses[200] = { description: 'CMS administrator signed in', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthSuccessResponse' } } } }
     #swagger.responses[400] = { description: 'Invalid request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } }
     #swagger.responses[401] = { description: 'Invalid credentials', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } }
  */
  try {

    const body: LoginBodyRequest = req.body;
    const result = await adminAuthService.login(body?.email, body?.password);

    return res.status(200).json({
      code: 200,
      message: 'Login success',
      data: result,
    });
  } catch (error) {
    next(error);
  }
});

export { router as adminRouter };