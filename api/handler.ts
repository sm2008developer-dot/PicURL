import { createApiApp } from '../server/createApiApp.ts';

export const config = {
  api: {
    bodyParser: false,
  },
};

const app = createApiApp();

export default app;
