import { Request, Response, NextFunction } from 'express';
import { BaseResponse } from '../types/responses';
import { AppError } from '../utils/logger';

export const errorHandler = (err: Error, _req: Request, res: Response<BaseResponse<null>>, _next: NextFunction) => {
  if ('type' in err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ code: 400, message: 'Invalid JSON.', data: null });
  }
  console.error(`[Error] ${err.message}`, err);

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      code: err.statusCode,
      message: err.message,
      data: null
    });
  }

  // Default 500
  res.status(500).json({
    code: 500,
    message: 'An unexpected error occurred.',
    data: null
  });
};
