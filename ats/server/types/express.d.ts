import 'express';

declare global {
  namespace Express {
    interface Request {
      appUser?: { id: string; name: string };
      authz?: import('../common/auth/auth.types').AuthzContext;
    }
  }
}
